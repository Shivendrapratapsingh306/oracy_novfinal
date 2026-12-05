/**
 * Keeps the candidate's resume file in this browser (IndexedDB), so it can be opened again from My Profile.
 * Nothing is uploaded. One file per signed-in user.
 */
const DB = "oracy-files";
const STORE = "resumes";

function open(): Promise<IDBDatabase> {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB, 1);
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function run<T>(mode: IDBTransactionMode, work: (store: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  const db = await open();
  try {
    return await new Promise<T>((resolve, reject) => {
      const req = work(db.transaction(STORE, mode).objectStore(STORE));
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  } finally {
    db.close();
  }
}

export async function saveResumeFile(userKey: string, file: File): Promise<boolean> {
  try { await run("readwrite", (s) => s.put(file, userKey)); return true; } catch { return false; }
}

export async function loadResumeFile(userKey: string): Promise<File | null> {
  try { return ((await run("readonly", (s) => s.get(userKey))) as File | undefined) ?? null; } catch { return null; }
}

export async function deleteResumeFile(userKey: string): Promise<void> {
  try { await run("readwrite", (s) => s.delete(userKey)); } catch { /* nothing saved */ }
}

/** Opens the file in a new tab (PDF shows in the browser's viewer; DOCX is downloaded). */
export function openFile(file: File) {
  const url = URL.createObjectURL(file);
  const tab = window.open(url, "_blank");
  if (!tab) {
    const a = document.createElement("a");
    a.href = url; a.download = file.name; a.click();
  }
  window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
}
