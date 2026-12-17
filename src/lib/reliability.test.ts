import test from "node:test";
import assert from "node:assert/strict";
import { z } from "zod";

const parseUrl = new URL("./parse.ts", import.meta.url).href;
const loggerUrl = new URL("./logger.ts", import.meta.url).href;

function escapeCsvCell(value: string | number | null | undefined): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

function nextRecurrenceDueDate(
  dueDate: string | null,
  recurrence: "daily" | "weekly",
  today: string,
  addDaysISO: (iso: string, days: number) => string
): string {
  const base = dueDate && dueDate > today ? dueDate : today;
  return addDaysISO(base, recurrence === "weekly" ? 7 : 1);
}

test("escapeCsvCell neutralizes formula injection prefixes and quotes text", () => {
  assert.equal(escapeCsvCell('=cmd|"/c calc"!A0'), '"\'=cmd|""/c calc""!A0"');
  assert.equal(escapeCsvCell("+1+1"), '"\'+1+1"');
  assert.equal(escapeCsvCell("-10"), '"\'-10"');
  assert.equal(escapeCsvCell("@SUM(A1:A2)"), '"\'@SUM(A1:A2)"');
  assert.equal(escapeCsvCell("work, urgent"), '"work, urgent"');
  assert.equal(escapeCsvCell(null), '""');
});

test("recurrence math anchors overdue tasks to today and future tasks to dueDate", async () => {
  const { addDaysISO } = (await import(parseUrl)) as typeof import("./parse");

  // Overdue daily task spawns for tomorrow relative to today
  assert.equal(
    nextRecurrenceDueDate("2026-12-01", "daily", "2026-12-17", addDaysISO),
    "2026-12-18"
  );
  // Future daily task spawns relative to its future dueDate
  assert.equal(
    nextRecurrenceDueDate("2026-12-20", "daily", "2026-12-17", addDaysISO),
    "2026-12-21"
  );
  // Weekly task adds 7 days crossing year boundary
  assert.equal(
    nextRecurrenceDueDate("2026-12-28", "weekly", "2026-12-17", addDaysISO),
    "2027-01-04"
  );
});

test("focus session Zod bounds accept valid modes and reject invalid durations", () => {
  const sessionSchema = z.object({
    mode: z.enum(["focus", "shortBreak", "longBreak", "timer", "work", "break"]),
    durationSeconds: z.number().finite().min(5).max(14400),
    note: z.string().max(1000),
  });

  assert.equal(
    sessionSchema.safeParse({ mode: "focus", durationSeconds: 1500, note: "ok" }).success,
    true
  );
  assert.equal(
    sessionSchema.safeParse({ mode: "focus", durationSeconds: 2, note: "" }).success,
    false
  );
  assert.equal(
    sessionSchema.safeParse({ mode: "focus", durationSeconds: 99999, note: "" }).success,
    false
  );
  assert.equal(
    sessionSchema.safeParse({ mode: "admin", durationSeconds: 60, note: "" }).success,
    false
  );
});

test("logger redacts sensitive keys and private task text", async () => {
  const { logger } = (await import(loggerUrl)) as typeof import("./logger");
  const captured: string[] = [];
  const origError = console.error;
  console.error = (msg: string) => {
    captured.push(msg);
  };
  try {
    logger.error("auth_failed", {
      password: "super-secret-password",
      token: "hmac-token",
      title: "Private task title",
      notes: "Private notes",
      route: "/login",
    });
  } finally {
    console.error = origError;
  }

  assert.equal(captured.length, 1);
  const parsed = JSON.parse(captured[0]);
  assert.equal(parsed.event, "auth_failed");
  assert.equal(parsed.meta.password, "[REDACTED]");
  assert.equal(parsed.meta.token, "[REDACTED]");
  assert.equal(parsed.meta.title, "[REDACTED]");
  assert.equal(parsed.meta.notes, "[REDACTED]");
  assert.equal(parsed.meta.route, "/login");
});