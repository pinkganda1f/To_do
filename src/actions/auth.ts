"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { clearSessionCookie, setSessionCookie } from "@/lib/auth";
import { clearGoogleLinkCookie, getGoogleLinkCookie } from "@/lib/google-link";

const WINDOW_MS = 15 * 60 * 1000;
const MAX_ATTEMPTS = 10;
// Pre-computed bcrypt hash used when an email isn't found so response timing matches wrong passwords
const DUMMY_PASSWORD_HASH =
  "$2b$10$CwTycUXWue0Thq9StjUM0uJ8l4a8J8r6fP6yE0xK8N5j9x2fY3bKe";

const registerSchema = z.object({
  name: z.string().trim().min(1, "Name is required.").max(80, "Name is too long."),
  email: z.string().trim().toLowerCase().email("Enter a valid email.").max(120),
  password: z
    .string()
    .min(6, "Password must be at least 6 characters.")
    .max(128, "Password is too long."),
});

const loginSchema = z.object({
  email: z.string().trim().toLowerCase().email("Enter a valid email.").max(120),
  password: z.string().min(1, "Password is required.").max(128),
});

async function getClientIp(): Promise<string> {
  const hdrs = await headers();
  // Prefer proxy-set headers (x-real-ip) before falling back to x-forwarded-for
  const realIp = hdrs.get("x-real-ip")?.trim();
  if (realIp) return realIp.slice(0, 64);

  const forwarded = hdrs.get("x-forwarded-for")?.split(",")[0]?.trim();
  if (forwarded) return forwarded.slice(0, 64);

  return "local";
}

/**
 * Atomically checks and consumes a rate-limit slot for each key inside a single
 * Postgres transaction using sorted advisory locks to prevent concurrent races.
 * Returns true if any key has already hit MAX_ATTEMPTS within WINDOW_MS.
 */
async function consumeRateLimit(keys: string[]): Promise<boolean> {
  const sortedKeys = [...new Set(keys)].sort();
  if (sortedKeys.length === 0) return false;

  const since = new Date(Date.now() - WINDOW_MS);

  return prisma.$transaction(async (tx) => {
    // Acquire transaction-scoped locks in deterministic order to avoid deadlocks
    for (const key of sortedKeys) {
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${key}))`;
    }

    await tx.authAttempt.deleteMany({
      where: { createdAt: { lt: since } },
    });

    const counts = await Promise.all(
      sortedKeys.map((key) =>
        tx.authAttempt.count({
          where: { key, createdAt: { gte: since } },
        })
      )
    );

    if (counts.some((c) => c >= MAX_ATTEMPTS)) {
      return true;
    }

    await tx.authAttempt.createMany({
      data: sortedKeys.map((key) => ({ key })),
    });
    return false;
  });
}

async function clearAttempts(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await prisma.authAttempt.deleteMany({
    where: { key: { in: keys } },
  });
}

export async function registerUser(
  name: string,
  email: string,
  password: string
) {
  const parsed = registerSchema.safeParse({ name, email, password });
  if (!parsed.success) {
    return {
      error:
        parsed.error.issues[0]?.message ||
        "Enter a name, valid email, and password (6+ chars).",
    };
  }

  const { name: cleanName, email: cleanEmail, password: rawPassword } =
    parsed.data;

  const ip = await getClientIp();
  const ipKey = `reg:ip:${ip}`;
  const emailKey = `reg:email:${cleanEmail}`;

  // Atomically check & record before checking user existence
  if (await consumeRateLimit([ipKey, emailKey])) {
    return { error: "Too many attempts. Please wait 15 minutes and try again." };
  }

  const existing = await prisma.user.findUnique({
    where: { email: cleanEmail },
    select: { id: true },
  });
  if (existing) {
    return {
      error: "Unable to create account. Check your details or try signing in.",
    };
  }

  const passwordHash = await bcrypt.hash(rawPassword, 10);
  const user = await prisma.user.create({
    data: {
      name: cleanName,
      email: cleanEmail,
      passwordHash,
    },
    select: { id: true },
  });

  // Keep ipKey recorded to throttle account-creation spam, clear emailKey on success
  await clearAttempts([emailKey]);

  await setSessionCookie(user.id);
  redirect("/");
}

export async function loginUser(email: string, password: string) {
  const parsed = loginSchema.safeParse({ email, password });
  if (!parsed.success) {
    return { error: "Email and password are required." };
  }

  const { email: cleanEmail, password: rawPassword } = parsed.data;
  const ip = await getClientIp();
  const keys = [`login:ip:${ip}`, `login:email:${cleanEmail}`];

  // Atomically check & consume attempt before running bcrypt
  if (await consumeRateLimit(keys)) {
    return { error: "Too many attempts. Please wait 15 minutes and try again." };
  }

  const user = await prisma.user.findUnique({
    where: { email: cleanEmail },
    select: { id: true, passwordHash: true },
  });
  if (!user || !user.passwordHash) {
    await bcrypt.compare(rawPassword, DUMMY_PASSWORD_HASH);
    return { error: "Invalid email or password." };
  }

  const valid = await bcrypt.compare(rawPassword, user.passwordHash);
  if (!valid) {
    return { error: "Invalid email or password." };
  }

  // Keep the IP key intact so a valid login cannot reset the IP throttle for brute-force guesses
  await clearAttempts([keys[1]]);

  await setSessionCookie(user.id);
  redirect("/");
}

export async function logoutUser() {
  await clearSessionCookie();
  redirect("/");
}

export async function linkGoogleAccount(password: string) {
  const pending = await getGoogleLinkCookie();
  if (!pending) {
    return { error: "Google link session expired. Please try signing in with Google again." };
  }

  const rawPassword = typeof password === "string" ? password : "";
  if (!rawPassword) {
    return { error: "Enter your existing password to link Google." };
  }

  const ip = await getClientIp();
  const keys = [`login:ip:${ip}`, `login:email:${pending.email}`];
  if (await consumeRateLimit(keys)) {
    return { error: "Too many attempts. Please wait 15 minutes and try again." };
  }

  const user = await prisma.user.findUnique({
    where: { email: pending.email },
    select: { id: true, passwordHash: true, googleId: true },
  });
  if (!user || !user.passwordHash) {
    await bcrypt.compare(rawPassword, DUMMY_PASSWORD_HASH);
    return { error: "Invalid password." };
  }

  const valid = await bcrypt.compare(rawPassword, user.passwordHash);
  if (!valid) {
    return { error: "Invalid password." };
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { googleId: pending.googleId },
  });

  await clearAttempts([keys[1]]);
  await clearGoogleLinkCookie();
  await setSessionCookie(user.id);
  redirect("/");
}