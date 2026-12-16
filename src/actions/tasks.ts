"use server";

import { revalidatePath } from "next/cache";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { addDaysISO, toLocalISODate, type ParsedTask } from "@/lib/parse";
import type { GuestTask } from "@/store/useGuestStore";

export async function getTasks() {
  const user = await getCurrentUser();
  if (!user) return [];

  return prisma.task.findMany({
    where: { userId: user.id },
    include: {
      subtasks: { orderBy: { order: "asc" } },
      sessions: { orderBy: { createdAt: "desc" } },
    },
    orderBy: [{ completed: "asc" }, { order: "asc" }, { createdAt: "desc" }],
  });
}

export async function createTask(
  input: ParsedTask & { estimatedMinutes?: number }
) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const cleanTitle = input.title.trim();
  if (!cleanTitle) return { error: "Task title cannot be empty." };

  const estimatedMinutes =
    typeof input.estimatedMinutes === "number" && input.estimatedMinutes > 0
      ? Math.min(600, Math.round(input.estimatedMinutes))
      : 25;

  await prisma.task.create({
    data: {
      userId: user.id,
      title: cleanTitle,
      priority: input.priority,
      dueDate: input.dueDate,
      project: input.project,
      tags: input.tags,
      recurrence: input.recurrence,
      estimatedMinutes,
    },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function updateTask(
  id: string,
  data: {
    title?: string;
    notes?: string;
    priority?: string;
    dueDate?: string | null;
    project?: string | null;
    tags?: string[];
    recurrence?: string;
    estimatedMinutes?: number;
  }
) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const existing = await prisma.task.findFirst({
    where: { id, userId: user.id },
  });
  if (!existing) return { error: "Task not found." };

  const nextTitle =
    typeof data.title === "string" ? data.title.trim() : existing.title;
  if (!nextTitle) return { error: "Task title cannot be empty." };

  const priority =
    data.priority && ["low", "medium", "high"].includes(data.priority)
      ? data.priority
      : existing.priority;

  const recurrence =
    data.recurrence && ["none", "daily", "weekly"].includes(data.recurrence)
      ? data.recurrence
      : existing.recurrence;

  const estimatedMinutes =
    typeof data.estimatedMinutes === "number"
      ? Math.min(600, Math.max(1, Math.round(data.estimatedMinutes)))
      : existing.estimatedMinutes;

  await prisma.task.update({
    where: { id },
    data: {
      title: nextTitle,
      notes: typeof data.notes === "string" ? data.notes : existing.notes,
      priority,
      dueDate: data.dueDate !== undefined ? data.dueDate : existing.dueDate,
      project: data.project !== undefined ? data.project : existing.project,
      tags: Array.isArray(data.tags) ? data.tags : existing.tags,
      recurrence,
      estimatedMinutes,
    },
  });

  revalidatePath("/");
  revalidatePath(`/focus/${id}`);
  return { ok: true };
}

export async function archiveTask(id: string, archived: boolean) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  await prisma.task.updateMany({
    where: { id, userId: user.id },
    data: { archived },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function bulkCompleteTasks(ids: string[]) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (!Array.isArray(ids) || ids.length === 0) return { ok: true };

  await prisma.task.updateMany({
    where: { id: { in: ids }, userId: user.id },
    data: { completed: true, completedAt: new Date() },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function bulkArchiveTasks(ids: string[]) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (!Array.isArray(ids) || ids.length === 0) return { ok: true };

  await prisma.task.updateMany({
    where: { id: { in: ids }, userId: user.id },
    data: { archived: true },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function bulkRescheduleTasks(
  ids: string[],
  dueDate: string | null
) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (!Array.isArray(ids) || ids.length === 0) return { ok: true };

  await prisma.task.updateMany({
    where: { id: { in: ids }, userId: user.id },
    data: { dueDate },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function reorderTasks(orderedIds: string[]) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (!Array.isArray(orderedIds) || orderedIds.length === 0) {
    return { ok: true };
  }

  await prisma.$transaction(
    orderedIds.map((id, index) =>
      prisma.task.updateMany({
        where: { id, userId: user.id },
        data: { order: index },
      })
    )
  );

  revalidatePath("/");
  return { ok: true };
}

export async function toggleTask(
  id: string,
  nextCompleted: boolean,
  clientToday?: string
) {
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
    const today = clientToday || toLocalISODate();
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
  return { ok: true, spawnedNext: shouldSpawnNext };
}

export async function deleteTask(id: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  await prisma.task.deleteMany({ where: { id, userId: user.id } });
  revalidatePath("/");
  return { ok: true };
}

export async function clearCompletedTasks() {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first.", count: 0 };

  const result = await prisma.task.updateMany({
    where: { userId: user.id, completed: true, archived: false },
    data: { archived: true },
  });

  revalidatePath("/");
  return { ok: true, count: result.count };
}

export async function duplicateTask(id: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const existing = await prisma.task.findFirst({
    where: { id, userId: user.id },
    include: { subtasks: { orderBy: { order: "asc" } } },
  });
  if (!existing) return { error: "Task not found." };

  await prisma.task.create({
    data: {
      userId: user.id,
      title: `${existing.title} (copy)`,
      notes: existing.notes,
      priority: existing.priority,
      dueDate: existing.dueDate,
      project: existing.project,
      tags: existing.tags,
      recurrence: existing.recurrence,
      estimatedMinutes: existing.estimatedMinutes,
      subtasks:
        existing.subtasks.length > 0
          ? {
              create: existing.subtasks.map((s, idx) => ({
                title: s.title,
                completed: false,
                order: idx,
              })),
            }
          : undefined,
    },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function addSubtask(taskId: string, title: string) {
  const user = await getCurrentUser();
  const clean = title.trim();
  if (!user || !clean) return { error: "Subtask title cannot be empty." };

  const task = await prisma.task.findFirst({
    where: { id: taskId, userId: user.id },
  });
  if (!task) return { error: "Task not found." };

  await prisma.subtask.create({
    data: { taskId, title: clean },
  });

  revalidatePath("/");
  revalidatePath(`/focus/${taskId}`);
  return { ok: true };
}

export async function toggleSubtask(subtaskId: string, nextCompleted: boolean) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const sub = await prisma.subtask.findFirst({
    where: { id: subtaskId, task: { userId: user.id } },
  });
  if (!sub) return { error: "Subtask not found." };

  await prisma.subtask.update({
    where: { id: subtaskId },
    data: { completed: nextCompleted },
  });

  revalidatePath("/");
  revalidatePath(`/focus/${sub.taskId}`);
  return { ok: true };
}

export async function deleteSubtask(subtaskId: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const sub = await prisma.subtask.findFirst({
    where: { id: subtaskId, task: { userId: user.id } },
  });
  if (!sub) return { error: "Subtask not found." };

  await prisma.subtask.delete({ where: { id: subtaskId } });

  revalidatePath("/");
  revalidatePath(`/focus/${sub.taskId}`);
  return { ok: true };
}

export async function promoteSubtask(
  subtaskId: string,
  pushToNextDay: boolean,
  clientToday?: string
) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const sub = await prisma.subtask.findFirst({
    where: { id: subtaskId, task: { userId: user.id } },
    include: { task: true },
  });
  if (!sub) return { error: "Subtask not found." };

  const today = clientToday || toLocalISODate();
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
  revalidatePath(`/focus/${sub.taskId}`);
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
  revalidatePath("/");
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

export async function importTasks(rawTasks: GuestTask[]) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first.", imported: 0 };
  if (!Array.isArray(rawTasks) || rawTasks.length === 0) {
    return { ok: true, imported: 0 };
  }

  const existing = await prisma.task.findMany({
    where: { userId: user.id },
    select: { title: true, createdAt: true },
  });
  const existingKeys = new Set(
    existing.map((t) => `${t.title}::${t.createdAt.toISOString()}`)
  );

  let imported = 0;
  const safeList = rawTasks.slice(0, 500);

  for (const item of safeList) {
    const cleanTitle = typeof item.title === "string" ? item.title.trim() : "";
    if (!cleanTitle) continue;

    const createdDate = item.createdAt ? new Date(item.createdAt) : new Date();
    const validCreated = Number.isNaN(createdDate.getTime())
      ? new Date()
      : createdDate;
    const dedupKey = `${cleanTitle}::${validCreated.toISOString()}`;
    if (existingKeys.has(dedupKey)) continue;

    const priority = ["low", "medium", "high"].includes(item.priority)
      ? item.priority
      : "medium";
    const recurrence = ["none", "daily", "weekly"].includes(item.recurrence)
      ? item.recurrence
      : "none";
    const tags = Array.isArray(item.tags)
      ? item.tags.filter((t): t is string => typeof t === "string").slice(0, 20)
      : [];

    const subtasks = Array.isArray(item.subtasks)
      ? item.subtasks
          .filter((s) => typeof s?.title === "string" && s.title.trim())
          .slice(0, 50)
          .map((s, idx) => ({
            title: s.title.trim(),
            completed: Boolean(s.completed),
            order: typeof s.order === "number" ? s.order : idx,
          }))
      : [];

    const sessions = Array.isArray(item.sessions)
      ? item.sessions
          .filter(
            (s) =>
              typeof s?.durationSeconds === "number" && s.durationSeconds > 0
          )
          .slice(0, 100)
          .map((s) => ({
            mode: typeof s.mode === "string" ? s.mode : "timer",
            durationSeconds: Math.min(86400, Math.round(s.durationSeconds)),
            note: typeof s.note === "string" ? s.note.trim() : "",
          }))
      : [];

    await prisma.task.create({
      data: {
        userId: user.id,
        title: cleanTitle,
        notes: typeof item.notes === "string" ? item.notes : "",
        completed: Boolean(item.completed),
        archived: Boolean(item.archived),
        priority,
        dueDate: typeof item.dueDate === "string" ? item.dueDate : null,
        project: typeof item.project === "string" ? item.project : null,
        tags,
        recurrence,
        recurringSpawned: Boolean(item.recurringSpawned),
        estimatedMinutes:
          typeof item.estimatedMinutes === "number"
            ? Math.min(600, Math.max(1, Math.round(item.estimatedMinutes)))
            : 25,
        timeSpentSeconds:
          typeof item.timeSpentSeconds === "number"
            ? Math.max(0, Math.round(item.timeSpentSeconds))
            : 0,
        createdAt: validCreated,
        completedAt:
          item.completed && item.completedAt
            ? new Date(item.completedAt)
            : null,
        subtasks: subtasks.length > 0 ? { create: subtasks } : undefined,
        sessions: sessions.length > 0 ? { create: sessions } : undefined,
      },
    });

    imported += 1;
  }

  revalidatePath("/");
  revalidatePath("/stats");
  return { ok: true, imported };
}