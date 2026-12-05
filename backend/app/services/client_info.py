"""Who / where / which device for the activity log: IP address, approximate location, browser and OS.

Location comes from the frontend, which reads Vercel's IP geolocation headers (city, region, country) on its own
server route `/api/geo`; it is approximate (city level) and can be wrong behind VPNs or mobile networks.
"""
import re

from fastapi import Request
from pydantic import BaseModel, ConfigDict, Field


class ClientInfo(BaseModel):
    """Optional details the browser sends with sign-up and sign-in."""

    model_config = ConfigDict(extra="ignore")

    city: str | None = Field(default=None, max_length=80)
    region: str | None = Field(default=None, max_length=80)
    country: str | None = Field(default=None, max_length=80)
    latitude: float | None = Field(default=None, ge=-90, le=90)
    longitude: float | None = Field(default=None, ge=-180, le=180)
    timezone: str | None = Field(default=None, max_length=60)
    language: str | None = Field(default=None, max_length=20)
    screen: str | None = Field(default=None, max_length=20)


_BROWSERS = [("Edge", r"Edg/"), ("Opera", r"OPR/"), ("Samsung Internet", r"SamsungBrowser/"), ("Chrome", r"Chrome/|CriOS/"),
             ("Firefox", r"Firefox/|FxiOS/"), ("Safari", r"Safari/")]
_SYSTEMS = [("Android", r"Android"), ("iOS", r"iPhone|iPad|iPod"), ("Windows", r"Windows"), ("macOS", r"Mac OS X|Macintosh"),
            ("ChromeOS", r"CrOS"), ("Linux", r"Linux")]


def parse_user_agent(agent: str) -> dict:
    browser = next((name for name, pattern in _BROWSERS if re.search(pattern, agent)), "Other")
    system = next((name for name, pattern in _SYSTEMS if re.search(pattern, agent)), "Other")
    device = "Tablet" if re.search(r"iPad|Tablet", agent) else "Mobile" if re.search(r"Mobi|iPhone|Android", agent) else "Desktop"
    return {"browser": browser, "os": system, "device": device}


def client_ip(request: Request | None) -> str | None:
    if request is None:
        return None
    forwarded = request.headers.get("x-forwarded-for", "")
    if forwarded:
        return forwarded.split(",")[0].strip()[:64]
    return request.client.host if request.client else None


def client_context(request: Request | None, client: ClientInfo | dict | None = None) -> dict:
    """IP, browser/OS/device and (when known) the approximate location, as stored with each activity entry."""
    agent = (request.headers.get("user-agent", "") if request is not None else "")[:300]
    context = {"ip": client_ip(request), **parse_user_agent(agent), "user_agent": agent}
    if isinstance(client, ClientInfo):
        client = client.model_dump()
    for key, value in (client or {}).items():
        if value not in (None, ""):
            context[key] = value
    return context


def location_text(context: dict | None) -> str | None:
    if not context:
        return None
    parts = [context.get("city"), context.get("region"), context.get("country")]
    text = ", ".join(dict.fromkeys(p for p in parts if p))
    return text or None
