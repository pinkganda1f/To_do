"use server";

import bcrypt from "bcryptjs";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { clearSessionCookie, setSessionCookie } from "@/lib/auth";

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
 * Checks whether any key has hit MAX_ATTEMPTS in the last 15 minutes
 * and opportunistically purges expired rows from AuthAttempt.
 */
async function checkAndPruneRateLimit(keys: string[]): Promise<boolean> {
  const since = new Date(Date.now() - WINDOW_MS);

  const counts = await prisma.$transaction(async (tx) => {
    await tx.authAttempt.deleteMany({
      where: { createdAt: { lt: since } },
    });
    return Promise.all(
      keys.map((key) =>
        tx.authAttempt.count({
          where: { key, createdAt: { gte: since } },
        })
      )
    );
  });

  return counts.some((c) => c >= MAX_ATTEMPTS);
}

async function recordAttempts(keys: string[]): Promise<void> {
  if (keys.length === 0) return;
  await prisma.authAttempt.createMany({
    data: keys.map((key) => ({ key })),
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

  if (await checkAndPruneRateLimit([ipKey, emailKey])) {
    return { error: "Too many attempts. Please wait 15 minutes and try again." };
  }

  // Always record IP attempt on registration to throttle account-creation spam
  await recordAttempts([ipKey]);

  const existing = await prisma.user.findUnique({
    where: { email: cleanEmail },
    select: { id: true },
  });
  if (existing) {
    await recordAttempts([emailKey]);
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

  if (await checkAndPruneRateLimit(keys)) {
    return { error: "Too many attempts. Please wait 15 minutes and try again." };
  }

  const user = await prisma.user.findUnique({
    where: { email: cleanEmail },
    select: { id: true, passwordHash: true },
  });
  if (!user) {
    await bcrypt.compare(rawPassword, DUMMY_PASSWORD_HASH);
    await recordAttempts(keys);
    return { error: "Invalid email or password." };
  }

  const valid = await bcrypt.compare(rawPassword, user.passwordHash);
  if (!valid) {
    await recordAttempts(keys);
    return { error: "Invalid email or password." };
  }

  await setSessionCookie(user.id);
  redirect("/");
}

export async function logoutUser() {
  await clearSessionCookie();
  redirect("/");
}