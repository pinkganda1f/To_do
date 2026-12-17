"use client";

import React, { useMemo, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  CheckCircle2,
  ListTodo,
  Timer,
  Flame,
  Target,
  Folder,
  Sparkles,
} from "lucide-react";
import { useGuestStore } from "@/store/useGuestStore";

export interface StatsSubtask {
  id: string;
  title: string;
  completed: boolean;
  order: number;
}

export interface StatsSession {
  id: string;
  taskId?: string;
  mode: string;
  durationSeconds: number;
  createdAt?: Date | string;
  completedAt?: Date | string;
  note?: string | null;
}

export interface StatsTask {
  id: string;
  title?: string;
  notes?: string;
  completed: boolean;
  completedAt?: Date | string | null;
  archived?: boolean;
  priority?: string;
  project: string | null;
  tags?: string[];
  dueDate?: string | null;
  estimatedMinutes?: number;
  timeSpentSeconds: number;
  recurrence?: string;
  order?: number;
  createdAt?: Date | string;
  subtasks?: StatsSubtask[];
  sessions?: StatsSession[];
}

interface StatsDashboardProps {
  tasks: StatsTask[];
  sessions: StatsSession[];
  isGuest: boolean;
}

const emptySubscribe = () => () => {};

function toLocalDateKey(input: Date | string | undefined | null): string {
  if (!input) return "";
  const d = input instanceof Date ? input : new Date(input);
  if (Number.isNaN(d.getTime())) return "";
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, "0");
  const day = String(d.getDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

function formatMinutes(totalSeconds: number): string {
  const mins = Math.round(totalSeconds / 60);
  if (mins < 60) return `${mins}m`;
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return m > 0 ? `${h}h ${m}m` : `${h}h`;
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
  const guestTasks = useGuestStore((s) => s.tasks);

  const tasks: StatsTask[] = useMemo(() => {
    if (isGuest) {
      return isClient ? (guestTasks as unknown as StatsTask[]) : [];
    }
    return serverTasks;
  }, [isGuest, isClient, guestTasks, serverTasks]);

  const sessions: StatsSession[] = useMemo(() => {
    if (!isGuest) return serverSessions;
    if (!isClient) return [];
    const extracted: StatsSession[] = [];
    for (const t of tasks) {
      if (Array.isArray(t.sessions) && t.sessions.length > 0) {
        for (const s of t.sessions) {
          extracted.push(s);
        }
      } else if (t.timeSpentSeconds > 0) {
        extracted.push({
          id: `synthetic-${t.id}`,
          taskId: t.id,
          mode: "focus",
          durationSeconds: t.timeSpentSeconds,
          createdAt: t.createdAt,
        });
      }
    }
    return extracted;
  }, [isGuest, isClient, serverSessions, tasks]);

  const dailyGoalMinutes = 45;

  const {
    completedCount,
    openCount,
    highCount,
    mediumCount,
    lowCount,
    totalFocusSeconds,
    todayFocusSeconds,
    streakDays,
    heatmapWeeks,
    last7Days,
    max7DayMinutes,
    projectBreakdown,
  } = useMemo(() => {
    const activeTasks = tasks.filter((t) => !t.archived);
    const completed = activeTasks.filter((t) => t.completed);
    const open = activeTasks.filter((t) => !t.completed);

    const high = open.filter((t) => t.priority === "high").length;
    const medium = open.filter((t) => t.priority === "medium").length;
    const low = open.filter((t) => t.priority === "low").length;

    const secondsByDay = new Map<string, number>();
    let focusSecTotal = 0;

    for (const s of sessions) {
      if (s.mode === "focus" || !s.mode) {
        focusSecTotal += s.durationSeconds;
        const key = toLocalDateKey(s.completedAt ?? s.createdAt);
        if (key) {
          secondsByDay.set(key, (secondsByDay.get(key) ?? 0) + s.durationSeconds);
        }
      }
    }

    const taskSpentSum = tasks.reduce(
      (acc, t) => acc + (t.timeSpentSeconds || 0),
      0
    );
    if (focusSecTotal === 0 && taskSpentSum > 0) {
      focusSecTotal = taskSpentSum;
    }

    const now = new Date();
    const todayKey = toLocalDateKey(now);
    const todaySec = secondsByDay.get(todayKey) ?? 0;

    // Streak calculation (consecutive days with > 0 focus seconds)
    let streak = 0;
    const cursor = new Date(now);
    cursor.setHours(0, 0, 0, 0);
    if ((secondsByDay.get(toLocalDateKey(cursor)) ?? 0) === 0) {
      cursor.setDate(cursor.getDate() - 1);
    }
    while ((secondsByDay.get(toLocalDateKey(cursor)) ?? 0) > 0) {
      streak += 1;
      cursor.setDate(cursor.getDate() - 1);
    }

    // 56-Day Heatmap (8 weeks x 7 days, Monday -> Sunday)
    const todayStart = new Date(now);
    todayStart.setHours(0, 0, 0, 0);
    const dayOfWeekMon0 = (todayStart.getDay() + 6) % 7;
    const currentWeekMonday = new Date(todayStart);
    currentWeekMonday.setDate(todayStart.getDate() - dayOfWeekMon0);

    const startMonday = new Date(currentWeekMonday);
    startMonday.setDate(currentWeekMonday.getDate() - 7 * 7);

    const weeks: {
      monthLabel: string;
      days: { key: string; label: string; minutes: number; isFuture: boolean }[];
    }[] = [];

    let lastMonth = "";
    for (let w = 0; w < 8; w++) {
      const weekMonday = new Date(startMonday);
      weekMonday.setDate(startMonday.getDate() + w * 7);
      const monthShort = weekMonday.toLocaleDateString("en-US", {
        month: "short",
      });
      const monthLabel = monthShort !== lastMonth ? monthShort : "";
      lastMonth = monthShort;

      const days: {
        key: string;
        label: string;
        minutes: number;
        isFuture: boolean;
      }[] = [];
      for (let d = 0; d < 7; d++) {
        const cellDate = new Date(weekMonday);
        cellDate.setDate(weekMonday.getDate() + d);
        const key = toLocalDateKey(cellDate);
        const sec = secondsByDay.get(key) ?? 0;
        days.push({
          key,
          label: cellDate.toLocaleDateString("en-US", {
            month: "short",
            day: "numeric",
          }),
          minutes: Math.round(sec / 60),
          isFuture: cellDate.getTime() > todayStart.getTime(),
        });
      }
      weeks.push({ monthLabel, days });
    }

    // Last 7 days bar chart
    const sevenDays: { key: string; dayLabel: string; minutes: number }[] = [];
    let maxMin = 0;
    for (let i = 6; i >= 0; i--) {
      const d = new Date(todayStart);
      d.setDate(todayStart.getDate() - i);
      const key = toLocalDateKey(d);
      const mins = Math.round((secondsByDay.get(key) ?? 0) / 60);
      if (mins > maxMin) maxMin = mins;
      sevenDays.push({
        key,
        dayLabel: d.toLocaleDateString("en-US", { weekday: "short" }),
        minutes: mins,
      });
    }

    // Project breakdown
    const projMap = new Map<
      string,
      { name: string; total: number; done: number; seconds: number }
    >();
    for (const t of activeTasks) {
      const name = t.project?.trim() || "General";
      const existing = projMap.get(name) ?? {
        name,
        total: 0,
        done: 0,
        seconds: 0,
      };
      existing.total += 1;
      if (t.completed) existing.done += 1;
      existing.seconds += t.timeSpentSeconds || 0;
      projMap.set(name, existing);
    }
    const projects = Array.from(projMap.values()).sort(
      (a, b) => b.seconds - a.seconds || b.total - a.total
    );

    return {
      completedCount: completed.length,
      openCount: open.length,
      highCount: high,
      mediumCount: medium,
      lowCount: low,
      totalFocusSeconds: focusSecTotal,
      todayFocusSeconds: todaySec,
      streakDays: streak,
      heatmapWeeks: weeks,
      last7Days: sevenDays,
      max7DayMinutes: Math.max(maxMin, 25),
      projectBreakdown: projects,
    };
  }, [tasks, sessions]);

  const totalTasks = completedCount + openCount;
  const completionRate =
    totalTasks > 0 ? Math.round((completedCount / totalTasks) * 100) : 0;
  const todayGoalPct = Math.min(
    100,
    Math.round((todayFocusSeconds / 60 / dailyGoalMinutes) * 100)
  );

  function getHeatmapCellClass(minutes: number, isFuture: boolean): string {
    if (isFuture) return "bg-white/2 border-transparent opacity-40";
    if (minutes === 0) return "bg-white/4 border-white/4";
    if (minutes < 15) return "bg-orange-950/90 border-orange-800/40";
    if (minutes < 30) return "bg-orange-800/80 border-orange-600/40";
    if (minutes < 60) return "bg-orange-600 border-orange-400/50";
    return "bg-orange-500 border-orange-300/60 shadow-[0_0_10px_rgba(249,115,22,0.4)]";
  }

  return (
    <div className="min-h-screen bg-[#0d0f17] text-zinc-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#161925] px-3.5 py-2 text-sm font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Tasks
            </Link>
            <div className="flex items-center gap-2.5">
              <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-orange-500/30 bg-orange-500/10 text-orange-500">
                <Target className="h-5 w-5" />
              </div>
              <h1 className="text-xl sm:text-2xl font-bold tracking-tight text-white">
                Productivity Stats
              </h1>
            </div>
          </div>

          {isGuest ? (
            <Link
              href="/login"
              className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2 text-sm font-semibold text-white shadow-lg shadow-orange-500/20 transition hover:bg-orange-600"
            >
              Sign in to sync stats
            </Link>
          ) : (
            <div className="inline-flex items-center gap-2 rounded-xl border border-emerald-500/25 bg-emerald-500/10 px-3.5 py-1.5 text-xs font-medium text-emerald-400">
              <span className="h-2 w-2 rounded-full bg-emerald-400" />
              Cloud Synced
            </div>
          )}
        </header>

        {/* 4 KPI Cards */}
        <section className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
          {/* Completed */}
          <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Completed
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-emerald-500/25 bg-emerald-500/10 text-emerald-400">
                <CheckCircle2 className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3 flex items-end justify-between">
              <div>
                <p className="text-3xl font-bold text-white tabular-nums">
                  {completedCount}
                </p>
                <p className="mt-1 text-xs text-zinc-400">
                  {completionRate}% completion rate
                </p>
              </div>
              <div className="h-1 w-14 rounded-full bg-white/10 overflow-hidden">
                <div
                  className="h-full bg-emerald-400 rounded-full transition-all"
                  style={{ width: `${completionRate}%` }}
                />
              </div>
            </div>
          </div>

          {/* Open Tasks */}
          <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Open Tasks
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/25 bg-orange-500/10 text-orange-400">
                <ListTodo className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3">
              <p className="text-3xl font-bold text-white tabular-nums">
                {openCount}
              </p>
              <div className="mt-1.5 flex items-center gap-3 text-xs text-zinc-400">
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-rose-500" />
                  {highCount} high
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-amber-400" />
                  {mediumCount} med
                </span>
                <span className="inline-flex items-center gap-1">
                  <span className="h-2 w-2 rounded-full bg-orange-400" />
                  {lowCount} low
                </span>
              </div>
            </div>
          </div>

          {/* Focus Time */}
          <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Focus Time
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/25 bg-orange-500/10 text-orange-400">
                <Timer className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3">
              <p className="text-3xl font-bold text-white tabular-nums">
                {formatMinutes(totalFocusSeconds)}
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {todayGoalPct}% of {dailyGoalMinutes}m daily goal
              </p>
            </div>
          </div>

          {/* Focus Streak */}
          <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 flex flex-col justify-between">
            <div className="flex items-center justify-between">
              <span className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Focus Streak
              </span>
              <span className="flex h-8 w-8 items-center justify-center rounded-lg border border-orange-500/25 bg-orange-500/10 text-orange-400">
                <Flame className="h-4 w-4" />
              </span>
            </div>
            <div className="mt-3">
              <p className="text-3xl font-bold text-white tabular-nums">
                {streakDays}d
              </p>
              <p className="mt-1 text-xs text-zinc-400">
                {sessions.length} total{" "}
                {sessions.length === 1 ? "session" : "sessions"}
              </p>
            </div>
          </div>
        </section>

        {/* 56-Day Focus Heatmap */}
        <section className="rounded-2xl border border-white/10 bg-[#161925] p-5 sm:p-6">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              56-Day Focus Heatmap
            </h2>
            <span className="text-xs text-zinc-500">Last 8 weeks</span>
          </div>

          <div className="overflow-x-auto pb-1">
            <div className="min-w-140">
              {/* Month labels */}
              <div className="grid grid-cols-[24px_repeat(8,minmax(0,1fr))] gap-2 mb-2 text-[11px] text-zinc-500">
                <div />
                {heatmapWeeks.map((week, idx) => (
                  <div key={idx} className="truncate">
                    {week.monthLabel}
                  </div>
                ))}
              </div>

              {/* Grid: 7 weekday rows x 8 week columns */}
              <div className="grid grid-cols-[24px_repeat(8,minmax(0,1fr))] gap-2">
                <div className="grid grid-rows-7 gap-2 text-[11px] text-zinc-500 items-center">
                  <span>M</span>
                  <span>T</span>
                  <span>W</span>
                  <span>T</span>
                  <span>F</span>
                  <span>S</span>
                  <span>S</span>
                </div>

                {heatmapWeeks.map((week, wIdx) => (
                  <div key={wIdx} className="grid grid-rows-7 gap-2">
                    {week.days.map((day) => (
                      <div
                        key={day.key}
                        title={`${day.label}: ${day.minutes}m focused`}
                        className={`h-5 rounded-md border transition ${getHeatmapCellClass(
                          day.minutes,
                          day.isFuture
                        )}`}
                      />
                    ))}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Intensity Legend */}
          <div className="mt-4 flex items-center justify-end gap-2 text-xs text-zinc-500">
            <span>Less</span>
            <span className="h-3.5 w-3.5 rounded bg-white/4 border border-white/6" />
            <span className="h-3.5 w-3.5 rounded bg-orange-950/90 border border-orange-800/40" />
            <span className="h-3.5 w-3.5 rounded bg-orange-800/80 border border-orange-600/40" />
            <span className="h-3.5 w-3.5 rounded bg-orange-600 border border-orange-400/50" />
            <span className="h-3.5 w-3.5 rounded bg-orange-500 border border-orange-300/60" />
            <span>More</span>
          </div>
        </section>

        {/* Bottom 2-Column Charts */}
        <section className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          {/* Last 7 Days Focus */}
          <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 sm:p-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-5">
              Last 7 Days Focus (Minutes)
            </h2>

            <div className="relative h-52 flex items-end gap-3 pt-6 pb-1 border-b border-white/10">
              {last7Days.map((d) => {
                const heightPct =
                  d.minutes > 0
                    ? Math.max(8, Math.round((d.minutes / max7DayMinutes) * 100))
                    : 4;
                return (
                  <div
                    key={d.key}
                    className="group flex-1 flex flex-col items-center justify-end h-full"
                  >
                    <span className="mb-1.5 text-[11px] font-medium text-zinc-400 opacity-80 group-hover:text-orange-400 transition tabular-nums">
                      {d.minutes > 0 ? `${d.minutes}m` : ""}
                    </span>
                    <div
                      title={`${d.dayLabel}: ${d.minutes}m`}
                      className={`w-full max-w-11 rounded-t-lg transition-all ${
                        d.minutes > 0
                          ? "bg-linear-to-t from-orange-600 to-orange-400 shadow-[0_0_16px_rgba(249,115,22,0.25)]"
                          : "bg-white/6"
                      }`}
                      style={{ height: `${heightPct}%` }}
                    />
                  </div>
                );
              })}
            </div>

            <div className="mt-2.5 flex items-center gap-3">
              {last7Days.map((d) => (
                <div
                  key={d.key}
                  className="flex-1 text-center text-xs text-zinc-400"
                >
                  {d.dayLabel}
                </div>
              ))}
            </div>
          </div>

          {/* Tasks & Time by Project */}
          <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 sm:p-6">
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400 mb-5">
              Tasks &amp; Time by Project
            </h2>

            {projectBreakdown.length === 0 ? (
              <div className="flex h-48 flex-col items-center justify-center rounded-xl border border-dashed border-white/10 bg-[#0d0f17]/40 text-center p-6">
                <Sparkles className="h-6 w-6 text-orange-400 mb-2" />
                <p className="text-sm text-zinc-300">No tasks yet</p>
                <p className="text-xs text-zinc-500 mt-1">
                  Add tasks with @project to track progress here.
                </p>
              </div>
            ) : (
              <div className="space-y-3 max-h-60 overflow-y-auto pr-1">
                {projectBreakdown.map((proj) => {
                  const pct =
                    proj.total > 0
                      ? Math.round((proj.done / proj.total) * 100)
                      : 0;
                  return (
                    <div
                      key={proj.name}
                      className="rounded-xl border border-white/5 bg-[#0d0f17]/70 p-3.5"
                    >
                      <div className="flex items-center justify-between gap-2 mb-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <Folder className="h-4 w-4 shrink-0 text-orange-400" />
                          <span className="truncate text-sm font-medium text-zinc-100">
                            {proj.name}
                          </span>
                        </div>
                        <div className="flex items-center gap-2 shrink-0 text-xs">
                          <span className="text-zinc-400 tabular-nums">
                            {proj.done}/{proj.total} done ·{" "}
                            {formatMinutes(proj.seconds)}
                          </span>
                          <span className="font-semibold text-orange-400 tabular-nums">
                            {pct}%
                          </span>
                        </div>
                      </div>
                      <div className="h-1.5 w-full rounded-full bg-white/10 overflow-hidden">
                        <div
                          className="h-full rounded-full bg-linear-to-r from-orange-600 to-orange-400 transition-all"
                          style={{ width: `${Math.max(pct, 3)}%` }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </section>
      </div>
    </div>
  );
}