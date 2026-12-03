import { siteConfig } from "@/lib/site";

export interface Session {
  id: string;
  name: string;
  email: string;
  /** JWT from the backend. Send it as `Authorization: Bearer <token>`. */
  token: string;
  /** When the token stops working (ms since epoch). */
  expiresAt: number;
}

interface AuthResponse {
  id: string;
  name: string;
  email: string;
  access_token: string;
  token_type: string;
  expires_in: number;
}

// New key: old demo sessions (name + email only, no token) are ignored, so users sign in for real.
const KEY = "oracy.session";
const LEGACY_KEY = "oracy.demo.session";
const EVENT = "oracy:session-change";

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

export function readRawSession(): string | null {
  try {
    return window.localStorage.getItem(KEY);
  } catch {
    return null;
  }
}

export function parseSession(raw: string | null): Session | null {
  if (!raw) return null;
  try {
    const data = JSON.parse(raw) as Partial<Session>;
    if (
      typeof data.id === "string" &&
      typeof data.name === "string" &&
      typeof data.email === "string" &&
      typeof data.token === "string" &&
      typeof data.expiresAt === "number" &&
      data.expiresAt > Date.now()
    ) {
      return { id: data.id, name: data.name, email: data.email, token: data.token, expiresAt: data.expiresAt };
    }
  } catch {
    /* ignore corrupt value */
  }
  return null;
}

export function getSession(): Session | null {
  return typeof window === "undefined" ? null : parseSession(readRawSession());
}

export function subscribeSession(callback: () => void): () => void {
  window.addEventListener("storage", callback);
  window.addEventListener(EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(EVENT, callback);
  };
}

function persist(session: Session) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(session));
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    throw new Error("Your browser blocked local storage, so your session could not be saved.");
  }
  window.dispatchEvent(new Event(EVENT));
}

function clearSession() {
  try {
    window.localStorage.removeItem(KEY);
    window.localStorage.removeItem(LEGACY_KEY);
  } catch {
    /* ignore */
  }
  window.dispatchEvent(new Event(EVENT));
}

async function getErrorMessage(response: Response, action: string): Promise<string> {
  const errorData = (await response.json().catch(() => ({}))) as { detail?: unknown };
  const { detail } = errorData;
  if (typeof detail === "string") return detail;
  // FastAPI validation errors: [{ msg: "..." }, ...]
  if (Array.isArray(detail) && typeof detail[0]?.msg === "string") {
    return String(detail[0].msg).replace(/^Value error, /, "");
  }
  return `${action} failed with status ${response.status}`;
}

async function postAuth(path: string, body: unknown, action: string): Promise<Session> {
  let response: Response;
  try {
    response = await fetch(`${siteConfig.apiBaseUrl}${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
  } catch {
    throw new Error(`Cannot reach the Oracy server at ${siteConfig.apiBaseUrl}. Is the backend running?`);
  }
  if (!response.ok) {
    throw new Error(await getErrorMessage(response, action));
  }
  const data = (await response.json()) as AuthResponse;
  const session: Session = {
    id: data.id,
    name: data.name,
    email: data.email,
    token: data.access_token,
    expiresAt: Date.now() + data.expires_in * 1000,
  };
  persist(session);
  return session;
}

export function signIn(input: { email: string; password: string }): Promise<Session> {
  return postAuth("/auth/login", input, "Sign-in");
}

export function signUp(input: { name: string; email: string; password: string }): Promise<Session> {
  return postAuth("/auth/signup", input, "Sign-up");
}

/**
 * fetch() for protected API routes: adds the Bearer token and signs the user out
 * if the server says the token is no longer valid.
 */
export async function authFetch(path: string, init: RequestInit = {}): Promise<Response> {
  const session = getSession();
  const headers = new Headers(init.headers);
  if (session) headers.set("Authorization", `Bearer ${session.token}`);
  const response = await fetch(`${siteConfig.apiBaseUrl}${path}`, { ...init, headers });
  if (response.status === 401 && session) clearSession();
  return response;
}

/** Checks the stored token with the backend; signs out if it was rejected. */
export async function verifySession(): Promise<void> {
  if (!getSession()) return;
  try {
    await authFetch("/auth/me", { cache: "no-store" });
  } catch {
    /* backend offline: keep the session, it is checked again next time */
  }
}

export async function requestPasswordReset(email: string): Promise<void> {
  void email;
  await wait(900); // no email is sent yet: the backend has no password-reset endpoint
}

export async function signOut(): Promise<void> {
  clearSession();
}
