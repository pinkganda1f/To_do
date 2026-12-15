"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowRight,
  BarChart3,
  Calendar,
  Check,
  Folder,
  LogOut,
  Plus,
  Repeat,
  Search,
  Split,
  Timer,
  Trash2,
} from "lucide-react";
import { logoutUser } from "@/actions/auth";
import {
  addSubtask,
  createTask,
  deleteTask,
  promoteSubtask,
  toggleSubtask,
  toggleTask,
} from "@/actions/tasks";
import { toLocalISODate } from "@/lib/parse";

type SubtaskItem = {
  id: string;
  title: string;
  completed: boolean;
};

type TaskItem = {
  id: string;
  title: string;
  completed: boolean;
  priority: string;
  dueDate: string | null;
  project: string | null;
  tags: string[];
  recurrence: string;
  timeSpentSeconds: number;
  subtasks: SubtaskItem[];
};

type FilterTab = "all" | "today" | "upcoming" | "done";

const PRIORITY_STYLES: Record<string, string> = {
  high: "bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/50 dark:text-rose-300 dark:border-rose-900",
  medium:
    "bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/50 dark:text-amber-300 dark:border-amber-900",
  low: "bg-zinc-100 text-zinc-600 border-zinc-200 dark:bg-zinc-800 dark:text-zinc-300 dark:border-zinc-700",
};

export default function TaskBoard({
  initialTasks,
  userName,
}: {
  initialTasks: TaskItem[];
  userName?: string;
}) {
  const [title, setTitle] = useState("");
  const [search, setSearch] = useState("");
  const [tab, setTab] = useState<FilterTab>("all");
  const [subtaskInputs, setSubtaskInputs] = useState<Record<string, string>>(
    {}
  );
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const today = toLocalISODate();

  function handleAddTask(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setErrorMsg(null);
    const text = title;
    setTitle("");
    startTransition(async () => {
      const res = await createTask(text);
      if (res?.error) setErrorMsg(res.error);
    });
  }

  const filteredTasks = initialTasks.filter((task) => {
    if (tab === "done" && !task.completed) return false;
    if (tab === "all" && task.completed) return false;
    if (tab === "today" && (task.completed || task.dueDate !== today)) {
      return false;
    }
    if (
      tab === "upcoming" &&
      (task.completed || !task.dueDate || task.dueDate <= today)
    ) {
      return false;
    }

    if (search.trim()) {
      const q = search.toLowerCase();
      const hay = [
        task.title,
        task.project ?? "",
        ...task.tags,
        ...task.subtasks.map((s) => s.title),
      ]
        .join(" ")
        .toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  const counts = {
    all: initialTasks.filter((t) => !t.completed).length,
    today: initialTasks.filter((t) => !t.completed && t.dueDate === today)
      .length,
    upcoming: initialTasks.filter(
      (t) => !t.completed && t.dueDate && t.dueDate > today
    ).length,
    done: initialTasks.filter((t) => t.completed).length,
  };

  return (
    <div className="mx-auto max-w-3xl px-4 py-10">
      <header className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
            My Tasks
          </h1>
          <p className="text-sm text-zinc-500">
            Saved live in PostgreSQL via Next.js Server Actions
          </p>
        </div>

        <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
          <Link
            href="/stats"
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <BarChart3 className="h-4 w-4 text-indigo-500" />
            Stats
          </Link>

          <button
            type="button"
            onClick={() =>
              startTransition(async () => {
                await logoutUser();
              })
            }
            title={userName ? `Signed in as ${userName}` : "Sign out"}
            className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 bg-white px-3 py-2 text-xs font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-200 dark:hover:bg-zinc-800"
          >
            <LogOut className="h-4 w-4 text-zinc-500" />
            {userName ?? "Log out"}
          </button>

          <div className="relative flex-1 sm:w-56">
            <Search className="pointer-events-none absolute top-2.5 left-3 h-4 w-4 text-zinc-400" />
            <input
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder="Search tasks, @project, #tag..."
              className="w-full rounded-xl border border-zinc-200 bg-white py-2 pr-3 pl-9 text-xs outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-900 dark:text-zinc-100"
            />
          </div>
        </div>
      </header>

      {errorMsg && (
        <div className="mb-4 rounded-xl border border-amber-300 bg-amber-50 px-4 py-2.5 text-sm text-amber-800 dark:border-amber-900 dark:bg-amber-950/60 dark:text-amber-200">
          {errorMsg}
        </div>
      )}

      <form onSubmit={handleAddTask} className="mb-2 flex gap-2">
        <input
          value={title}
          onChange={(e) => setTitle(e.target.value)}
          placeholder="Add a task (e.g. Finish report !high @work #urgent tomorrow)"
          className="flex-1 rounded-xl border border-zinc-300 bg-white px-4 py-2.5 text-sm outline-none focus:border-indigo-500 dark:border-zinc-700 dark:bg-zinc-900 dark:text-zinc-100"
        />
        <button
          type="submit"
          disabled={isPending}
          className="inline-flex items-center gap-1.5 rounded-xl bg-indigo-600 px-4 py-2.5 text-sm font-medium text-white hover:bg-indigo-500 disabled:opacity-50"
        >
          <Plus className="h-4 w-4" />
          Add
        </button>
      </form>
      <p className="mb-6 text-xs text-zinc-400">
        Shortcuts: <code className="text-zinc-500">!high/!med/!low</code> ·{" "}
        <code className="text-zinc-500">@project</code> ·{" "}
        <code className="text-zinc-500">#tag</code> ·{" "}
        <code className="text-zinc-500">today / tomorrow / every day</code>
      </p>

      {/* Filter Tabs */}
      <div className="mb-5 flex flex-wrap gap-1.5 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-900">
        {(
          [
            ["all", "Active"],
            ["today", "Today"],
            ["upcoming", "Upcoming"],
            ["done", "Completed"],
          ] as [FilterTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setTab(key)}
            className={`flex-1 rounded-lg px-3 py-1.5 text-xs font-medium transition ${
              tab === key
                ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-800 dark:text-zinc-100"
                : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
            }`}
          >
            {label} ({counts[key]})
          </button>
        ))}
      </div>

      <div className="space-y-3">
        {filteredTasks.length === 0 && (
          <p className="rounded-xl border border-dashed border-zinc-300 p-8 text-center text-sm text-zinc-500 dark:border-zinc-700">
            No tasks match this view.
          </p>
        )}

        {filteredTasks.map((task) => {
          const isOverdue =
            !task.completed && task.dueDate && task.dueDate < today;

          return (
            <div
              key={task.id}
              className="rounded-2xl border border-zinc-200 bg-white p-4 shadow-sm dark:border-zinc-800 dark:bg-zinc-900"
            >
              <div className="flex items-start justify-between gap-3">
                <button
                  type="button"
                  onClick={() => {
                    setErrorMsg(null);
                    startTransition(async () => {
                      const res = await toggleTask(task.id, !task.completed);
                      if (res?.error) setErrorMsg(res.error);
                    });
                  }}
                  className="flex items-start gap-3 text-left"
                >
                  <span
                    className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border ${
                      task.completed
                        ? "border-indigo-600 bg-indigo-600 text-white"
                        : "border-zinc-300 dark:border-zinc-600"
                    }`}
                  >
                    {task.completed && <Check className="h-3.5 w-3.5" />}
                  </span>
                  <div>
                    <span
                      className={`block text-sm font-medium ${
                        task.completed
                          ? "text-zinc-400 line-through"
                          : "text-zinc-900 dark:text-zinc-100"
                      }`}
                    >
                      {task.title}
                    </span>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
                      <span
                        className={`rounded-md border px-1.5 py-0.5 text-[10px] font-medium capitalize ${
                          PRIORITY_STYLES[task.priority] ?? PRIORITY_STYLES.medium
                        }`}
                      >
                        {task.priority}
                      </span>

                      {task.dueDate && (
                        <span
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] font-medium ${
                            isOverdue
                              ? "bg-rose-50 text-rose-700 dark:bg-rose-950/60 dark:text-rose-300"
                              : task.dueDate === today
                              ? "bg-indigo-50 text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300"
                              : "bg-zinc-100 text-zinc-600 dark:bg-zinc-800 dark:text-zinc-300"
                          }`}
                        >
                          <Calendar className="h-3 w-3" />
                          {task.dueDate === today ? "Today" : task.dueDate}
                        </span>
                      )}

                      {task.recurrence !== "none" && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-violet-50 px-1.5 py-0.5 text-[10px] font-medium text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                          <Repeat className="h-3 w-3" />
                          {task.recurrence}
                        </span>
                      )}

                      {task.project && (
                        <span className="inline-flex items-center gap-1 rounded-md bg-sky-50 px-1.5 py-0.5 text-[10px] font-medium text-sky-700 dark:bg-sky-950/60 dark:text-sky-300">
                          <Folder className="h-3 w-3" />@{task.project}
                        </span>
                      )}

                      {task.tags.map((tag) => (
                        <span
                          key={tag}
                          className="rounded-md bg-emerald-50 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300"
                        >
                          #{tag}
                        </span>
                      ))}

                      {task.timeSpentSeconds > 0 && (
                        <span className="text-[10px] font-medium text-indigo-600 dark:text-indigo-400">
                          {Math.floor(task.timeSpentSeconds / 60)}m{" "}
                          {task.timeSpentSeconds % 60}s focused
                        </span>
                      )}
                    </div>
                  </div>
                </button>

                <div className="flex shrink-0 items-center gap-1">
                  <Link
                    href={`/focus/${task.id}`}
                    className="inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950/40"
                  >
                    <Timer className="h-3.5 w-3.5" />
                    Focus
                  </Link>
                  <button
                    type="button"
                    onClick={() =>
                      startTransition(async () => {
                        await deleteTask(task.id);
                      })
                    }
                    aria-label="Delete task"
                    className="rounded-lg p-1.5 text-zinc-400 hover:bg-red-50 hover:text-red-600 dark:hover:bg-red-950/40"
                  >
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </div>

              {task.subtasks.length > 0 && (
                <div className="mt-3 space-y-1.5 border-t border-zinc-100 pt-3 pl-7 dark:border-zinc-800">
                  {task.subtasks.map((sub) => (
                    <div
                      key={sub.id}
                      className="flex items-center justify-between gap-2 text-xs text-zinc-600 dark:text-zinc-300"
                    >
                      <button
                        type="button"
                        onClick={() =>
                          startTransition(async () => {
                            await toggleSubtask(sub.id, !sub.completed);
                          })
                        }
                        className="flex items-center gap-2 text-left"
                      >
                        <span
                          className={`flex h-4 w-4 items-center justify-center rounded border ${
                            sub.completed
                              ? "border-emerald-600 bg-emerald-600 text-white"
                              : "border-zinc-300 dark:border-zinc-600"
                          }`}
                        >
                          {sub.completed && <Check className="h-3 w-3" />}
                        </span>
                        <span
                          className={
                            sub.completed ? "line-through opacity-50" : ""
                          }
                        >
                          {sub.title}
                        </span>
                      </button>

                      {!sub.completed && (
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            title="Push subtask to next day"
                            onClick={() =>
                              startTransition(async () => {
                                await promoteSubtask(sub.id, true);
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                          >
                            <ArrowRight className="h-3 w-3" />
                            Next Day
                          </button>
                          <button
                            type="button"
                            title="Split into separate task"
                            onClick={() =>
                              startTransition(async () => {
                                await promoteSubtask(sub.id, false);
                              })
                            }
                            className="inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10px] text-zinc-500 hover:bg-zinc-100 hover:text-zinc-900 dark:hover:bg-zinc-800 dark:hover:text-zinc-100"
                          >
                            <Split className="h-3 w-3" />
                            Split
                          </button>
                        </div>
                      )}
                    </div>
                  ))}
                </div>
              )}

              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  const text = subtaskInputs[task.id] ?? "";
                  if (!text.trim()) return;
                  setSubtaskInputs((prev) => ({ ...prev, [task.id]: "" }));
                  startTransition(async () => {
                    await addSubtask(task.id, text);
                  });
                }}
                className="mt-3 flex gap-2 pl-7"
              >
                <input
                  value={subtaskInputs[task.id] ?? ""}
                  onChange={(e) =>
                    setSubtaskInputs((prev) => ({
                      ...prev,
                      [task.id]: e.target.value,
                    }))
                  }
                  placeholder="Add subtask..."
                  className="flex-1 rounded-lg border border-zinc-200 bg-zinc-50 px-2.5 py-1 text-xs outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-200"
                />
              </form>
            </div>
          );
        })}
      </div>
    </div>
  );
}