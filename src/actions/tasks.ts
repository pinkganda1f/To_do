"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { prisma } from "@/lib/prisma";
import { getCurrentUser } from "@/lib/auth";
import { addDaysISO, toLocalISODate, type ParsedTask } from "@/lib/parse";
import type { GuestTask } from "@/store/useGuestStore";

const idSchema = z.string().trim().min(1).max(100);
const idArraySchema = z.array(idSchema).min(1).max(200);
const isoDateSchema = z.string().regex(/^\d{4}-\d{2}-\d{2}$/);
const prioritySchema = z.enum(["low", "medium", "high"]);
const recurrenceSchema = z.enum(["none", "daily", "weekly"]);
const focusModeSchema = z.enum([
  "focus",
  "shortBreak",
  "longBreak",
  "timer",
  "work",
  "break",
]);
const tagsSchema = z.array(z.string().trim().min(1).max(40)).max(20);

const createTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title cannot be empty.").max(300),
  priority: prioritySchema.default("medium"),
  dueDate: isoDateSchema.nullable().default(null),
  project: z.string().trim().max(80).nullable().default(null),
  tags: tagsSchema.default([]),
  recurrence: recurrenceSchema.default("none"),
  estimatedMinutes: z.number().finite().min(1).max(600).default(25),
});

const updateTaskSchema = z.object({
  title: z.string().trim().min(1, "Task title cannot be empty.").max(300).optional(),
  notes: z.string().max(20000).optional(),
  priority: prioritySchema.optional(),
  dueDate: isoDateSchema.nullable().optional(),
  project: z.string().trim().max(80).nullable().optional(),
  tags: tagsSchema.optional(),
  recurrence: recurrenceSchema.optional(),
  estimatedMinutes: z.number().finite().min(1).max(600).optional(),
});

const saveSessionSchema = z.object({
  taskId: idSchema,
  mode: focusModeSchema,
  durationSeconds: z.number().finite().min(5).max(14400),
  note: z.string().max(1000).default(""),
});

export async function getTasks() {
  const user = await getCurrentUser();
  if (!user) return [];

  return prisma.task.findMany({
    where: { userId: user.id },
    include: {
      subtasks: { orderBy: { order: "asc" } },
      // Cap board session history to keep payloads bounded; /stats & /focus load full history
      sessions: { orderBy: { createdAt: "desc" }, take: 20 },
    },
    orderBy: [{ completed: "asc" }, { order: "asc" }, { createdAt: "desc" }],
  });
}

export async function createTask(
  input: ParsedTask & { estimatedMinutes?: number }
) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const parsed = createTaskSchema.safeParse(input);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || "Invalid task input." };
  }

  await prisma.task.create({
    data: {
      userId: user.id,
      title: parsed.data.title,
      priority: parsed.data.priority,
      dueDate: parsed.data.dueDate,
      project: parsed.data.project || null,
      tags: parsed.data.tags,
      recurrence: parsed.data.recurrence,
      estimatedMinutes: Math.round(parsed.data.estimatedMinutes),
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

  if (!idSchema.safeParse(id).success) return { error: "Invalid task ID." };

  const parsed = updateTaskSchema.safeParse(data);
  if (!parsed.success) {
    return { error: parsed.error.issues[0]?.message || "Invalid update data." };
  }

  const existing = await prisma.task.findFirst({
    where: { id, userId: user.id },
  });
  if (!existing) return { error: "Task not found." };

  const next = parsed.data;
  await prisma.task.update({
    where: { id },
    data: {
      title: next.title ?? existing.title,
      notes: next.notes ?? existing.notes,
      priority: next.priority ?? existing.priority,
      dueDate: next.dueDate !== undefined ? next.dueDate : existing.dueDate,
      project:
        next.project !== undefined ? next.project || null : existing.project,
      tags: next.tags ?? existing.tags,
      recurrence: next.recurrence ?? existing.recurrence,
      estimatedMinutes:
        next.estimatedMinutes !== undefined
          ? Math.round(next.estimatedMinutes)
          : existing.estimatedMinutes,
    },
  });

  revalidatePath("/");
  revalidatePath(`/focus/${id}`);
  return { ok: true };
}

export async function archiveTask(id: string, archived: boolean) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (!idSchema.safeParse(id).success) return { error: "Invalid task ID." };

  await prisma.task.updateMany({
    where: { id, userId: user.id },
    data: { archived: Boolean(archived) },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function bulkCompleteTasks(ids: string[]) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const parsed = idArraySchema.safeParse(ids);
  if (!parsed.success) return { ok: true };

  // Only complete open tasks with no incomplete subtasks; preserve completedAt on already-done tasks
  await prisma.task.updateMany({
    where: {
      id: { in: parsed.data },
      userId: user.id,
      completed: false,
      subtasks: { none: { completed: false } },
    },
    data: { completed: true, completedAt: new Date() },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function bulkArchiveTasks(ids: string[]) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const parsed = idArraySchema.safeParse(ids);
  if (!parsed.success) return { ok: true };

  await prisma.task.updateMany({
    where: { id: { in: parsed.data }, userId: user.id },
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

  const parsedIds = idArraySchema.safeParse(ids);
  if (!parsedIds.success) return { ok: true };

  const parsedDate = isoDateSchema.nullable().safeParse(dueDate);
  if (!parsedDate.success) return { error: "Invalid date format." };

  await prisma.task.updateMany({
    where: { id: { in: parsedIds.data }, userId: user.id },
    data: { dueDate: parsedDate.data },
  });

  revalidatePath("/");
  return { ok: true };
}

export async function reorderTasks(orderedIds: string[]) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };

  const parsed = idArraySchema.safeParse(orderedIds);
  if (!parsed.success) return { ok: true };

  await prisma.$transaction(
    parsed.data.map((id, index) =>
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
  if (!idSchema.safeParse(id).success) return { error: "Invalid task ID." };

  const safeToday =
    clientToday && isoDateSchema.safeParse(clientToday).success
      ? clientToday
      : toLocalISODate();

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
    const baseDate =
      existing.dueDate && existing.dueDate > safeToday
        ? existing.dueDate
        : safeToday;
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
        completed: Boolean(nextCompleted),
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
  if (!idSchema.safeParse(id).success) return { error: "Invalid task ID." };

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
  if (!idSchema.safeParse(id).success) return { error: "Invalid task ID." };

  const existing = await prisma.task.findFirst({
    where: { id, userId: user.id },
    include: { subtasks: { orderBy: { order: "asc" } } },
  });
  if (!existing) return { error: "Task not found." };

  await prisma.task.create({
    data: {
      userId: user.id,
      title: `${existing.title} (copy)`.slice(0, 300),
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
  if (!user) return { error: "Please log in first." };

  const parsedTitle = z.string().trim().min(1).max(300).safeParse(title);
  if (!parsedTitle.success || !idSchema.safeParse(taskId).success) {
    return { error: "Subtask title cannot be empty." };
  }

  const task = await prisma.task.findFirst({
    where: { id: taskId, userId: user.id },
    select: { id: true },
  });
  if (!task) return { error: "Task not found." };

  await prisma.subtask.create({
    data: { taskId, title: parsedTitle.data },
  });

  revalidatePath("/");
  revalidatePath(`/focus/${taskId}`);
  return { ok: true };
}

export async function toggleSubtask(subtaskId: string, nextCompleted: boolean) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (!idSchema.safeParse(subtaskId).success) {
    return { error: "Invalid subtask ID." };
  }

  const sub = await prisma.subtask.findFirst({
    where: { id: subtaskId, task: { userId: user.id } },
    select: { id: true, taskId: true },
  });
  if (!sub) return { error: "Subtask not found." };

  await prisma.subtask.update({
    where: { id: subtaskId },
    data: { completed: Boolean(nextCompleted) },
  });

  revalidatePath("/");
  revalidatePath(`/focus/${sub.taskId}`);
  return { ok: true };
}

export async function deleteSubtask(subtaskId: string) {
  const user = await getCurrentUser();
  if (!user) return { error: "Please log in first." };
  if (!idSchema.safeParse(subtaskId).success) {
    return { error: "Invalid subtask ID." };
  }

  const sub = await prisma.subtask.findFirst({
    where: { id: subtaskId, task: { userId: user.id } },
    select: { id: true, taskId: true },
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
  if (!idSchema.safeParse(subtaskId).success) {
    return { error: "Invalid subtask ID." };
  }

  const sub = await prisma.subtask.findFirst({
    where: { id: subtaskId, task: { userId: user.id } },
    include: { task: true },
  });
  if (!sub) return { error: "Subtask not found." };

  const today =
    clientToday && isoDateSchema.safeParse(clientToday).success
      ? clientToday
      : toLocalISODate();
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
  if (!user || !idSchema.safeParse(id).success) return null;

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

  const parsed = saveSessionSchema.safeParse({
    taskId,
    mode,
    durationSeconds,
    note,
  });
  if (!parsed.success) return;

  const task = await prisma.task.findFirst({
    where: { id: parsed.data.taskId, userId: user.id },
    select: { id: true },
  });
  if (!task) return;

  const safeSeconds = Math.round(parsed.data.durationSeconds);

  await prisma.$transaction([
    prisma.focusSession.create({
      data: {
        taskId: parsed.data.taskId,
        mode: parsed.data.mode,
        durationSeconds: safeSeconds,
        note: parsed.data.note.trim(),
      },
    }),
    prisma.task.update({
      where: { id: parsed.data.taskId },
      data: {
        timeSpentSeconds: { increment: safeSeconds },
      },
    }),
  ]);

  revalidatePath(`/focus/${parsed.data.taskId}`);
  revalidatePath("/");
}

export async function updateTaskNotes(taskId: string, notes: string) {
  const user = await getCurrentUser();
  if (!user) return;

  if (!idSchema.safeParse(taskId).success) return;
  const parsedNotes = z.string().max(20000).safeParse(notes);
  if (!parsedNotes.success) return;

  await prisma.task.updateMany({
    where: { id: taskId, userId: user.id },
    data: { notes: parsedNotes.data },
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
    select: { clientId: true, title: true, createdAt: true },
  });
  const existingClientIds = new Set(
    existing
      .map((t) => t.clientId)
      .filter((cid): cid is string => typeof cid === "string" && cid.length > 0)
  );
  const existingKeys = new Set(
    existing.map((t) => `${t.title}::${t.createdAt.toISOString()}`)
  );

  let imported = 0;
  const safeList = rawTasks.slice(0, 500);

  for (const item of safeList) {
    const cleanTitle =
      typeof item?.title === "string" ? item.title.trim().slice(0, 300) : "";
    if (!cleanTitle) continue;

    const rawClientId =
      typeof item.clientId === "string" && item.clientId.trim()
        ? item.clientId.trim()
        : typeof item.id === "string" && item.id.trim()
          ? item.id.trim()
          : null;
    const clientId = rawClientId ? rawClientId.slice(0, 120) : null;

    if (clientId && existingClientIds.has(clientId)) continue;

    const createdDate = item.createdAt ? new Date(item.createdAt) : new Date();
    const validCreated = Number.isNaN(createdDate.getTime())
      ? new Date()
      : createdDate;
    const dedupKey = `${cleanTitle}::${validCreated.toISOString()}`;
    if (!clientId && existingKeys.has(dedupKey)) continue;

    if (clientId) existingClientIds.add(clientId);
    existingKeys.add(dedupKey);

    const priorityParsed = prioritySchema.safeParse(item.priority);
    const priority = priorityParsed.success ? priorityParsed.data : "medium";

    const recurrenceParsed = recurrenceSchema.safeParse(item.recurrence);
    const recurrence = recurrenceParsed.success ? recurrenceParsed.data : "none";

    const dueDate =
      typeof item.dueDate === "string" &&
      isoDateSchema.safeParse(item.dueDate).success
        ? item.dueDate
        : null;

    const project =
      typeof item.project === "string"
        ? item.project.trim().slice(0, 80) || null
        : null;

    const tags = Array.isArray(item.tags)
      ? item.tags
          .filter((t): t is string => typeof t === "string" && t.trim().length > 0)
          .map((t) => t.trim().slice(0, 40))
          .slice(0, 20)
      : [];

    const subtasks = Array.isArray(item.subtasks)
      ? item.subtasks
          .filter((s) => typeof s?.title === "string" && s.title.trim())
          .slice(0, 50)
          .map((s, idx) => ({
            title: s.title.trim().slice(0, 300),
            completed: Boolean(s.completed),
            order: typeof s.order === "number" ? Math.round(s.order) : idx,
          }))
      : [];

    const sessions = Array.isArray(item.sessions)
      ? item.sessions
          .filter(
            (s) =>
              typeof s?.durationSeconds === "number" &&
              Number.isFinite(s.durationSeconds) &&
              s.durationSeconds >= 5
          )
          .slice(0, 100)
          .map((s) => {
            const modeParsed = focusModeSchema.safeParse(s.mode);
            return {
              mode: modeParsed.success ? modeParsed.data : "focus",
              durationSeconds: Math.min(14400, Math.round(s.durationSeconds)),
              note:
                typeof s.note === "string" ? s.note.trim().slice(0, 1000) : "",
            };
          })
      : [];

    await prisma.task.create({
      data: {
        userId: user.id,
        clientId,
        title: cleanTitle,
        notes:
          typeof item.notes === "string" ? item.notes.slice(0, 20000) : "",
        completed: Boolean(item.completed),
        archived: Boolean(item.archived),
        priority,
        dueDate,
        project,
        tags,
        recurrence,
        recurringSpawned: Boolean(item.recurringSpawned),
        estimatedMinutes:
          typeof item.estimatedMinutes === "number" &&
          Number.isFinite(item.estimatedMinutes)
            ? Math.min(600, Math.max(1, Math.round(item.estimatedMinutes)))
            : 25,
        timeSpentSeconds:
          typeof item.timeSpentSeconds === "number" &&
          Number.isFinite(item.timeSpentSeconds)
            ? Math.min(8640000, Math.max(0, Math.round(item.timeSpentSeconds)))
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