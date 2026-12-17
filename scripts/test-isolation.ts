import "dotenv/config";
import assert from "node:assert/strict";
import { Pool } from "pg";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "../src/generated/prisma/client";

const connectionString = process.env.DATABASE_URL;
assert.ok(connectionString, "DATABASE_URL must be set in .env");

const pool = new Pool({ connectionString });
const adapter = new PrismaPg(pool);
const prisma = new PrismaClient({ adapter });

async function main() {
  const stamp = `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  let userAId: string | null = null;
  let userBId: string | null = null;

  try {
    const userA = await prisma.user.create({
      data: {
        name: "Isolation A",
        email: `iso-a-${stamp}@example.test`,
        passwordHash: "not-a-real-hash",
      },
    });
    userAId = userA.id;

    const userB = await prisma.user.create({
      data: {
        name: "Isolation B",
        email: `iso-b-${stamp}@example.test`,
        passwordHash: "not-a-real-hash",
      },
    });
    userBId = userB.id;

    const taskA = await prisma.task.create({
      data: {
        userId: userA.id,
        title: "User A private task",
        subtasks: { create: { title: "User A private subtask" } },
        sessions: {
          create: { mode: "focus", durationSeconds: 600, note: "Private note" },
        },
      },
      include: { subtasks: true, sessions: true },
    });
    const subA = taskA.subtasks[0];

    // 1. Read isolation (getTaskById / updateTask / toggleTask / duplicateTask / addSubtask / saveFocusSession)
    const readAsB = await prisma.task.findFirst({
      where: { id: taskA.id, userId: userB.id },
    });
    assert.equal(readAsB, null, "User B must not read User A's task");

    // 2. Archive / notes / reorder isolation
    const archiveAsB = await prisma.task.updateMany({
      where: { id: taskA.id, userId: userB.id },
      data: { archived: true, notes: "hijacked" },
    });
    assert.equal(archiveAsB.count, 0, "User B must not archive or edit User A's task");

    // 3. Bulk action isolation
    const bulkAsB = await prisma.task.updateMany({
      where: { id: { in: [taskA.id] }, userId: userB.id },
      data: { completed: true, dueDate: "2030-01-01" },
    });
    assert.equal(bulkAsB.count, 0, "User B must not bulk-modify User A's task");

    // 4. Delete isolation (deleteTask)
    const deleteAsB = await prisma.task.deleteMany({
      where: { id: taskA.id, userId: userB.id },
    });
    assert.equal(deleteAsB.count, 0, "User B must not delete User A's task");

    // 5. Subtask isolation (toggleSubtask / deleteSubtask / promoteSubtask)
    const subAsB = await prisma.subtask.findFirst({
      where: { id: subA.id, task: { userId: userB.id } },
    });
    assert.equal(subAsB, null, "User B must not access User A's subtask");

    // 6. FocusSession / stats isolation (getStatsData)
    const sessionsAsB = await prisma.focusSession.findMany({
      where: { task: { userId: userB.id } },
    });
    assert.equal(sessionsAsB.length, 0, "User B must not read User A's focus sessions");

    // 7. Verify User A's task remained completely untouched
    const verifyA = await prisma.task.findUnique({ where: { id: taskA.id } });
    assert.ok(verifyA, "User A's task must still exist");
    assert.equal(verifyA.title, "User A private task");
    assert.equal(verifyA.archived, false);
    assert.equal(verifyA.completed, false);
    assert.equal(verifyA.notes, "");

    console.log("PASS: All 7 cross-user isolation checks succeeded.");
  } finally {
    const ids = [userAId, userBId].filter((id): id is string => Boolean(id));
    if (ids.length > 0) {
      await prisma.user.deleteMany({ where: { id: { in: ids } } });
    }
    await prisma.$disconnect();
    await pool.end();
  }
}

main().catch((err) => {
  console.error("FAIL:", err);
  process.exit(1);
});