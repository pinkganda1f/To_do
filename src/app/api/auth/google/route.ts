import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";

export const OAUTH_STATE_COOKIE = "google_oauth_state";

export async function GET(request: NextRequest) {
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const appUrl = process.env.APP_URL || request.nextUrl.origin;

  if (!clientId) {
    return NextResponse.redirect(
      new URL("/login?error=google_not_configured", appUrl)
    );
  }

  const state = crypto.randomBytes(24).toString("base64url");
  const redirectUri = `${appUrl.replace(/\/$/, "")}/api/auth/google/callback`;

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", clientId);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("prompt", "select_account");

  const res = NextResponse.redirect(authUrl);
  res.cookies.set(OAUTH_STATE_COOKIE, state, {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return res;
}