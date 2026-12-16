import test from "node:test";
import assert from "node:assert/strict";

const parseModuleUrl = new URL("./parse.ts", import.meta.url).href;

async function loadParseModule() {
  return (await import(parseModuleUrl)) as typeof import("./parse");
}

test("parseQuickAdd extracts priority, project, tags, and recurrence", async () => {
  const { parseQuickAdd } = await loadParseModule();
  const ref = new Date(2026, 11, 16, 12, 0, 0);

  const res = parseQuickAdd(
    "Finish quarterly report #work @finance !high daily",
    ref
  );

  assert.equal(res.priority, "high");
  assert.equal(res.project, "finance");
  assert.deepEqual(res.tags, ["work"]);
  assert.equal(res.recurrence, "daily");
  assert.equal(res.title, "Finish quarterly report");
});

test("parseQuickAdd resolves natural language dates with chrono-node", async () => {
  const { parseQuickAdd, toLocalISODate, addDaysISO } = await loadParseModule();
  const ref = new Date(2026, 11, 16, 12, 0, 0);
  const today = toLocalISODate(ref);

  const tomorrowTask = parseQuickAdd("Call dentist tomorrow", ref);
  assert.equal(tomorrowTask.dueDate, addDaysISO(today, 1));
  assert.equal(tomorrowTask.title, "Call dentist");
});

test("parseQuickAdd preserves possessive 'tomorrow's' in title", async () => {
  const { parseQuickAdd } = await loadParseModule();
  const ref = new Date(2026, 11, 16, 12, 0, 0);

  const res = parseQuickAdd("Prepare tomorrow's presentation", ref);
  assert.match(res.title, /tomorrow's/i);
});

test("toLocalISODate and addDaysISO handle date math accurately", async () => {
  const { toLocalISODate, addDaysISO } = await loadParseModule();
  const ref = new Date(2026, 11, 30, 12, 0, 0);

  assert.equal(toLocalISODate(ref), "2026-12-30");
  assert.equal(addDaysISO("2026-12-30", 2), "2027-01-01");
});