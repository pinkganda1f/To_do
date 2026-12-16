"use client";

import { useEffect, useRef, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import {
  ArrowLeft,
  ArrowRight,
  Bell,
  BellOff,
  CheckCircle2,
  Circle,
  Clock,
  Coffee,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Sparkles,
  X,
} from "lucide-react";
import {
  addSubtask,
  deleteSubtask,
  promoteSubtask,
  saveFocusSession,
  toggleSubtask,
  toggleTask,
  updateTaskNotes,
} from "@/actions/tasks";
import { useGuestStore } from "@/store/useGuestStore";

export interface FocusSubtaskItem {
  id: string;
  title: string;
  completed: boolean;
  order: number;
  taskId?: string;
}

export interface FocusSessionItem {
  id: string;
  createdAt: Date | string;
  mode: string;
  durationSeconds: number;
  note: string;
  taskId?: string;
}

export interface FocusTaskItem {
  id: string;
  title: string;
  notes: string;
  completed: boolean;
  priority: string;
  dueDate: string | null;
  project: string | null;
  tags: string[];
  recurrence: string;
  estimatedMinutes: number;
  timeSpentSeconds: number;
  createdAt: Date | string;
  subtasks: FocusSubtaskItem[];
  sessions: FocusSessionItem[];
}

interface FocusWorkspaceProps {
  task: FocusTaskItem | null;
  taskId: string;
  isGuest: boolean;
}

const emptySubscribe = () => () => {};

function formatClock(totalSeconds: number): string {
  const safe = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(safe / 60);
  const secs = safe % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

function getLocalDateString(): string {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function playCompletionChime() {
  try {
    const AudioCtx =
      window.AudioContext ||
      (window as unknown as { webkitAudioContext: typeof AudioContext })
        .webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const notes = [523.25, 659.25, 783.99];
    notes.forEach((freq, idx) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq;
      const start = ctx.currentTime + idx * 0.14;
      gain.gain.setValueAtTime(0.001, start);
      gain.gain.exponentialRampToValueAtTime(0.16, start + 0.03);
      gain.gain.exponentialRampToValueAtTime(0.001, start + 0.35);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(start);
      osc.stop(start + 0.36);
    });
  } catch {
    // Ignore audio errors in restricted browsers
  }
}

function sendBrowserNotification(title: string, body: string) {
  try {
    if (
      typeof window !== "undefined" &&
      "Notification" in window &&
      Notification.permission === "granted"
    ) {
      new Notification(title, { body });
    }
  } catch {
    // Ignore notification errors
  }
}

export default function FocusWorkspace({
  task: serverTask,
  taskId,
  isGuest,
}: FocusWorkspaceProps) {
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );

  const guestTasks = useGuestStore((s) => s.tasks);
  const guestToggleTask = useGuestStore((s) => s.toggleTask);
  const guestAddSubtask = useGuestStore((s) => s.addSubtask);
  const guestToggleSubtask = useGuestStore((s) => s.toggleSubtask);
  const guestDeleteSubtask = useGuestStore((s) => s.deleteSubtask);
  const guestPromoteSubtask = useGuestStore((s) => s.promoteSubtask);
  const guestUpdateTaskNotes = useGuestStore((s) => s.updateTaskNotes);
  const guestSaveFocusSession = useGuestStore((s) => s.saveFocusSession);

  const activeTask: FocusTaskItem | null = isGuest
    ? (guestTasks.find((t) => t.id === taskId) ?? null)
    : serverTask;

  const [mode, setMode] = useState<"focus" | "break">("focus");
  const [pomodoroCycle, setPomodoroCycle] = useState(false);
  const [pomodoroRound, setPomodoroRound] = useState(1);
  const [durationMinutes, setDurationMinutes] = useState(25);
  const [customMinutesInput, setCustomMinutesInput] = useState("25");
  const [secondsLeft, setSecondsLeft] = useState(25 * 60);
  const [liveElapsed, setLiveElapsed] = useState(0);
  const [isRunning, setIsRunning] = useState(false);
  const [notificationsOn, setNotificationsOn] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [sessionNote, setSessionNote] = useState("");
  const [parkThought, setParkThought] = useState("");
  const [notesDraft, setNotesDraft] = useState<string | null>(null);
  const [notesStatus, setNotesStatus] = useState<"idle" | "saving" | "saved">(
    "idle"
  );
  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [statusMessage, setStatusMessage] = useState<string | null>(null);

  const endTimestampRef = useRef<number | null>(null);
  const lastFocusMinutesRef = useRef<number>(25);
  const notesDebounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const displayNotes = notesDraft ?? activeTask?.notes ?? "";

  useEffect(() => {
    if (!isRunning) {
      endTimestampRef.current = null;
      return;
    }

    const totalSec = durationMinutes * 60;
    if (!endTimestampRef.current) {
      endTimestampRef.current = Date.now() + secondsLeft * 1000;
    }

    const interval = setInterval(() => {
      if (!endTimestampRef.current) return;
      const remaining = Math.max(
        0,
        Math.ceil((endTimestampRef.current - Date.now()) / 1000)
      );
      const elapsed = Math.max(0, totalSec - remaining);

      if (remaining <= 0) {
        clearInterval(interval);
        endTimestampRef.current = null;
        setIsRunning(false);
        setLiveElapsed(0);
        playCompletionChime();

        if (activeTask) {
          if (isGuest) {
            guestSaveFocusSession(
              activeTask.id,
              mode,
              totalSec,
              sessionNote.trim()
            );
          } else {
            void saveFocusSession(
              activeTask.id,
              mode,
              totalSec,
              sessionNote.trim()
            );
          }
        }

        if (pomodoroCycle) {
          if (mode === "focus") {
            const isLongBreak = pomodoroRound % 4 === 0;
            const breakMins = isLongBreak ? 15 : 5;
            setMode("break");
            setDurationMinutes(breakMins);
            setCustomMinutesInput(String(breakMins));
            setSecondsLeft(breakMins * 60);
            const msg = isLongBreak
              ? `Round ${pomodoroRound} done! Starting 15m long break.`
              : `Round ${pomodoroRound} done! Ready for a 5m short break.`;
            setStatusMessage(msg);
            if (notificationsOn) {
              sendBrowserNotification("FocusTodo — Focus Complete", msg);
            }
          } else {
            const nextRound = (pomodoroRound % 4) + 1;
            setPomodoroRound(nextRound);
            setMode("focus");
            setDurationMinutes(25);
            setCustomMinutesInput("25");
            setSecondsLeft(25 * 60);
            const msg = `Break finished! Ready for Pomodoro Round ${nextRound}/4.`;
            setStatusMessage(msg);
            if (notificationsOn) {
              sendBrowserNotification("FocusTodo — Break Over", msg);
            }
          }
        } else {
          setSecondsLeft(totalSec);
          const msg =
            mode === "focus"
              ? `Completed ${durationMinutes}m focus session!`
              : `Break finished (${durationMinutes}m). Ready to focus!`;
          setStatusMessage(msg);
          if (notificationsOn) {
            sendBrowserNotification("FocusTodo — Timer Done", msg);
          }
        }
      } else {
        setSecondsLeft(remaining);
        setLiveElapsed(mode === "focus" ? elapsed : 0);
      }
    }, 500);

    return () => clearInterval(interval);
  }, [
    isRunning,
    durationMinutes,
    secondsLeft,
    mode,
    pomodoroCycle,
    pomodoroRound,
    notificationsOn,
    sessionNote,
    activeTask,
    isGuest,
    guestSaveFocusSession,
  ]);

  useEffect(() => {
    const onFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener("fullscreenchange", onFsChange);
    return () => {
      document.removeEventListener("fullscreenchange", onFsChange);
      if (notesDebounceRef.current) clearTimeout(notesDebounceRef.current);
    };
  }, []);

  if (isGuest && !isClient) {
    return (
      <div className="mx-auto max-w-4xl px-4 py-10">
        <div className="h-48 animate-pulse rounded-2xl bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }

  if (!activeTask) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">
          Task not found
        </h1>
        <p className="mt-2 text-sm text-slate-500 dark:text-slate-400">
          This task may have been deleted or belongs to another browser session.
        </p>
        <Link
          href="/"
          className="mt-6 inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-medium text-white hover:bg-indigo-700"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to tasks
        </Link>
      </div>
    );
  }

  const totalSeconds = durationMinutes * 60;
  const ringProgress =
    totalSeconds > 0
      ? Math.min(1, Math.max(0, 1 - secondsLeft / totalSeconds))
      : 0;
  const ringRadius = 78;
  const ringCircumference = 2 * Math.PI * ringRadius;
  const ringOffset = ringCircumference * (1 - ringProgress);

  const estimatedMinutes = Math.max(1, activeTask.estimatedMinutes || 25);
  const investedSeconds = activeTask.timeSpentSeconds + liveElapsed;
  const investedPct = Math.min(
    100,
    Math.round((investedSeconds / (estimatedMinutes * 60)) * 100)
  );

  const openSubtasksCount = activeTask.subtasks.filter(
    (s) => !s.completed
  ).length;

  const applyDuration = (mins: number, nextMode: "focus" | "break") => {
    const safeMins = Math.min(240, Math.max(1, Math.round(mins)));
    setIsRunning(false);
    endTimestampRef.current = null;
    setLiveElapsed(0);
    setMode(nextMode);
    if (nextMode === "focus") {
      lastFocusMinutesRef.current = safeMins;
    }
    setDurationMinutes(safeMins);
    setCustomMinutesInput(String(safeMins));
    setSecondsLeft(safeMins * 60);
    setStatusMessage(null);
  };

  const handleTogglePomodoroCycle = () => {
    const next = !pomodoroCycle;
    setPomodoroCycle(next);
    if (next) {
      setPomodoroRound(1);
      applyDuration(25, "focus");
      setStatusMessage("Pomodoro Cycle enabled: 25m focus / 5m break (15m after round 4).");
    }
  };

  const handleToggleNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      setStatusMessage("Browser notifications are not supported here.");
      return;
    }
    if (notificationsOn) {
      setNotificationsOn(false);
      return;
    }
    if (Notification.permission === "granted") {
      setNotificationsOn(true);
      return;
    }
    const perm = await Notification.requestPermission();
    if (perm === "granted") {
      setNotificationsOn(true);
      setStatusMessage("Timer notifications enabled.");
    } else {
      setStatusMessage("Notification permission was denied.");
    }
  };

  const handleToggleFullscreen = async () => {
    try {
      if (!document.fullscreenElement) {
        await document.documentElement.requestFullscreen();
      } else {
        await document.exitFullscreen();
      }
    } catch {
      // Ignore fullscreen errors
    }
  };

  const handleCustomMinutesSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const parsed = Number(customMinutesInput);
    if (!Number.isFinite(parsed) || parsed < 1) return;
    setPomodoroCycle(false);
    applyDuration(parsed, "focus");
  };

  const handleToggleBreak = () => {
    if (mode === "break") {
      applyDuration(lastFocusMinutesRef.current, "focus");
    } else {
      applyDuration(5, "break");
    }
  };

  const handleReset = () => {
    setIsRunning(false);
    endTimestampRef.current = null;
    setLiveElapsed(0);
    setSecondsLeft(durationMinutes * 60);
    setStatusMessage(null);
  };

  const handleLogPartial = async () => {
    const logged = durationMinutes * 60 - secondsLeft;
    if (logged < 10) {
      setStatusMessage("Run the timer for at least 10 seconds to log a session.");
      return;
    }
    setIsRunning(false);
    endTimestampRef.current = null;
    setLiveElapsed(0);
    setSecondsLeft(durationMinutes * 60);

    if (isGuest) {
      guestSaveFocusSession(activeTask.id, mode, logged, sessionNote.trim());
    } else {
      await saveFocusSession(activeTask.id, mode, logged, sessionNote.trim());
    }
    setSessionNote("");
    setStatusMessage(
      `Logged ${Math.max(1, Math.round(logged / 60))}m ${mode} session.`
    );
  };

  const handleToggleComplete = async () => {
    const nextCompleted = !activeTask.completed;
    if (nextCompleted && openSubtasksCount > 0) {
      setStatusMessage("Finish or remove incomplete subtasks first.");
      return;
    }
    const today = getLocalDateString();
    if (isGuest) {
      const res = guestToggleTask(activeTask.id, nextCompleted, today);
      if (res?.error) {
        setStatusMessage(res.error);
      } else {
        setStatusMessage(
          nextCompleted ? "Task marked complete!" : "Task reopened."
        );
      }
    } else {
      const res = await toggleTask(activeTask.id, nextCompleted, today);
      if (res?.error) {
        setStatusMessage(res.error);
      } else {
        setStatusMessage(
          nextCompleted ? "Task marked complete!" : "Task reopened."
        );
      }
    }
  };

  const handleNotesChange = (value: string) => {
    setNotesDraft(value);
    setNotesStatus("saving");
    if (notesDebounceRef.current) clearTimeout(notesDebounceRef.current);

    notesDebounceRef.current = setTimeout(async () => {
      if (isGuest) {
        guestUpdateTaskNotes(activeTask.id, value);
      } else {
        await updateTaskNotes(activeTask.id, value);
      }
      setNotesStatus("saved");
    }, 400);
  };

  const handleParkThought = async (e: React.FormEvent) => {
    e.preventDefault();
    const thought = parkThought.trim();
    if (!thought) return;
    const nextNotes = displayNotes
      ? `${displayNotes.trimEnd()}\n• [Parked] ${thought}`
      : `• [Parked] ${thought}`;
    setParkThought("");
    handleNotesChange(nextNotes);
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = newSubtaskTitle.trim();
    if (!trimmed) return;
    setNewSubtaskTitle("");
    if (isGuest) {
      guestAddSubtask(activeTask.id, trimmed);
    } else {
      await addSubtask(activeTask.id, trimmed);
    }
  };

  const handleToggleSubtask = async (
    subtaskId: string,
    currentCompleted: boolean
  ) => {
    const nextCompleted = !currentCompleted;
    if (isGuest) {
      guestToggleSubtask(activeTask.id, subtaskId, nextCompleted);
    } else {
      await toggleSubtask(subtaskId, nextCompleted);
    }
  };

  const handleDeleteSubtask = async (subtaskId: string) => {
    if (isGuest) {
      guestDeleteSubtask(activeTask.id, subtaskId);
    } else {
      await deleteSubtask(subtaskId);
    }
  };

  const handlePromoteSubtask = async (subtaskId: string) => {
    const today = getLocalDateString();
    if (isGuest) {
      guestPromoteSubtask(activeTask.id, subtaskId, true, today);
    } else {
      await promoteSubtask(subtaskId, true, today);
    }
    setStatusMessage("Subtask moved to tomorrow as its own task.");
  };

  return (
    <div className="mx-auto max-w-4xl px-4 py-8">
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <Link
          href="/"
          className="inline-flex items-center gap-2 text-sm font-medium text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
        >
          <ArrowLeft className="h-4 w-4" />
          Back to Task Board
        </Link>

        <div className="flex flex-wrap items-center gap-2">
          {isGuest && (
            <span className="rounded-full bg-amber-100 px-3 py-1 text-xs font-medium text-amber-800 dark:bg-amber-900/40 dark:text-amber-200">
              Guest Mode (saved locally)
            </span>
          )}

          <button
            type="button"
            onClick={handleToggleNotifications}
            title="Toggle browser notifications when timer finishes"
            className={`inline-flex items-center gap-1 rounded-xl border px-3 py-1.5 text-xs font-medium transition ${
              notificationsOn
                ? "border-indigo-300 bg-indigo-50 text-indigo-700 dark:border-indigo-700 dark:bg-indigo-950/40 dark:text-indigo-300"
                : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
            }`}
          >
            {notificationsOn ? (
              <Bell className="h-3.5 w-3.5" />
            ) : (
              <BellOff className="h-3.5 w-3.5" />
            )}
            {notificationsOn ? "Alerts On" : "Alerts Off"}
          </button>

          <button
            type="button"
            onClick={handleToggleFullscreen}
            title="Toggle full-screen focus mode"
            className="inline-flex items-center gap-1 rounded-xl border border-slate-200 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
          >
            {isFullscreen ? (
              <Minimize2 className="h-3.5 w-3.5" />
            ) : (
              <Maximize2 className="h-3.5 w-3.5" />
            )}
          </button>

          <button
            type="button"
            onClick={handleToggleComplete}
            className={`inline-flex items-center gap-2 rounded-xl px-4 py-1.5 text-xs font-semibold transition ${
              activeTask.completed
                ? "border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-200"
                : "bg-emerald-600 text-white hover:bg-emerald-700"
            }`}
          >
            <CheckCircle2 className="h-4 w-4" />
            {activeTask.completed ? "Completed (Reopen)" : "Mark complete"}
          </button>
        </div>
      </div>

      {statusMessage && (
        <div className="mb-4 flex items-center justify-between rounded-xl border border-indigo-200 bg-indigo-50 px-4 py-2.5 text-sm text-indigo-800 dark:border-indigo-800 dark:bg-indigo-950/50 dark:text-indigo-200">
          <span>{statusMessage}</span>
          <button
            type="button"
            onClick={() => setStatusMessage(null)}
            aria-label="Dismiss message"
            className="text-indigo-500 hover:text-indigo-700"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      )}

      <div className="grid gap-6 md:grid-cols-2">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
          <div className="flex items-start justify-between gap-2">
            <div>
              <span className="inline-flex items-center gap-1 rounded-full bg-indigo-50 px-2.5 py-0.5 text-xs font-medium text-indigo-700 dark:bg-indigo-950 dark:text-indigo-300">
                <Sparkles className="h-3 w-3" />
                {activeTask.project || "General"}
              </span>
              <h1 className="mt-2 text-xl font-bold text-slate-900 dark:text-slate-100">
                {activeTask.title}
              </h1>
            </div>

            <button
              type="button"
              onClick={handleTogglePomodoroCycle}
              className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 text-xs font-semibold transition ${
                pomodoroCycle
                  ? "bg-rose-600 text-white"
                  : "border border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300"
              }`}
            >
              <Repeat className="h-3.5 w-3.5" />
              {pomodoroCycle ? `Pomodoro ${pomodoroRound}/4` : "Pomodoro Cycle"}
            </button>
          </div>

          <div className="mt-4 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/60">
            <div className="flex items-center justify-between text-xs font-medium text-slate-600 dark:text-slate-300">
              <span>
                Invested {formatClock(investedSeconds)} / {estimatedMinutes}m (
                {investedPct}%)
              </span>
              {openSubtasksCount > 0 && (
                <span className="text-amber-600 dark:text-amber-400">
                  {openSubtasksCount} subtask{openSubtasksCount > 1 ? "s" : ""}{" "}
                  open
                </span>
              )}
            </div>
            <div className="mt-2 h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
              <div
                className="h-full rounded-full bg-indigo-600 transition-all"
                style={{ width: `${investedPct}%` }}
              />
            </div>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-center gap-2">
            {[15, 25, 45, 60].map((mins) => (
              <button
                key={mins}
                type="button"
                onClick={() => {
                  setPomodoroCycle(false);
                  applyDuration(mins, "focus");
                }}
                className={`rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                  mode === "focus" && durationMinutes === mins && !pomodoroCycle
                    ? "bg-indigo-600 text-white"
                    : "bg-slate-100 text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
                }`}
              >
                {mins}m
              </button>
            ))}

            <form
              onSubmit={handleCustomMinutesSubmit}
              className="inline-flex items-center gap-1"
            >
              <input
                type="number"
                min={1}
                max={240}
                value={customMinutesInput}
                onChange={(e) => setCustomMinutesInput(e.target.value)}
                aria-label="Custom minutes"
                className="w-14 rounded-lg border border-slate-200 px-2 py-1 text-center text-xs outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="submit"
                className="rounded-lg bg-slate-100 px-2 py-1 text-xs font-medium text-slate-700 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300"
              >
                Set
              </button>
            </form>

            <button
              type="button"
              onClick={handleToggleBreak}
              className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1.5 text-xs font-medium transition ${
                mode === "break"
                  ? "bg-emerald-600 text-white"
                  : "bg-emerald-50 text-emerald-700 hover:bg-emerald-100 dark:bg-emerald-950/40 dark:text-emerald-300"
              }`}
            >
              <Coffee className="h-3.5 w-3.5" />
              {mode === "break" ? "Resume Work" : "Take Break (5m)"}
            </button>
          </div>

          <div className="my-6 flex flex-col items-center">
            <div className="relative flex h-44 w-44 items-center justify-center">
              <svg
                className="-rotate-90 transform"
                width="176"
                height="176"
                viewBox="0 0 176 176"
              >
                <circle
                  cx="88"
                  cy="88"
                  r={ringRadius}
                  stroke="currentColor"
                  strokeWidth="8"
                  fill="transparent"
                  className="text-slate-100 dark:text-slate-800"
                />
                <circle
                  cx="88"
                  cy="88"
                  r={ringRadius}
                  stroke="currentColor"
                  strokeWidth="8"
                  strokeLinecap="round"
                  fill="transparent"
                  strokeDasharray={ringCircumference}
                  strokeDashoffset={ringOffset}
                  className={
                    mode === "break"
                      ? "text-emerald-500 transition-all duration-500"
                      : "text-indigo-600 transition-all duration-500"
                  }
                />
              </svg>
              <div className="absolute text-center">
                <div className="font-mono text-4xl font-bold tracking-tight text-slate-900 dark:text-slate-100">
                  {formatClock(secondsLeft)}
                </div>
                <div className="mt-1 text-[11px] font-medium uppercase tracking-wider text-slate-500">
                  {mode === "focus"
                    ? pomodoroCycle
                      ? `Round ${pomodoroRound}/4`
                      : "Focus"
                    : durationMinutes >= 15
                      ? "Long Break"
                      : "Short Break"}
                </div>
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-center gap-2.5">
            <button
              type="button"
              onClick={() => setIsRunning((r) => !r)}
              className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white hover:bg-indigo-700"
            >
              {isRunning ? (
                <>
                  <Pause className="h-4 w-4" />
                  Pause
                </>
              ) : (
                <>
                  <Play className="h-4 w-4" />
                  Start
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleReset}
              className="inline-flex items-center gap-1.5 rounded-xl border border-slate-200 px-4 py-2.5 text-sm font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
            >
              <RotateCcw className="h-4 w-4" />
              Reset
            </button>
            <button
              type="button"
              onClick={handleLogPartial}
              className="inline-flex items-center gap-1.5 rounded-xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-medium text-emerald-700 hover:bg-emerald-100 dark:border-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300"
            >
              <Clock className="h-4 w-4" />
              Log Now
            </button>
          </div>

          <input
            type="text"
            value={sessionNote}
            onChange={(e) => setSessionNote(e.target.value)}
            placeholder="Optional session note (what are you tackling?)"
            className="mt-5 w-full rounded-xl border border-slate-200 bg-slate-50 px-3 py-2 text-sm text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
          />

          <form onSubmit={handleParkThought} className="mt-2.5 flex gap-2">
            <input
              type="text"
              value={parkThought}
              onChange={(e) => setParkThought(e.target.value)}
              placeholder="Distracted? Park a thought into Notes..."
              className="flex-1 rounded-xl border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs text-slate-800 outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
            <button
              type="submit"
              className="rounded-xl bg-slate-200 px-3 py-1.5 text-xs font-medium text-slate-700 hover:bg-slate-300 dark:bg-slate-700 dark:text-slate-200"
            >
              Park
            </button>
          </form>
        </div>

        <div className="space-y-6">
          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
              Subtasks ({activeTask.subtasks.filter((s) => s.completed).length}/
              {activeTask.subtasks.length})
            </h2>

            <form onSubmit={handleAddSubtask} className="mt-3 flex gap-2">
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                placeholder="Add a step..."
                className="flex-1 rounded-xl border border-slate-200 px-3 py-2 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
              />
              <button
                type="submit"
                className="inline-flex items-center gap-1 rounded-xl bg-slate-900 px-3 py-2 text-sm font-medium text-white hover:bg-slate-800 dark:bg-indigo-600 dark:hover:bg-indigo-700"
              >
                <Plus className="h-4 w-4" />
                Add
              </button>
            </form>

            <ul className="mt-4 space-y-2">
              {activeTask.subtasks.length === 0 ? (
                <li className="text-sm text-slate-400">No subtasks yet.</li>
              ) : (
                activeTask.subtasks.map((sub) => (
                  <li
                    key={sub.id}
                    className="flex items-center justify-between gap-2 rounded-xl border border-slate-100 px-3 py-2 dark:border-slate-800"
                  >
                    <button
                      type="button"
                      onClick={() => handleToggleSubtask(sub.id, sub.completed)}
                      className="flex flex-1 items-center gap-2 text-left text-sm"
                    >
                      {sub.completed ? (
                        <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-600" />
                      ) : (
                        <Circle className="h-4 w-4 shrink-0 text-slate-400" />
                      )}
                      <span
                        className={
                          sub.completed
                            ? "text-slate-400 line-through"
                            : "text-slate-800 dark:text-slate-200"
                        }
                      >
                        {sub.title}
                      </span>
                    </button>

                    <div className="flex items-center gap-1">
                      {!sub.completed && (
                        <button
                          type="button"
                          onClick={() => handlePromoteSubtask(sub.id)}
                          title="Move this to tomorrow as its own task"
                          className="inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs font-medium text-indigo-600 hover:bg-indigo-50 dark:text-indigo-400 dark:hover:bg-indigo-950"
                        >
                          Move to tomorrow
                          <ArrowRight className="h-3 w-3" />
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => handleDeleteSubtask(sub.id)}
                        title="Remove subtask"
                        aria-label={`Remove subtask ${sub.title}`}
                        className="rounded-lg p-1 text-slate-400 hover:bg-rose-50 hover:text-rose-600 dark:hover:bg-rose-950/40"
                      >
                        <X className="h-3.5 w-3.5" />
                      </button>
                    </div>
                  </li>
                ))
              )}
            </ul>
          </div>

          <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
                Task Notes
              </h2>
              <span className="text-xs text-slate-400">
                {notesStatus === "saving"
                  ? "Saving..."
                  : notesStatus === "saved"
                    ? "Saved"
                    : "Auto-saves"}
              </span>
            </div>
            <textarea
              rows={5}
              value={displayNotes}
              onChange={(e) => handleNotesChange(e.target.value)}
              placeholder="Write context, links, or scratchpad notes..."
              className="mt-3 w-full resize-y rounded-xl border border-slate-200 p-3 text-sm outline-none focus:border-indigo-500 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
            />
          </div>
        </div>
      </div>

      <div className="mt-6 rounded-2xl border border-slate-200 bg-white p-6 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <h2 className="text-sm font-semibold uppercase tracking-wider text-slate-500">
          Recent Focus Sessions ({activeTask.sessions.length})
        </h2>
        {activeTask.sessions.length === 0 ? (
          <p className="mt-3 text-sm text-slate-400">
            No sessions logged for this task yet.
          </p>
        ) : (
          <ul className="mt-3 divide-y divide-slate-100 dark:divide-slate-800">
            {activeTask.sessions.map((session) => (
              <li
                key={session.id}
                className="flex flex-wrap items-center justify-between gap-2 py-2.5 text-sm"
              >
                <div>
                  <span className="font-medium capitalize text-slate-800 dark:text-slate-200">
                    {session.mode}
                  </span>
                  {session.note && (
                    <span className="ml-2 text-slate-500">— {session.note}</span>
                  )}
                </div>
                <div className="text-xs text-slate-500">
                  {Math.max(1, Math.round(session.durationSeconds / 60))}m •{" "}
                  {new Date(session.createdAt).toLocaleDateString()}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}