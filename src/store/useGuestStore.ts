"use client";

import { create } from "zustand";
import { persist } from "zustand/middleware";
import { addDaysISO, toLocalISODate, type ParsedTask } from "@/lib/parse";

export type GuestSubtask = {
  id: string;
  title: string;
  completed: boolean;
  order: number;
};

export type GuestSession = {
  id: string;
  mode: string;
  durationSeconds: number;
  note: string;
  createdAt: string;
};

export type GuestTask = {
  id: string;
  clientId?: string;
  title: string;
  notes: string;
  completed: boolean;
  archived: boolean;
  priority: string;
  dueDate: string | null;
  project: string | null;
  tags: string[];
  recurrence: string;
  recurringSpawned: boolean;
  estimatedMinutes: number;
  timeSpentSeconds: number;
  order: number;
  createdAt: string;
  completedAt: string | null;
  updatedAt: string;
  subtasks: GuestSubtask[];
  sessions: GuestSession[];
};

function makeId(prefix: string) {
  if (typeof crypto !== "undefined" && crypto.randomUUID) {
    return `${prefix}_${crypto.randomUUID()}`;
  }
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`;
}

function createStarterTasks(): GuestTask[] {
  const now = new Date().toISOString();
  const today = toLocalISODate();
  return [
    {
      id: "starter_1",
      title: "Try clicking Start focus to run a timer session",
      notes:
        "Use Timer, Break, or Pomodoro Cycle—all sessions log automatically.",
      completed: false,
      archived: false,
      priority: "high",
      dueDate: today,
      project: "getting-started",
      tags: ["guide"],
      recurrence: "none",
      recurringSpawned: false,
      estimatedMinutes: 25,
      timeSpentSeconds: 0,
      order: 0,
      createdAt: now,
      completedAt: null,
      updatedAt: now,
      subtasks: [
        {
          id: "starter_sub_1",
          title: "Open Focus mode on this task",
          completed: false,
          order: 0,
        },
        {
          id: "starter_sub_2",
          title: "Try Move to tomorrow on a subtask",
          completed: false,
          order: 1,
        },
      ],
      sessions: [],
    },
    {
      id: "starter_2",
      title: "Add a task using pickers or !high @work #urgent next friday",
      notes: "",
      completed: false,
      archived: false,
      priority: "medium",
      dueDate: today,
      project: "getting-started",
      tags: ["tips"],
      recurrence: "none",
      recurringSpawned: false,
      estimatedMinutes: 15,
      timeSpentSeconds: 0,
      order: 1,
      createdAt: now,
      completedAt: null,
      updatedAt: now,
      subtasks: [],
      sessions: [],
    },
    {
      id: "starter_3",
      title: "Daily check-in",
      notes: "",
      completed: false,
      archived: false,
      priority: "low",
      dueDate: today,
      project: null,
      tags: ["habit"],
      recurrence: "daily",
      recurringSpawned: false,
      estimatedMinutes: 10,
      timeSpentSeconds: 0,
      order: 2,
      createdAt: now,
      completedAt: null,
      updatedAt: now,
      subtasks: [],
      sessions: [],
    },
  ];
}

type GuestState = {
  tasks: GuestTask[];
  bannerDismissed: boolean;
  dismissBanner: () => void;
  addTask: (parsed: ParsedTask & { estimatedMinutes?: number }) => void;
  updateTask: (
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
  ) => { error?: string; ok?: boolean };
  archiveTask: (id: string, archived: boolean) => void;
  bulkCompleteTasks: (ids: string[]) => void;
  bulkArchiveTasks: (ids: string[]) => void;
  bulkRescheduleTasks: (ids: string[], dueDate: string | null) => void;
  reorderTasks: (orderedIds: string[]) => void;
  toggleTask: (
    id: string,
    nextCompleted: boolean,
    clientToday?: string
  ) => { error?: string; ok?: boolean; spawnedNext?: boolean };
  deleteTask: (id: string) => void;
  clearCompletedTasks: () => number;
  duplicateTask: (id: string) => void;
  importLocalTasks: (rawTasks: GuestTask[]) => number;
  addSubtask: (taskId: string, title: string) => void;
  toggleSubtask: (
    taskId: string,
    subtaskId: string,
    nextCompleted: boolean
  ) => void;
  deleteSubtask: (taskId: string, subtaskId: string) => void;
  promoteSubtask: (
    taskId: string,
    subtaskId: string,
    pushToNextDay: boolean,
    clientToday?: string
  ) => void;
  updateTaskNotes: (taskId: string, notes: string) => void;
  saveFocusSession: (
    taskId: string,
    mode: string,
    durationSeconds: number,
    note?: string
  ) => void;
  clearGuestData: () => void;
};

export const useGuestStore = create<GuestState>()(
  persist(
    (set, get) => ({
      tasks: createStarterTasks(),
      bannerDismissed: false,

      dismissBanner: () => set({ bannerDismissed: true }),

      addTask: (parsed) => {
        const cleanTitle = parsed.title.trim();
        if (!cleanTitle) return;
        const now = new Date().toISOString();
        const estimatedMinutes =
          typeof parsed.estimatedMinutes === "number" &&
          parsed.estimatedMinutes > 0
            ? Math.min(600, Math.round(parsed.estimatedMinutes))
            : 25;

        const newTask: GuestTask = {
          id: makeId("task"),
          title: cleanTitle,
          notes: "",
          completed: false,
          archived: false,
          priority: parsed.priority,
          dueDate: parsed.dueDate,
          project: parsed.project,
          tags: parsed.tags,
          recurrence: parsed.recurrence,
          recurringSpawned: false,
          estimatedMinutes,
          timeSpentSeconds: 0,
          order: 0,
          createdAt: now,
          completedAt: null,
          updatedAt: now,
          subtasks: [],
          sessions: [],
        };
        set((state) => ({ tasks: [newTask, ...state.tasks] }));
      },

      updateTask: (id, data) => {
        const existing = get().tasks.find((t) => t.id === id);
        if (!existing) return { error: "Task not found." };

        const nextTitle =
          typeof data.title === "string" ? data.title.trim() : existing.title;
        if (!nextTitle) return { error: "Task title cannot be empty." };

        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === id
              ? {
                  ...t,
                  title: nextTitle,
                  notes: typeof data.notes === "string" ? data.notes : t.notes,
                  priority:
                    data.priority &&
                    ["low", "medium", "high"].includes(data.priority)
                      ? data.priority
                      : t.priority,
                  dueDate:
                    data.dueDate !== undefined ? data.dueDate : t.dueDate,
                  project:
                    data.project !== undefined ? data.project : t.project,
                  tags: Array.isArray(data.tags) ? data.tags : t.tags,
                  recurrence:
                    data.recurrence &&
                    ["none", "daily", "weekly"].includes(data.recurrence)
                      ? data.recurrence
                      : t.recurrence,
                  estimatedMinutes:
                    typeof data.estimatedMinutes === "number"
                      ? Math.min(
                          600,
                          Math.max(1, Math.round(data.estimatedMinutes))
                        )
                      : t.estimatedMinutes,
                  updatedAt: now,
                }
              : t
          ),
        }));
        return { ok: true };
      },

      archiveTask: (id, archived) => {
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === id ? { ...t, archived, updatedAt: now } : t
          ),
        }));
      },

      bulkCompleteTasks: (ids) => {
        const idSet = new Set(ids);
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) => {
            if (!idSet.has(t.id) || t.completed) return t;
            if (t.subtasks.some((s) => !s.completed)) return t;
            return { ...t, completed: true, completedAt: now, updatedAt: now };
          }),
        }));
      },

      bulkArchiveTasks: (ids) => {
        const idSet = new Set(ids);
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            idSet.has(t.id) ? { ...t, archived: true, updatedAt: now } : t
          ),
        }));
      },

      bulkRescheduleTasks: (ids, dueDate) => {
        const idSet = new Set(ids);
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            idSet.has(t.id) ? { ...t, dueDate, updatedAt: now } : t
          ),
        }));
      },

      reorderTasks: (orderedIds) => {
        const rank = new Map<string, number>();
        orderedIds.forEach((id, idx) => rank.set(id, idx));

        set((state) => {
          const next = [...state.tasks]
            .map((t) =>
              rank.has(t.id) ? { ...t, order: rank.get(t.id)! } : t
            )
            .sort((a, b) => a.order - b.order);
          return { tasks: next };
        });
      },

      toggleTask: (id, nextCompleted, clientToday) => {
        const task = get().tasks.find((t) => t.id === id);
        if (!task) return { error: "Task not found." };

        if (nextCompleted && task.subtasks.some((s) => !s.completed)) {
          return { error: "Finish or remove incomplete subtasks first." };
        }

        const now = new Date().toISOString();
        const shouldSpawn =
          nextCompleted && task.recurrence !== "none" && !task.recurringSpawned;

        let spawned: GuestTask | null = null;
        if (shouldSpawn) {
          const today = clientToday || toLocalISODate();
          const baseDate =
            task.dueDate && task.dueDate > today ? task.dueDate : today;
          const offset = task.recurrence === "weekly" ? 7 : 1;
          spawned = {
            ...task,
            id: makeId("task"),
            completed: false,
            completedAt: null,
            dueDate: addDaysISO(baseDate, offset),
            recurringSpawned: false,
            timeSpentSeconds: 0,
            createdAt: now,
            updatedAt: now,
            subtasks: task.subtasks.map((s) => ({
              ...s,
              id: makeId("sub"),
              completed: false,
            })),
            sessions: [],
          };
        }

        set((state) => {
          const updated = state.tasks.map((t) =>
            t.id === id
              ? {
                  ...t,
                  completed: nextCompleted,
                  completedAt: nextCompleted ? now : null,
                  recurringSpawned: shouldSpawn ? true : t.recurringSpawned,
                  updatedAt: now,
                }
              : t
          );
          return { tasks: spawned ? [spawned, ...updated] : updated };
        });

        return { ok: true, spawnedNext: shouldSpawn };
      },

      deleteTask: (id) =>
        set((state) => ({ tasks: state.tasks.filter((t) => t.id !== id) })),

      clearCompletedTasks: () => {
        const completedCount = get().tasks.filter(
          (t) => t.completed && !t.archived
        ).length;
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.completed && !t.archived
              ? { ...t, archived: true, updatedAt: now }
              : t
          ),
        }));
        return completedCount;
      },

      duplicateTask: (id) => {
        const existing = get().tasks.find((t) => t.id === id);
        if (!existing) return;
        const now = new Date().toISOString();
        const copy: GuestTask = {
          ...existing,
          id: makeId("task"),
          title: `${existing.title} (copy)`,
          completed: false,
          archived: false,
          completedAt: null,
          recurringSpawned: false,
          timeSpentSeconds: 0,
          createdAt: now,
          updatedAt: now,
          subtasks: existing.subtasks.map((s, idx) => ({
            id: makeId("sub"),
            title: s.title,
            completed: false,
            order: idx,
          })),
          sessions: [],
        };
        set((state) => ({ tasks: [copy, ...state.tasks] }));
      },

      importLocalTasks: (rawTasks) => {
        if (!Array.isArray(rawTasks) || rawTasks.length === 0) return 0;
        const existingKeys = new Set(
          get().tasks.map((t) => `${t.title}::${t.createdAt}`)
        );
        const existingIds = new Set(get().tasks.map((t) => t.id));
        const toAdd: GuestTask[] = [];
        const now = new Date().toISOString();

        for (const item of rawTasks.slice(0, 500)) {
          const title =
            typeof item?.title === "string" ? item.title.trim() : "";
          if (!title) continue;
          const createdAt =
            typeof item.createdAt === "string" ? item.createdAt : now;
          const key = `${title}::${createdAt}`;
          if ((item.id && existingIds.has(item.id)) || existingKeys.has(key)) {
            continue;
          }
          existingKeys.add(key);

          toAdd.push({
            id: makeId("task"),
            title,
            notes: typeof item.notes === "string" ? item.notes : "",
            completed: Boolean(item.completed),
            archived: Boolean(item.archived),
            priority: ["low", "medium", "high"].includes(item.priority)
              ? item.priority
              : "medium",
            dueDate: typeof item.dueDate === "string" ? item.dueDate : null,
            project: typeof item.project === "string" ? item.project : null,
            tags: Array.isArray(item.tags)
              ? item.tags.filter((x): x is string => typeof x === "string")
              : [],
            recurrence: ["none", "daily", "weekly"].includes(item.recurrence)
              ? item.recurrence
              : "none",
            recurringSpawned: Boolean(item.recurringSpawned),
            estimatedMinutes:
              typeof item.estimatedMinutes === "number"
                ? Math.min(600, Math.max(1, Math.round(item.estimatedMinutes)))
                : 25,
            timeSpentSeconds:
              typeof item.timeSpentSeconds === "number"
                ? Math.max(0, Math.round(item.timeSpentSeconds))
                : 0,
            order: typeof item.order === "number" ? item.order : 0,
            createdAt,
            completedAt:
              typeof item.completedAt === "string" ? item.completedAt : null,
            updatedAt: now,
            subtasks: Array.isArray(item.subtasks)
              ? item.subtasks
                  .filter((s) => typeof s?.title === "string" && s.title.trim())
                  .map((s, idx) => ({
                    id: makeId("sub"),
                    title: s.title.trim(),
                    completed: Boolean(s.completed),
                    order: typeof s.order === "number" ? s.order : idx,
                  }))
              : [],
            sessions: [],
          });
        }

        if (toAdd.length > 0) {
          set((state) => ({ tasks: [...toAdd, ...state.tasks] }));
        }
        return toAdd.length;
      },

      addSubtask: (taskId, title) => {
        const clean = title.trim();
        if (!clean) return;
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  updatedAt: now,
                  subtasks: [
                    ...t.subtasks,
                    {
                      id: makeId("sub"),
                      title: clean,
                      completed: false,
                      order: t.subtasks.length,
                    },
                  ],
                }
              : t
          ),
        }));
      },

      toggleSubtask: (taskId, subtaskId, nextCompleted) => {
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  updatedAt: now,
                  subtasks: t.subtasks.map((s) =>
                    s.id === subtaskId ? { ...s, completed: nextCompleted } : s
                  ),
                }
              : t
          ),
        }));
      },

      deleteSubtask: (taskId, subtaskId) => {
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  updatedAt: now,
                  subtasks: t.subtasks.filter((s) => s.id !== subtaskId),
                }
              : t
          ),
        }));
      },

      promoteSubtask: (taskId, subtaskId, pushToNextDay, clientToday) => {
        const parent = get().tasks.find((t) => t.id === taskId);
        const sub = parent?.subtasks.find((s) => s.id === subtaskId);
        if (!parent || !sub) return;

        const now = new Date().toISOString();
        const today = clientToday || toLocalISODate();
        const baseDate =
          parent.dueDate && parent.dueDate >= today ? parent.dueDate : today;
        const newDueDate = pushToNextDay
          ? addDaysISO(baseDate, 1)
          : parent.dueDate;

        const promoted: GuestTask = {
          id: makeId("task"),
          title: sub.title,
          notes: "",
          completed: false,
          archived: false,
          priority: parent.priority,
          dueDate: newDueDate,
          project: parent.project,
          tags: [],
          recurrence: "none",
          recurringSpawned: false,
          estimatedMinutes: 25,
          timeSpentSeconds: 0,
          order: 0,
          createdAt: now,
          completedAt: null,
          updatedAt: now,
          subtasks: [],
          sessions: [],
        };

        set((state) => ({
          tasks: [
            promoted,
            ...state.tasks.map((t) =>
              t.id === taskId
                ? {
                    ...t,
                    updatedAt: now,
                    subtasks: t.subtasks.filter((s) => s.id !== subtaskId),
                  }
                : t
            ),
          ],
        }));
      },

      updateTaskNotes: (taskId, notes) => {
        const now = new Date().toISOString();
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === taskId ? { ...t, notes, updatedAt: now } : t
          ),
        }));
      },

      saveFocusSession: (taskId, mode, durationSeconds, note = "") => {
        const safeSeconds = Math.max(1, Math.round(durationSeconds));
        const now = new Date().toISOString();
        const session: GuestSession = {
          id: makeId("sess"),
          mode,
          durationSeconds: safeSeconds,
          note: note.trim(),
          createdAt: now,
        };
        set((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === taskId
              ? {
                  ...t,
                  timeSpentSeconds: t.timeSpentSeconds + safeSeconds,
                  updatedAt: now,
                  sessions: [session, ...t.sessions],
                }
              : t
          ),
        }));
      },

      clearGuestData: () => set({ tasks: [] }),
    }),
    {
      name: "focustodo-guest-v1",
    }
  )
);