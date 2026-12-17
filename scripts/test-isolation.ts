import assert from "node:assert/strict";
import Module from "node:module";
import path from "node:path";

const testDbUrl = process.env.TEST_DATABASE_URL;
assert.ok(
  testDbUrl,
  "Set TEST_DATABASE_URL to a disposable Postgres database (refusing to touch live DATABASE_URL)."
);
process.env.DATABASE_URL = testDbUrl;

type MockUser = { id: string; name: string; email: string } | null;
let mockUser: MockUser = null;
let mockIp = "203.0.113.10";

// Intercept Next.js runtime modules & getCurrentUser so we execute real Server Actions
type LoadFn = (request: string, parent: unknown, isMain: boolean) => unknown;
const mod = Module as unknown as { _load: LoadFn };
const originalLoad = mod._load;
const authPath = path.resolve(process.cwd(), "src/lib/auth");

mod._load = function (request, parent, isMain) {
  if (request === "@/lib/auth" || request === authPath || request === `${authPath}.ts`) {
    return {
      getCurrentUser: async () => mockUser,
      setSessionCookie: async () => {},
      clearSessionCookie: async () => {},
    };
  }
  if (request === "next/cache") {
    return { revalidatePath: () => {} };
  }
  if (request === "next/headers") {
    return {
      headers: async () => ({
        get: (name: string) =>
          name.toLowerCase() === "x-real-ip" ? mockIp : null,
      }),
    };
  }
  if (request === "next/navigation") {
    return {
      redirect: (url: string) => {
        throw new Error(`NEXT_REDIRECT:${url}`);
      },
    };
  }
  return originalLoad.call(this, request, parent, isMain);
};

async function main() {
  const { prisma } = await import("../src/lib/prisma");
  const tasks = await import("../src/actions/tasks");
  const auth = await import("../src/actions/auth");

  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  const emailA = `iso-a-${stamp}@example.test`;
  const emailB = `iso-b-${stamp}@example.test`;
  const rateEmail = `rate-${stamp}@example.test`;
  let userAId: string | null = null;
  let userBId: string | null = null;

  try {
    const userA = await prisma.user.create({
      data: { name: "User A", email: emailA, passwordHash: "not-a-real-hash" },
    });
    userAId = userA.id;

    const userB = await prisma.user.create({
      data: { name: "User B", email: emailB, passwordHash: "not-a-real-hash" },
    });
    userBId = userB.id;

    // Seed User A's task via the real Server Action
    mockUser = userA;
    await tasks.createTask({
      title: "User A private task",
      priority: "high",
      dueDate: "2026-12-20",
      project: "Work",
      tags: ["secret"],
      recurrence: "none",
      estimatedMinutes: 30,
    });
    const listA = await tasks.getTasks();
    assert.equal(listA.length, 1, "User A should see 1 created task");
    const taskA = listA[0];

    await tasks.addSubtask(taskA.id, "User A private subtask");
    await tasks.saveFocusSession(taskA.id, "focus", 600, "Private session");
    const fullA = await tasks.getTaskById(taskA.id);
    assert.ok(fullA && fullA.subtasks.length === 1 && fullA.sessions.length === 1);
    const subA = fullA.subtasks[0];

    // Switch session to User B and call EVERY real Server Action against User A's IDs
    mockUser = userB;

    assert.equal(await tasks.getTaskById(taskA.id), null, "getTaskById leak");
    assert.ok((await tasks.updateTask(taskA.id, { title: "hacked" })).error, "updateTask leak");
    assert.ok((await tasks.toggleTask(taskA.id, true)).error, "toggleTask leak");
    assert.ok((await tasks.duplicateTask(taskA.id)).error, "duplicateTask leak");
    assert.ok((await tasks.addSubtask(taskA.id, "injected")).error, "addSubtask leak");
    assert.ok((await tasks.toggleSubtask(subA.id, true)).error, "toggleSubtask leak");
    assert.ok((await tasks.deleteSubtask(subA.id)).error, "deleteSubtask leak");
    assert.ok((await tasks.promoteSubtask(subA.id, true)).error, "promoteSubtask leak");

    await tasks.archiveTask(taskA.id, true);
    await tasks.bulkCompleteTasks([taskA.id]);
    await tasks.bulkArchiveTasks([taskA.id]);
    await tasks.bulkRescheduleTasks([taskA.id], "2030-01-01");
    await tasks.reorderTasks([taskA.id]);
    await tasks.updateTaskNotes(taskA.id, "injected notes");
    await tasks.saveFocusSession(taskA.id, "focus", 900, "injected");
    await tasks.deleteTask(taskA.id);

    const statsB = await tasks.getStatsData();
    assert.equal(statsB.tasks.length, 0, "getStatsData tasks leak");
    assert.equal(statsB.sessions.length, 0, "getStatsData sessions leak");

    // Verify User A's data is completely untouched
    mockUser = userA;
    const afterA = await tasks.getTaskById(taskA.id);
    assert.ok(afterA, "User A task was deleted by User B");
    assert.equal(afterA.title, "User A private task");
    assert.equal(afterA.notes, "");
    assert.equal(afterA.archived, false);
    assert.equal(afterA.completed, false);
    assert.equal(afterA.dueDate, "2026-12-20");
    assert.equal(afterA.subtasks.length, 1);
    assert.equal(afterA.sessions.length, 1);
    console.log("PASS: Real Server Action cross-user isolation verified.");

    // Concurrency test: 20 parallel loginUser attempts -> at most 10 get past rate limit
    mockIp = `203.0.113.${Math.floor(Math.random() * 200) + 1}`;
    const results = await Promise.all(
      Array.from({ length: 20 }, () => auth.loginUser(rateEmail, "wrong-password"))
    );
    const allowed = results.filter((r) => r?.error === "Invalid email or password.").length;
    const blocked = results.filter((r) => r?.error?.includes("Too many attempts")).length;
    const dbCount = await prisma.authAttempt.count({
      where: { key: `login:email:${rateEmail}` },
    });

    assert.equal(allowed, 10, `Expected exactly 10 allowed attempts, got ${allowed}`);
    assert.equal(blocked, 10, `Expected exactly 10 blocked attempts, got ${blocked}`);
    assert.equal(dbCount, 10, `Expected exactly 10 DB rows, got ${dbCount}`);
    console.log("PASS: Atomic rate limiter blocked 10/20 parallel attempts (10 DB rows).");
  } finally {
    const ids = [userAId, userBId].filter((id): id is string => Boolean(id));
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.authAttempt.deleteMany({
      where: { key: { in: [`login:email:${rateEmail}`, `login:ip:${mockIp}`] } },
    });
    await prisma.$disconnect();
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});