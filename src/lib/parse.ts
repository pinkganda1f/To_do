import * as chrono from "chrono-node";

export type ParsedTask = {
  title: string;
  priority: "low" | "medium" | "high";
  dueDate: string | null;
  project: string | null;
  tags: string[];
  recurrence: "none" | "daily" | "weekly";
};

export function toLocalISODate(date: Date = new Date()): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function addDaysISO(isoDate: string, days: number): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toLocalISODate(dt);
}

export function parseQuickAdd(raw: string, referenceDate: Date = new Date()): ParsedTask {
  let text = raw.trim();

  let priority: "low" | "medium" | "high" = "medium";
  text = text.replace(/(?:^|\s)!(high|med|medium|low)(?=\s|$)/gi, (_, p) => {
    const norm = p.toLowerCase();
    priority = norm === "med" ? "medium" : (norm as "low" | "medium" | "high");
    return " ";
  });

  let project: string | null = null;
  text = text.replace(/(?:^|\s)@([a-zA-Z0-9_-]+)/g, (_, proj) => {
    if (!project) project = proj.toLowerCase();
    return " ";
  });

  const tagSet = new Set<string>();
  text = text.replace(/(?:^|\s)#([a-zA-Z0-9_-]+)/g, (_, tag) => {
    tagSet.add(tag.toLowerCase());
    return " ";
  });

  let recurrence: "none" | "daily" | "weekly" = "none";
  text = text.replace(/\b(every\s+day|daily)\b/gi, () => {
    recurrence = "daily";
    return " ";
  });
  text = text.replace(/\b(every\s+week|weekly)\b/gi, () => {
    recurrence = "weekly";
    return " ";
  });

  let dueDate: string | null = null;
  const chronoResults = chrono.parse(text, referenceDate, { forwardDate: true });

  for (const res of chronoResults) {
    const afterMatch = text.slice(res.index + res.text.length);
    // Keep possessive phrases like "Call tomorrow's client" intact
    if (/^['’]s\b/i.test(afterMatch)) {
      continue;
    }

    dueDate = toLocalISODate(res.start.date());
    const before = text.slice(0, res.index);
    const after = text.slice(res.index + res.text.length);
    text = `${before} ${after}`.trim();
    break;
  }

  // If recurring without an explicit date, default to today
  if (recurrence !== "none" && !dueDate) {
    dueDate = toLocalISODate(referenceDate);
  }

  const cleanTitle = text.replace(/\s+/g, " ").trim();

  return {
    title: cleanTitle || raw.trim(),
    priority,
    dueDate,
    project,
    tags: Array.from(tagSet),
    recurrence,
  };
}