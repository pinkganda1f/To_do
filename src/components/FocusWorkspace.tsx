"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  Check,
  Coffee,
  Pause,
  Play,
  RotateCcw,
  Save,
} from "lucide-react";
import {
  saveFocusSession,
  toggleSubtask,
  updateTaskNotes,
} from "@/actions/tasks";

type Subtask = {
  id: string;
  title: string;
  completed: boolean;
};

type FocusSession = {
  id: string;
  mode: string;
  durationSeconds: number;
  note: string;
  createdAt: Date | string;
};

type TaskDetail = {
  id: string;
  title: string;
  notes: string;
  estimatedMinutes: number;
  timeSpentSeconds: number;
  subtasks: Subtask[];
  sessions: FocusSession[];
};

type TimerMode = "timer" | "pomodoro" | "stopwatch" | "break";

function formatClock(totalSeconds: number) {
  const s = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(s / 60);
  const secs = s % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function playGentleChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    const ctx = new AudioCtx();
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = "sine";
    osc.frequency.setValueAtTime(528, ctx.currentTime);
    gain.gain.setValueAtTime(0.15, ctx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.8);
    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start();
    osc.stop(ctx.currentTime + 0.8);
  } catch {
    // Audio playback blocked or unsupported
  }
}

export default function FocusWorkspace({ task }: { task: TaskDetail }) {
  const [mode, setMode] = useState<TimerMode>("timer");
  const [allocatedMins, setAllocatedMins] = useState(
    task.estimatedMinutes || 25
  );
  const [isRunning, setIsRunning] = useState(false);
  const [elapsedSeconds, setElapsedSeconds] = useState(0);
  const [sessionNote, setSessionNote] = useState("");
  const [notes, setNotes] = useState(task.notes);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const startedAtRef = useRef<number | null>(null);
  const baseElapsedRef = useRef<number>(0);
  const notesRef = useRef<HTMLTextAreaElement | null>(null);

  const targetSeconds =
    mode === "break"
      ? 5 * 60
      : mode === "pomodoro"
      ? 25 * 60
      : mode === "timer"
      ? allocatedMins * 60
      : 0;

  const secondsLeft =
    mode === "stopwatch" ? 0 : Math.max(0, targetSeconds - elapsedSeconds);

  useEffect(() => {
    if (!isRunning) return;
    startedAtRef.current = Date.now();
    baseElapsedRef.current = elapsedSeconds;

    const id = window.setInterval(() => {
      if (startedAtRef.current === null) return;
      const diff = Math.floor((Date.now() - startedAtRef.current) / 1000);
      setElapsedSeconds(baseElapsedRef.current + diff);
    }, 250);

    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, mode]);

  useEffect(() => {
    if (!isRunning) return;
    startedAtRef.current = Date.now();
    baseElapsedRef.current = elapsedSeconds;

    const id = window.setInterval(() => {
      if (startedAtRef.current === null) return;
      const diff = Math.floor((Date.now() - startedAtRef.current) / 1000);
      const nextElapsed = baseElapsedRef.current + diff;

      if (mode !== "stopwatch" && targetSeconds > 0 && nextElapsed >= targetSeconds) {
        window.clearInterval(id);
        setIsRunning(false);
        setElapsedSeconds(0);
        baseElapsedRef.current = 0;
        playGentleChime();

        startTransition(async () => {
          await saveFocusSession(task.id, mode, targetSeconds, sessionNote);
          setSessionNote("");
          setStatusMsg(
            `Saved ${Math.round(targetSeconds / 60)}m ${mode} session!`
          );
        });
        return;
      }

      setElapsedSeconds(nextElapsed);
    }, 250);

    return () => window.clearInterval(id);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isRunning, mode, targetSeconds, task.id]);

  useEffect(() => {
    if (notesRef.current) {
      notesRef.current.style.height = "auto";
      notesRef.current.style.height = `${notesRef.current.scrollHeight}px`;
    }
    if (notes === task.notes) return;
    const timer = window.setTimeout(() => {
      startTransition(async () => {
        await updateTaskNotes(task.id, notes);
      });
    }, 400);
    return () => window.clearTimeout(timer);
  }, [notes, task.id, task.notes]);

  function handleSwitchMode(nextMode: TimerMode) {
    setIsRunning(false);
    setElapsedSeconds(0);
    baseElapsedRef.current = 0;
    setMode(nextMode);
    setStatusMsg(null);
  }

  function handleSaveCurrentProgress() {
    if (elapsedSeconds < 5) {
      setStatusMsg("Run the timer for at least 5 seconds to log a session.");
      return;
    }
    const toSave = elapsedSeconds;
    setIsRunning(false);
    setElapsedSeconds(0);
    baseElapsedRef.current = 0;

    startTransition(async () => {
      await saveFocusSession(task.id, mode, toSave, sessionNote);
      setSessionNote("");
      setStatusMsg(`Logged ${formatClock(toSave)} to PostgreSQL.`);
    });
  }

  const radius = 92;
  const circumference = 2 * Math.PI * radius;
  const progress =
    mode === "stopwatch" || targetSeconds === 0
      ? (elapsedSeconds % 60) / 60
      : Math.min(1, elapsedSeconds / targetSeconds);
  const strokeDashoffset = circumference * (1 - progress);

  const displayTime =
    mode === "stopwatch"
      ? formatClock(elapsedSeconds)
      : formatClock(secondsLeft);

  return (
    <div className="mx-auto max-w-3xl px-4 py-8">
      <Link
        href="/"
        className="mb-6 inline-flex items-center gap-2 text-sm font-medium text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-100"
      >
        <ArrowLeft className="h-4 w-4" />
        Back to Tasks
      </Link>

      <div className="rounded-3xl border border-zinc-200 bg-white p-6 shadow-sm dark:border-zinc-800 dark:bg-zinc-900 sm:p-8">
        <div className="flex flex-wrap items-start justify-between gap-4">
          <div>
            <span className="inline-block rounded-full bg-indigo-50 px-3 py-1 text-xs font-medium text-indigo-700 dark:bg-indigo-950/60 dark:text-indigo-300">
              Total logged: {Math.floor(task.timeSpentSeconds / 60)}m{" "}
              {task.timeSpentSeconds % 60}s
            </span>
            <h1 className="mt-2 text-2xl font-bold text-zinc-900 dark:text-zinc-100">
              {task.title}
            </h1>
          </div>

          <div className="flex flex-wrap gap-1.5 rounded-xl bg-zinc-100 p-1 dark:bg-zinc-800">
            {(["timer", "pomodoro", "stopwatch", "break"] as TimerMode[]).map(
              (m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => handleSwitchMode(m)}
                  className={`rounded-lg px-3 py-1.5 text-xs font-medium capitalize transition ${
                    mode === m
                      ? "bg-white text-zinc-900 shadow-sm dark:bg-zinc-900 dark:text-zinc-100"
                      : "text-zinc-500 hover:text-zinc-900 dark:hover:text-zinc-200"
                  }`}
                >
                  {m === "break" ? "Break (5m)" : m}
                </button>
              )
            )}
          </div>
        </div>

        <div className="my-8 flex flex-col items-center">
          <div className="relative flex h-56 w-56 items-center justify-center">
            <svg className="h-full w-full -rotate-90" viewBox="0 0 210 210">
              <circle
                cx="105"
                cy="105"
                r={radius}
                fill="none"
                strokeWidth="10"
                className="stroke-zinc-100 dark:stroke-zinc-800"
              />
              <circle
                cx="105"
                cy="105"
                r={radius}
                fill="none"
                strokeWidth="10"
                strokeLinecap="round"
                strokeDasharray={circumference}
                strokeDashoffset={strokeDashoffset}
                className={`transition-all duration-300 ${
                  mode === "break" ? "stroke-emerald-500" : "stroke-indigo-600"
                }`}
              />
            </svg>
            <div className="absolute text-center">
              <div className="font-mono text-4xl font-bold tracking-tight text-zinc-900 dark:text-zinc-100">
                {displayTime}
              </div>
              <div className="mt-1 text-xs uppercase tracking-wider text-zinc-400">
                {mode}
              </div>
            </div>
          </div>

          {mode === "timer" && !isRunning && (
            <div className="mt-2 flex items-center gap-2 text-xs text-zinc-500">
              <span>Allocate:</span>
              {[15, 25, 45, 60].map((mins) => (
                <button
                  key={mins}
                  type="button"
                  onClick={() => {
                    setAllocatedMins(mins);
                    setElapsedSeconds(0);
                  }}
                  className={`rounded-md px-2 py-1 ${
                    allocatedMins === mins
                      ? "bg-indigo-600 text-white"
                      : "bg-zinc-100 hover:bg-zinc-200 dark:bg-zinc-800"
                  }`}
                >
                  {mins}m
                </button>
              ))}
            </div>
          )}

          <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
            <button
              type="button"
              onClick={() => setIsRunning((r) => !r)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-6 py-2.5 text-sm font-medium text-white hover:bg-indigo-500"
            >
              {isRunning ? (
                <>
                  <Pause className="h-4 w-4" /> Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" /> Start
                </>
              )}
            </button>

            <button
              type="button"
              onClick={() =>
                handleSwitchMode(mode === "break" ? "timer" : "break")
              }
              className="inline-flex items-center gap-1.5 rounded-xl border border-zinc-200 px-4 py-2.5 text-sm font-medium text-zinc-700 hover:bg-zinc-50 dark:border-zinc-700 dark:text-zinc-200 dark:hover:bg-zinc-800"
            >
              <Coffee className="h-4 w-4" />
              {mode === "break" ? "Resume Work" : "Take Break"}
            </button>

            <button
              type="button"
              disabled={isPending}
              onClick={handleSaveCurrentProgress}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-900 dark:bg-emerald-950/50 dark:text-emerald-300"
            >
              <Save className="h-4 w-4" /> Log Session
            </button>

            <button
              type="button"
              onClick={() => {
                setIsRunning(false);
                setElapsedSeconds(0);
                baseElapsedRef.current = 0;
              }}
              aria-label="Reset timer"
              className="rounded-xl p-2.5 text-zinc-400 hover:bg-zinc-100 hover:text-zinc-700 dark:hover:bg-zinc-800"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          {statusMsg && (
            <p className="mt-4 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              {statusMsg}
            </p>
          )}
        </div>

        <div className="grid gap-6 border-t border-zinc-100 pt-6 dark:border-zinc-800 sm:grid-cols-2">
          <div>
            <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Subtasks
            </h2>
            {task.subtasks.length === 0 ? (
              <p className="text-xs text-zinc-400">No subtasks on this task.</p>
            ) : (
              <div className="space-y-2">
                {task.subtasks.map((sub) => (
                  <button
                    key={sub.id}
                    type="button"
                    onClick={() =>
                      startTransition(async () => {
                        await toggleSubtask(sub.id, !sub.completed);
                      })
                    }
                    className="flex w-full items-center gap-2.5 rounded-xl border border-zinc-100 p-2.5 text-left text-xs dark:border-zinc-800"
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
                        sub.completed
                          ? "text-zinc-400 line-through"
                          : "text-zinc-700 dark:text-zinc-200"
                      }
                    >
                      {sub.title}
                    </span>
                  </button>
                ))}
              </div>
            )}
          </div>

          <div>
            <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
              Task Notes (auto-saved)
            </h2>
            <textarea
              ref={notesRef}
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              rows={3}
              placeholder="Write notes, links, or blockers..."
              className="w-full resize-none overflow-hidden rounded-xl border border-zinc-200 bg-zinc-50 p-3 text-xs leading-relaxed outline-none focus:border-indigo-500 dark:border-zinc-800 dark:bg-zinc-950 dark:text-zinc-100"
            />
          </div>
        </div>

        <div className="mt-6 border-t border-zinc-100 pt-6 dark:border-zinc-800">
          <h2 className="mb-3 text-sm font-semibold text-zinc-900 dark:text-zinc-100">
            Session History ({task.sessions.length})
          </h2>
          {task.sessions.length === 0 ? (
            <p className="text-xs text-zinc-400">
              No focus sessions logged yet.
            </p>
          ) : (
            <div className="space-y-2">
              {task.sessions.map((s) => (
                <div
                  key={s.id}
                  className="flex items-center justify-between rounded-xl bg-zinc-50 px-3 py-2 text-xs dark:bg-zinc-950"
                >
                  <span className="font-medium capitalize text-zinc-700 dark:text-zinc-200">
                    {s.mode}
                  </span>
                  <span className="font-mono text-zinc-500">
                    {formatClock(s.durationSeconds)}
                  </span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}