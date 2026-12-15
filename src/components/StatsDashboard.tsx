"use client";

import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  Clock,
  Flame,
  Timer,
} from "lucide-react";
import { addDaysISO, toLocalISODate } from "@/lib/parse";

type StatsTask = {
  id: string;
  completed: boolean;
  completedAt: Date | string | null;
  timeSpentSeconds: number;
  project: string | null;
};

type StatsSession = {
  id: string;
  mode: string;
  durationSeconds: number;
  createdAt: Date | string;
};

export default function StatsDashboard({
  tasks,
  sessions,
}: {
  tasks: StatsTask[];
  sessions: StatsSession[];
}) {
  const today = toLocalISODate();

  const totalTasks = tasks.length;
  const completedTasks = tasks.filter((t) => t.completed).length;
  const completionRate =
    totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;

  const totalFocusSeconds = sessions.reduce(
    (sum, s) => sum + s.durationSeconds,
    0
  );
  const totalFocusMins = Math.round(totalFocusSeconds / 60);

  // Build active days set for streak calculation
  const activeDays = new Set<string>();
  tasks.forEach((t) => {
    if (t.completed && t.completedAt) {
      activeDays.add(toLocalISODate(new Date(t.completedAt)));
    }
  });
  sessions.forEach((s) => {
    activeDays.add(toLocalISODate(new Date(s.createdAt)));
  });

  let streak = 0;
  let cursor = today;
  while (activeDays.has(cursor)) {
    streak += 1;
    cursor = addDaysISO(cursor, -1);
  }

  // Last 7 days focus minutes
  const last7Days = Array.from({ length: 7 }, (_, i) => {
    const iso = addDaysISO(today, i - 6);
    const secs = sessions
      .filter((s) => toLocalISODate(new Date(s.createdAt)) === iso)
      .reduce((sum, s) => sum + s.durationSeconds, 0);
    return {
      iso,
      label: iso.slice(5), // MM-DD
      minutes: Math.round(secs / 60),
    };
  });

  const maxDayMins = Math.max(1, ...last7Days.map((d) => d.minutes));

  // Breakdown by @project
  const projectMap = new Map<string, { count: number; minutes: number }>();
  tasks.forEach((t) => {
    const key = t.project || "General";
    const cur = projectMap.get(key) ?? { count: 0, minutes: 0 };
    cur.count += 1;
    cur.minutes += Math.round(t.timeSpentSeconds / 60);
    projectMap.set(key, cur);
  });
  const projects = Array.from(projectMap.entries()).sort(
    (a, b) => b[1].minutes - a[1].minutes
  );

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Tasks
      </Link>

      <header className="mb-6">
        <h1 className="text-2xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
          Focus & Productivity Stats
        </h1>
        <p className="text-sm text-zinc-500">
          Live metrics aggregated from Neon PostgreSQL
        </p>
      </header>

      {/* KPI Cards */}
      <div className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4">
        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Clock className="h-4 w-4 text-indigo-500" />
            Focus Time
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-100">
            {totalFocusMins}m
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <CheckCircle2 className="h-4 w-4 text-emerald-500" />
            Completed
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-100">
            {completedTasks}/{totalTasks}
          </div>
          <div className="text-[11px] text-zinc-400">{completionRate}% rate</div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Timer className="h-4 w-4 text-sky-500" />
            Sessions
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-100">
            {sessions.length}
          </div>
        </div>

        <div className="rounded-2xl border border-zinc-200 bg-white p-4 dark:border-zinc-800 dark:bg-zinc-900">
          <div className="flex items-center gap-2 text-xs text-zinc-500">
            <Flame className="h-4 w-4 text-amber-500" />
            Streak
          </div>
          <div className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-100">
            {streak}d
          </div>
        </div>
      </div>

      {/* 7-Day Focus Bar Chart */}
      <div className="mb-6 rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-4 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          Last 7 Days Focus (minutes)
        </h2>
        <div className="flex h-40 items-end gap-3">
          {last7Days.map((day) => {
            const heightPct = Math.max(
              day.minutes > 0 ? 8 : 2,
              Math.round((day.minutes / maxDayMins) * 100)
            );
            return (
              <div
                key={day.iso}
                className="flex flex-1 flex-col items-center gap-1.5"
              >
                <span className="text-[10px] font-medium text-zinc-500">
                  {day.minutes > 0 ? `${day.minutes}m` : ""}
                </span>
                <div className="flex h-28 w-full items-end rounded-lg bg-zinc-100 p-1 dark:bg-zinc-800/60">
                  <div
                    style={{ height: `${heightPct}%` }}
                    className={`w-full rounded-md transition-all ${
                      day.minutes > 0
                        ? "bg-indigo-600"
                        : "bg-zinc-200 dark:bg-zinc-700"
                    }`}
                  />
                </div>
                <span className="text-[10px] text-zinc-400">{day.label}</span>
              </div>
            );
          })}
        </div>
      </div>

      {/* Project Breakdown */}
      <div className="rounded-2xl border border-zinc-200 bg-white p-6 dark:border-zinc-800 dark:bg-zinc-900">
        <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
          By Project
        </h2>
        {projects.length === 0 ? (
          <p className="text-xs text-zinc-400">No tasks yet.</p>
        ) : (
          <div className="space-y-2">
            {projects.map(([name, info]) => (
              <div
                key={name}
                className="flex items-center justify-between rounded-xl bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-950"
              >
                <span className="font-medium text-zinc-700 dark:text-zinc-200">
                  {name === "General" ? "General (no @project)" : `@${name}`}
                </span>
                <span className="text-zinc-500">
                  {info.count} tasks · {info.minutes}m focused
                </span>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}