"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { addDaysISO, parseQuickAdd, toLocalISODate } from "@/lib/parse";

export async function getTasks() {
  const user = await getCurrentUser();
  if (!user) return [];

  return prisma.task.findMany({
    where: { archived: false, userId: user.id },
    include: {
      subtasks: { orderBy: { order: "asc" } },
      sessions: { orderBy: { createdAt: "desc" } },
    },
    orderBy: [{ completed: "asc" }, { order: "asc" }, { createdAt: "desc" }],
  });
}

export async function createTask(rawInput: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (!rawInput.trim()) return { error: "Task title cannot be empty." };

  const parsed = parseQuickAdd(rawInput);

  await prisma.task.create({
    data: {
      userId: user.id,
      title: parsed.title,
      priority: parsed.priority,
      dueDate: parsed.dueDate,
      project: parsed.project,
      tags: parsed.tags,
      recurrence: parsed.recurrence,
    },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function toggleTask(id: string, nextCompleted: boolean) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const existing = await prisma.task.findFirst({
    where: { id, userId: user.id },
    include: { subtasks: true },
  });
  if (!existing) return { error: "Task not found." };

  if (nextCompleted) {
    const openSubtasks = existing.subtasks.filter((s) => !s.completed).length;
    if (openSubtasks > 0) {
      return { error: "Finish or remove incomplete subtasks first." };
    }
  }

  const shouldSpawnNext =
    nextCompleted &&
    existing.recurrence !== "none" &&
    !existing.recurringSpawned;

  if (shouldSpawnNext) {
    const today = toLocalISODate();
    const baseDate =
      existing.dueDate && existing.dueDate > today ? existing.dueDate : today;
    const offsetDays = existing.recurrence === "weekly" ? 7 : 1;
    const nextDue = addDaysISO(baseDate, offsetDays);

    await prisma.$transaction([
      prisma.task.update({
        where: { id },
        data: {
          completed: true,
          completedAt: new Date(),
          recurringSpawned: true,
        },
      }),
      prisma.task.create({
        data: {
          userId: user.id,
          title: existing.title,
          notes: existing.notes,
          priority: existing.priority,
          dueDate: nextDue,
          project: existing.project,
          tags: existing.tags,
          recurrence: existing.recurrence,
          estimatedMinutes: existing.estimatedMinutes,
        },
      }),
    ]);
  } else {
    await prisma.task.update({
      where: { id },
      data: {
        completed: nextCompleted,
        completedAt: nextCompleted ? new Date() : null,
      },
    });
  }

  revalidatePath("/");
  return { ok: true };
}

export async function deleteTask(id: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  await prisma.task.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/");
  return { ok: true };
}

export async function addSubtask(taskId: string, title: string) {
  const user = await getCurrentUser();
  const clean = title.trim();
  if (!user || !clean) return;

  const task = await prisma.task.findFirst({
    where: { id: taskId, userId: user.id },
  });
  if (!task) return;

  await prisma.subtask.create({
    data: { taskId, title: clean },
  });

  revalidatePath("/");
}

export async function toggleSubtask(subtaskId: string, nextCompleted: boolean) {
  const user = await getCurrentUser();
  if (!user) return;

  const sub = await prisma.subtask.findFirst({
    where: { id: subtaskId, task: { userId: user.id } },
  });
  if (!sub) return;

  await prisma.subtask.update({
    where: { id: subtaskId },
    data: { completed: nextCompleted },
  });

  revalidatePath("/");
}

export async function promoteSubtask(
  subtaskId: string,
  pushToNextDay: boolean
) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const sub = await prisma.subtask.findFirst({
    where: { id: subtaskId, task: { userId: user.id } },
    include: { task: true },
  });
  if (!sub) return { error: "Subtask not found." };

  const today = toLocalISODate();
  const baseDate =
    sub.task.dueDate && sub.task.dueDate >= today ? sub.task.dueDate : today;
  const newDueDate = pushToNextDay
    ? addDaysISO(baseDate, 1)
    : sub.task.dueDate;

  await prisma.$transaction([
    prisma.subtask.delete({ where: { id: subtaskId } }),
    prisma.task.create({
      data: {
        userId: user.id,
        title: sub.title,
        priority: sub.task.priority,
        project: sub.task.project,
        dueDate: newDueDate,
      },
    }),
  ]);

  revalidatePath("/");
  return { ok: true };
}

export async function getTaskById(id: string) {
  const user = await getCurrentUser();
  if (!user) return null;

  return prisma.task.findFirst({
    where: { id, userId: user.id },
    include: {
      subtasks: { orderBy: { order: "asc" } },
      sessions: { orderBy: { createdAt: "desc" } },
    },
  });
}

export async function saveFocusSession(
  taskId: string,
  mode: string,
  durationSeconds: number,
  note = ""
) {
  const user = await getCurrentUser();
  if (!user) return;

  const task = await prisma.task.findFirst({
    where: { id: taskId, userId: user.id },
  });
  if (!task) return;

  const safeSeconds = Math.max(1, Math.round(durationSeconds));

  await prisma.$transaction([
    prisma.focusSession.create({
      data: {
        taskId,
        mode,
        durationSeconds: safeSeconds,
        note: note.trim(),
      },
    }),
    prisma.task.update({
      where: { id: taskId },
      data: {
        timeSpentSeconds: { increment: safeSeconds },
      },
    }),
  ]);

  revalidatePath(`/focus/${taskId}`);
  revalidatePath("/");
}

export async function updateTaskNotes(taskId: string, notes: string) {
  const user = await getCurrentUser();
  if (!user) return;

  await prisma.task.updateMany({
    where: { id: taskId, userId: user.id },
    data: { notes },
  });

  revalidatePath(`/focus/${taskId}`);
}

export async function getStatsData() {
  const user = await getCurrentUser();
  if (!user) return { tasks: [], sessions: [] };

  const [tasks, sessions] = await Promise.all([
    prisma.task.findMany({
      where: { userId: user.id },
      select: {
        id: true,
        completed: true,
        completedAt: true,
        timeSpentSeconds: true,
        project: true,
      },
    }),
    prisma.focusSession.findMany({
      where: { task: { userId: user.id } },
      orderBy: { createdAt: "desc" },
      select: {
        id: true,
        mode: true,
        durationSeconds: true,
        createdAt: true,
      },
    }),
  ]);

  return { tasks, sessions };
}