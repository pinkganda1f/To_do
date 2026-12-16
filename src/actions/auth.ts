"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { prisma } from "@/lib/prisma";
import { clearSessionCookie, setSessionCookie } from "@/lib/auth";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;

async function getClientIp() {
  const hdrs = await headers();
  return (
    hdrs.get("x-forwarded-for")?.split(",")[0]?.trim() ||
    hdrs.get("x-real-ip") ||
    "local"
  );
}

async function isRateLimited(keys: string[]) {
  const since = new Date(Date.now() - WINDOW_MS);
  const counts = await Promise.all(
    keys.map((key) =>
      prisma.authAttempt.count({
        where: { key, createdAt: { gte: since } },
      })
    )
  );
  return counts.some((c) => c >= MAX_ATTEMPTS);
}

async function recordFailure(keys: string[]) {
  await prisma.authAttempt.createMany({
    data: keys.map((key) => ({ key })),
  });
}

export async function registerUser(
  name: string,
  email: string,
  password: string
) {
  const cleanName = name.trim();
  const cleanEmail = email.trim().toLowerCase();

  if (!cleanName || !cleanEmail || password.length < 6) {
    return { error: "Enter a name, valid email, and password (6+ chars)." };
  }

  const ip = await getClientIp();
  const keys = [`reg:ip:${ip}`, `reg:email:${cleanEmail}`];
  if (await isRateLimited(keys)) {
    return { error: "Too many attempts. Please wait 15 minutes and try again." };
  }

  const existing = await prisma.user.findUnique({
    where: { email: cleanEmail },
  });
  if (existing) {
    await recordFailure(keys);
    return {
      error: "Unable to create account. Check your details or try signing in.",
    };
  }

  const passwordHash = await bcrypt.hash(password, 10);
  const user = await prisma.user.create({
    data: {
      name: cleanName,
      email: cleanEmail,
      passwordHash,
    },
  });

  await setSessionCookie(user.id);
  redirect("/");
}

export async function loginUser(email: string, password: string) {
  const cleanEmail = email.trim().toLowerCase();
  if (!cleanEmail || !password) {
    return { error: "Email and password are required." };
  }

  const ip = await getClientIp();
  const keys = [`login:ip:${ip}`, `login:email:${cleanEmail}`];
  if (await isRateLimited(keys)) {
    return { error: "Too many attempts. Please wait 15 minutes and try again." };
  }

  const user = await prisma.user.findUnique({
    where: { email: cleanEmail },
  });
  if (!user) {
    await recordFailure(keys);
    return { error: "Invalid email or password." };
  }

  const valid = await bcrypt.compare(password, user.passwordHash);
  if (!valid) {
    await recordFailure(keys);
    return { error: "Invalid email or password." };
  }

  await setSessionCookie(user.id);
  redirect("/");
}

export async function logoutUser() {
  await clearSessionCookie();
  redirect("/");
}