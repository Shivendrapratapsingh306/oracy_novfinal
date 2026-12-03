"""Run and reload the local API without leaving its port open between workers."""

import argparse
import asyncio
import multiprocessing
from pathlib import Path
from time import monotonic, sleep

import uvicorn

BACKEND = Path(__file__).resolve().parent


def source_revision():
    revision = {}
    for path in (BACKEND / "app").rglob("*.py"):
        try:
            revision[path] = path.stat().st_mtime_ns
        except FileNotFoundError:
            # Editors can replace files while the directory is being scanned.
            continue
    return revision


def serve(port, stop):
    async def run():
        server = uvicorn.Server(uvicorn.Config(
            "app.main:app", host="127.0.0.1", port=port, timeout_graceful_shutdown=5,
        ))

        async def watch_shutdown():
            while not stop.is_set():
                await asyncio.sleep(0.2)
            server.should_exit = True

        shutdown = asyncio.create_task(watch_shutdown())
        try:
            await server.serve()
        finally:
            shutdown.cancel()
            await asyncio.gather(shutdown, return_exceptions=True)

    asyncio.run(run())


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--port", type=int, default=8000)
    args = parser.parse_args()
    context = multiprocessing.get_context("spawn")
    try:
        while True:
            revision = source_revision()
            started_at = monotonic()
            stop = context.Event()
            worker = context.Process(target=serve, args=(args.port, stop), daemon=True)
            worker.start()
            try:
                while worker.is_alive() and source_revision() == revision:
                    worker.join(timeout=0.4)
                if worker.is_alive():
                    print("API code changed. Restarting the worker.", flush=True)
                else:
                    print(f"API worker exited ({worker.exitcode}). Restarting.", flush=True)
                    sleep(max(0, 3 - (monotonic() - started_at)))
            finally:
                if worker.is_alive():
                    stop.set()
                    worker.join(timeout=8)
                if worker.is_alive():
                    worker.terminate()
                    worker.join()
                worker.close()
    except KeyboardInterrupt:
        pass


if __name__ == "__main__":
    main()
