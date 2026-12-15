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

export function addDaysISO(baseISO: string, days: number): string {
  const [y, m, d] = baseISO.split("-").map(Number);
  const dt = new Date(y, m - 1, d);
  dt.setDate(dt.getDate() + days);
  return toLocalISODate(dt);
}

export function parseQuickAdd(raw: string): ParsedTask {
  let text = raw.trim();
  let priority: "low" | "medium" | "high" = "medium";
  let dueDate: string | null = null;
  let project: string | null = null;
  let recurrence: "none" | "daily" | "weekly" = "none";
  const tags: string[] = [];

  const today = toLocalISODate();

  // Priority: !high, !medium, !med, !low
  text = text.replace(/(?:^|\s)!(high|medium|med|low)(?=\s|$)/gi, (_, p) => {
    const norm = p.toLowerCase();
    priority = norm === "med" ? "medium" : (norm as "low" | "medium" | "high");
    return " ";
  });

  // Project: @projectName
  text = text.replace(/(?:^|\s)@([a-zA-Z0-9_-]+)(?=\s|$)/g, (_, proj) => {
    project = proj;
    return " ";
  });

  // Tags: #tagName
  text = text.replace(/(?:^|\s)#([a-zA-Z0-9_-]+)(?=\s|$)/g, (_, tag) => {
    if (!tags.includes(tag)) tags.push(tag);
    return " ";
  });

  // Recurrence: "every day" / "daily" or "every week" / "weekly"
  text = text.replace(/(?:^|\s)(every\s+day|daily)(?=\s|$)/gi, () => {
    recurrence = "daily";
    dueDate = dueDate ?? today;
    return " ";
  });
  text = text.replace(/(?:^|\s)(every\s+week|weekly)(?=\s|$)/gi, () => {
    recurrence = "weekly";
    dueDate = dueDate ?? today;
    return " ";
  });

  // Dates: "today", "tomorrow", "in N days" (strict word boundaries so "tomorrow's" isn't stripped)
  text = text.replace(/(?:^|\s)today(?=\s|$)/gi, () => {
    dueDate = today;
    return " ";
  });
  text = text.replace(/(?:^|\s)tomorrow(?=\s|$)/gi, () => {
    dueDate = addDaysISO(today, 1);
    return " ";
  });
  text = text.replace(/(?:^|\s)in\s+(\d+)\s+days?(?=\s|$)/gi, (_, n) => {
    dueDate = addDaysISO(today, Number(n));
    return " ";
  });

  const cleanTitle = text.replace(/\s+/g, " ").trim();

  return {
    title: cleanTitle || raw.trim(),
    priority,
    dueDate,
    project,
    tags,
    recurrence,
  };
}