"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowLeft, CheckCircle2, Clock, Flame, ListTodo } from "lucide-react";
import { useGuestStore } from "@/store/useGuestStore";

export interface StatsTaskItem {
  id: string;
  project: string | null;
  completed: boolean;
  timeSpentSeconds: number;
  completedAt: Date | string | null;
}

export interface StatsSessionItem {
  id: string;
  createdAt: Date | string;
  mode: string;
  durationSeconds: number;
}

interface StatsDashboardProps {
  tasks: StatsTaskItem[];
  sessions: StatsSessionItem[];
  isGuest: boolean;
}

const emptySubscribe = () => () => {};

function toLocalDateKey(dateInput: Date | string): string {
  const d = new Date(dateInput);
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

export default function StatsDashboard({
  tasks: serverTasks,
  sessions: serverSessions,
  isGuest,
}: StatsDashboardProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const todayKey = useSyncExternalStore(
    emptySubscribe,
    () => toLocalDateKey(new Date()),
    () => ""
  );

  const guestTasks = useGuestStore((s) => s.tasks);

  if (isGuest && !isClient) {
    return (
      <div className="mx-auto max-w-5xl px-4 py-10">
        <div className="h-64 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }

  const activeTasks: StatsTaskItem[] = isGuest ? guestTasks : serverTasks;
  const activeSessions: StatsSessionItem[] = isGuest
    ? guestTasks.flatMap((t) => t.sessions)
    : serverSessions;

  const completedCount = activeTasks.filter((t) => t.completed).length;
  const openCount = activeTasks.length - completedCount;

  const focusSessions = activeSessions.filter((s) => s.mode === "focus");
  const totalFocusMinutes = Math.round(
    focusSessions.reduce((sum, s) => sum + s.durationSeconds, 0) / 60
  );

  // Map daily focus minutes
  const dailyMinutesMap = new Map<string, number>();
  for (const s of focusSessions) {
    const key = toLocalDateKey(s.createdAt);
    dailyMinutesMap.set(
      key,
      (dailyMinutesMap.get(key) ?? 0) + s.durationSeconds / 60
    );
  }

  // Compute current focus streak (consecutive days ending today or yesterday)
  let streak = 0;
  if (todayKey) {
    const [y, m, d] = todayKey.split("-").map(Number);
    const cursor = new Date(y, m - 1, d);
    const todayMins = dailyMinutesMap.get(todayKey) ?? 0;
    if (todayMins === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while (true) {
      const k = toLocalDateKey(cursor);
      if ((dailyMinutesMap.get(k) ?? 0) > 0) {
        streak += 1;
        cursor.setDate(cursor.getDate() - 1);
      } else {
        break;
      }
    }
  }

  // Last 7 days bar chart
  const last7Days: { key: string; label: string; minutes: number }[] = [];
  const heatmapDays: { key: string; minutes: number }[] = [];

  if (todayKey) {
    const [y, m, d] = todayKey.split("-").map(Number);
    const base = new Date(y, m - 1, d);

    for (let i = 6; i >= 0; i--) {
      const dt = new Date(base);
      dt.setDate(base.getDate() - i);
      const key = toLocalDateKey(dt);
      const label = dt.toLocaleDateString(undefined, { weekday: "short" });
      const minutes = Math.round(dailyMinutesMap.get(key) ?? 0);
      last7Days.push({ key, label, minutes });
    }

    for (let i = 55; i >= 0; i--) {
      const dt = new Date(base);
      dt.setDate(base.getDate() - i);
      const key = toLocalDateKey(dt);
      const minutes = Math.round(dailyMinutesMap.get(key) ?? 0);
      heatmapDays.push({ key, minutes });
    }
  }

  const maxDayMinutes = Math.max(30, ...last7Days.map((d) => d.minutes));

  const projectMap = new Map<
    string,
    { total: number; done: number; focusMins: number }
  >();
  for (const t of activeTasks) {
    const proj = t.project || "General";
    const entry = projectMap.get(proj) ?? { total: 0, done: 0, focusMins: 0 };
    entry.total += 1;
    if (t.completed) entry.done += 1;
    entry.focusMins += Math.round((t.timeSpentSeconds || 0) / 60);
    projectMap.set(proj, entry);
  }
  const projectStats = Array.from(projectMap.entries());

  return (
    <div className="mx-auto max-w-5xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-3 py-1.5 text-sm font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
          >
            <ArrowLeft className="h-4 w-4" />
            Tasks
          </Link>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
            Productivity Stats
          </h1>
        </div>

        {isGuest && (
          <Link
            href="/login"
            className="rounded-xl bg-indigo-600 px-3.5 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700"
          >
            Sign in to sync stats
          </Link>
        )}
      </div>

      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase">Completed</span>
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">
            {completedCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase">Open Tasks</span>
            <ListTodo className="h-4 w-4 text-indigo-500" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">
            {openCount}
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase">Focus Time</span>
            <Clock className="h-4 w-4 text-amber-500" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">
            {totalFocusMinutes}m
          </p>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-5 dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-center justify-between text-slate-500">
            <span className="text-xs font-semibold uppercase">
              Focus Streak
            </span>
            <Flame className="h-4 w-4 text-rose-500" />
          </div>
          <p className="mt-2 text-3xl font-bold text-slate-900 dark:text-slate-100">
            {streak}d
          </p>
          <p className="mt-1 text-xs text-slate-400">
            {focusSessions.length} total sessions
          </p>
        </div>
      </div>

      {/* 56-Day Focus Heatmap */}
      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            56-Day Focus Heatmap
          </h2>
          <span className="text-xs text-slate-400">Last 8 weeks</span>
        </div>

        <div className="mt-4 grid grid-cols-14 gap-1.5 sm:grid-cols-28">
          {heatmapDays.map((day) => {
            const levelClass =
              day.minutes === 0
                ? "bg-slate-100 dark:bg-slate-800"
                : day.minutes < 25
                  ? "bg-indigo-200 dark:bg-indigo-900"
                  : day.minutes < 60
                    ? "bg-indigo-400 dark:bg-indigo-700"
                    : "bg-indigo-600 dark:bg-indigo-500";
            return (
              <div
                key={day.key}
                title={`${day.key}: ${day.minutes}m focus`}
                className={`aspect-square rounded-sm ${levelClass}`}
              />
            );
          })}
        </div>
      </div>

      <div className="mt-6 grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Last 7 Days Focus (Minutes)
          </h2>
          <div className="mt-6 flex h-44 items-end gap-3">
            {last7Days.map((day) => {
              const heightPct = Math.round((day.minutes / maxDayMinutes) * 100);
              return (
                <div
                  key={day.key}
                  className="flex flex-1 flex-col items-center gap-2"
                >
                  <span className="text-xs font-medium text-slate-500">
                    {day.minutes > 0 ? `${day.minutes}m` : ""}
                  </span>
                  <div className="flex h-28 w-full items-end rounded-lg bg-slate-100 p-1 dark:bg-slate-800">
                    <div
                      className="w-full rounded-md bg-indigo-600 transition-all"
                      style={{
                        height: `${Math.max(day.minutes > 0 ? 8 : 0, heightPct)}%`,
                      }}
                    />
                  </div>
                  <span className="text-xs text-slate-500">{day.label}</span>
                </div>
              );
            })}
          </div>
        </div>

        <div className="rounded-2xl border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
          <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
            Tasks & Time by Project
          </h2>
          {projectStats.length === 0 ? (
            <p className="mt-4 text-sm text-slate-400">No tasks yet.</p>
          ) : (
            <ul className="mt-4 space-y-3">
              {projectStats.map(([project, counts]) => {
                const pct =
                  counts.total > 0
                    ? Math.round((counts.done / counts.total) * 100)
                    : 0;
                return (
                  <li key={project}>
                    <div className="flex items-center justify-between text-sm">
                      <span className="font-medium text-slate-800 dark:text-slate-200">
                        {project}
                      </span>
                      <span className="text-xs text-slate-500">
                        {counts.done}/{counts.total} done ({pct}%) •{" "}
                        {counts.focusMins}m
                      </span>
                    </div>
                    <div className="mt-1.5 h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                      <div
                        className="h-full rounded-full bg-emerald-500"
                        style={{ width: `${pct}%` }}
                      />
                    </div>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}