import crypto from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { setSessionCookie } from "@/lib/auth";
import { setGoogleLinkCookie } from "@/lib/google-link";
import { OAUTH_STATE_COOKIE } from "../route";

function safeEqual(a: string, b: string): boolean {
  const bufA = Buffer.from(a);
  const bufB = Buffer.from(b);
  if (bufA.length !== bufB.length) return false;
  return crypto.timingSafeEqual(bufA, bufB);
}

export async function GET(request: NextRequest) {
  const appUrl = (process.env.APP_URL || request.nextUrl.origin).replace(
    /\/$/,
    ""
  );
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;

  const failRedirect = (reason: string) => {
    const res = NextResponse.redirect(
      new URL(`/login?error=${encodeURIComponent(reason)}`, appUrl)
    );
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  };

  if (!clientId || !clientSecret) return failRedirect("google_not_configured");

  const code = request.nextUrl.searchParams.get("code");
  const state = request.nextUrl.searchParams.get("state");
  const expectedState = request.cookies.get(OAUTH_STATE_COOKIE)?.value;

  if (!code || !state || !expectedState || !safeEqual(state, expectedState)) {
    return failRedirect("google_state_invalid");
  }

  const redirectUri = `${appUrl}/api/auth/google/callback`;

  try {
    const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: redirectUri,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenRes.ok) return failRedirect("google_token_failed");

    const tokenData = (await tokenRes.json()) as { access_token?: string };
    if (!tokenData.access_token) return failRedirect("google_token_failed");

    const userRes = await fetch(
      "https://openidconnect.googleapis.com/v1/userinfo",
      {
        headers: { Authorization: `Bearer ${tokenData.access_token}` },
      }
    );
    if (!userRes.ok) return failRedirect("google_profile_failed");

    const profile = (await userRes.json()) as {
      sub?: string;
      email?: string;
      email_verified?: boolean;
      name?: string;
    };

    if (!profile.sub || !profile.email || !profile.email_verified) {
      return failRedirect("google_email_unverified");
    }

    const email = profile.email.trim().toLowerCase();
    const googleId = profile.sub;

    // 1. Existing user already linked to this Google account
    const byGoogle = await prisma.user.findUnique({
      where: { googleId },
      select: { id: true },
    });
    if (byGoogle) {
      await setSessionCookie(byGoogle.id);
      const res = NextResponse.redirect(new URL("/", appUrl));
      res.cookies.delete(OAUTH_STATE_COOKIE);
      return res;
    }

    // 2. Existing password account with the same email -> require password once before linking
    const byEmail = await prisma.user.findUnique({
      where: { email },
      select: { id: true, passwordHash: true },
    });
    if (byEmail) {
      await setGoogleLinkCookie(googleId, email);
      const url = new URL("/login", appUrl);
      url.searchParams.set("link", "1");
      url.searchParams.set("email", email);
      const res = NextResponse.redirect(url);
      res.cookies.delete(OAUTH_STATE_COOKIE);
      return res;
    }

    // 3. Brand-new Google-only account
    const created = await prisma.user.create({
      data: {
        name: (profile.name || email.split("@")[0] || "User").slice(0, 80),
        email,
        googleId,
        passwordHash: null,
      },
      select: { id: true },
    });

    await setSessionCookie(created.id);
    const res = NextResponse.redirect(new URL("/", appUrl));
    res.cookies.delete(OAUTH_STATE_COOKIE);
    return res;
  } catch {
    return failRedirect("google_oauth_error");
  }
}