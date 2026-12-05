import { NextResponse, type NextRequest } from "next/server";

export const dynamic = "force-dynamic";

/**
 * Approximate location of the visitor from Vercel's IP geolocation headers (city level, no browser permission,
 * no third-party API). Sent with sign-up and sign-in for the admin panel. Empty when not running on Vercel.
 */
export function GET(request: NextRequest) {
  const h = request.headers;
  const text = (name: string) => {
    const value = h.get(name);
    if (!value) return null;
    try { return decodeURIComponent(value).slice(0, 80); } catch { return value.slice(0, 80); }
  };
  const number = (name: string) => {
    const value = Number(h.get(name));
    return Number.isFinite(value) && h.get(name) !== null ? value : null;
  };
  return NextResponse.json(
    {
      city: text("x-vercel-ip-city"), region: text("x-vercel-ip-country-region"), country: text("x-vercel-ip-country"),
      latitude: number("x-vercel-ip-latitude"), longitude: number("x-vercel-ip-longitude"), timezone: text("x-vercel-ip-timezone"),
    },
    { headers: { "Cache-Control": "no-store" } },
  );
}
