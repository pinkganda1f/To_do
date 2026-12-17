type LogLevel = "info" | "warn" | "error";

const REDACTED_KEYS = new Set([
  "password",
  "passwordhash",
  "token",
  "secret",
  "auth_secret",
  "authorization",
  "cookie",
  "set-cookie",
  "database_url",
  "notes",
  "title",
]);

function redactValue(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (value instanceof Error) {
    return {
      name: value.name,
      message: value.message,
      // Omit full stack in production logs only if desired; keep concise here
      code:
        "code" in value && typeof (value as { code?: unknown }).code === "string"
          ? (value as { code: string }).code
          : undefined,
    };
  }
  if (Array.isArray(value)) {
    return value.slice(0, 20).map((item) => redactValue(item, depth + 1));
  }
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value as Record<string, unknown>)) {
      if (REDACTED_KEYS.has(k.toLowerCase())) {
        out[k] = "[REDACTED]";
      } else {
        out[k] = redactValue(v, depth + 1);
      }
    }
    return out;
  }
  if (typeof value === "string" && value.length > 500) {
    return `${value.slice(0, 500)}...[truncated]`;
  }
  return value;
}

function writeLog(
  level: LogLevel,
  event: string,
  meta?: Record<string, unknown>
) {
  const payload = {
    ts: new Date().toISOString(),
    level,
    event,
    ...(meta ? { meta: redactValue(meta) } : {}),
  };
  const line = JSON.stringify(payload);
  if (level === "error") console.error(line);
  else if (level === "warn") console.warn(line);
  else console.info(line);
}

export const logger = {
  info: (event: string, meta?: Record<string, unknown>) =>
    writeLog("info", event, meta),
  warn: (event: string, meta?: Record<string, unknown>) =>
    writeLog("warn", event, meta),
  error: (event: string, meta?: Record<string, unknown>) =>
    writeLog("error", event, meta),
};