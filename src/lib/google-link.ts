import crypto from "crypto";
import { cookies } from "next/headers";

export const LINK_COOKIE_NAME = "google_pending_link";
export const OAUTH_STATE_COOKIE = "google_oauth_state";
const TEN_MINUTES_MS = 1000 * 60 * 10;

function getSecret() {
  const secret = process.env.AUTH_SECRET;
  if (!secret) {
    if (process.env.NODE_ENV === "production") {
      throw new Error("AUTH_SECRET environment variable must be set in production.");
    }
    return "dev-only-secret-change-in-prod";
  }
  return secret;
}

export function getAppUrl(req: Request): string {
  const configured = process.env.APP_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");
  if (process.env.NODE_ENV === "production") {
    throw new Error("APP_URL environment variable must be set in production.");
  }
  return new URL(req.url).origin;
}

export interface PendingGoogleLink {
  googleId: string;
  email: string;
  exp: number;
}

export function signGoogleLinkToken(googleId: string, email: string): string {
  const payload = Buffer.from(
    JSON.stringify({ googleId, email, exp: Date.now() + TEN_MINUTES_MS })
  ).toString("base64url");
  const sig = crypto
    .createHmac("sha256", getSecret())
    .update(`glink:${payload}`)
    .digest("base64url");
  return `${payload}.${sig}`;
}

export function verifyGoogleLinkToken(token: string): PendingGoogleLink | null {
  const [payload, sig] = token.split(".");
  if (!payload || !sig) return null;

  const expected = crypto
    .createHmac("sha256", getSecret())
    .update(`glink:${payload}`)
    .digest("base64url");

  const sigBuf = Buffer.from(sig);
  const expBuf = Buffer.from(expected);
  if (sigBuf.length !== expBuf.length) return null;
  if (!crypto.timingSafeEqual(sigBuf, expBuf)) return null;

  try {
    const data = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8")
    ) as Partial<PendingGoogleLink>;
    if (
      typeof data.googleId !== "string" ||
      typeof data.email !== "string" ||
      typeof data.exp !== "number"
    ) {
      return null;
    }
    if (Date.now() > data.exp) return null;
    return { googleId: data.googleId, email: data.email, exp: data.exp };
  } catch {
    return null;
  }
}

export async function setGoogleLinkCookie(googleId: string, email: string) {
  const token = signGoogleLinkToken(googleId, email);
  const store = await cookies();
  store.set(LINK_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: TEN_MINUTES_MS / 1000,
  });
}

export async function getGoogleLinkCookie(): Promise<PendingGoogleLink | null> {
  const store = await cookies();
  const token = store.get(LINK_COOKIE_NAME)?.value;
  if (!token) return null;
  return verifyGoogleLinkToken(token);
}

export async function clearGoogleLinkCookie() {
  const store = await cookies();
  store.delete(LINK_COOKIE_NAME);
}
