export function escapeCsvCell(
  value: string | number | null | undefined
): string {
  const raw = String(value ?? "");
  const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
  return `"${safe.replace(/"/g, '""')}"`;
}

export function nextRecurrenceDueDate(
  dueDate: string | null,
  recurrence: "daily" | "weekly",
  today: string
): string {
  const base = dueDate && dueDate > today ? dueDate : today;
  const [y, m, d] = base.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + (recurrence === "weekly" ? 7 : 1));
  const ny = dt.getFullYear();
  const nm = String(dt.getMonth() + 1).padStart(2, "0");
  const nd = String(dt.getDate()).padStart(2, "0");
  return `${ny}-${nm}-${nd}`;
}