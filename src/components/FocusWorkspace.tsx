"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  ArrowLeft,
  BarChart3,
  Bell,
  BellOff,
  Check,
  CheckCircle2,
  Circle,
  Flag,
  Folder,
  Maximize2,
  Minimize2,
  Pause,
  Play,
  Plus,
  RotateCcw,
  Sparkles,
  Trash2,
  ArrowUpRight,
  Volume2,
  VolumeX,
  StickyNote,
} from "lucide-react";
import { useGuestStore } from "@/store/useGuestStore";
import {
  addSubtask,
  deleteSubtask,
  promoteSubtask,
  saveFocusSession,
  toggleSubtask,
  toggleTask,
  updateTaskNotes,
} from "@/actions/tasks";

export interface FocusSubtask {
  id: string;
  title: string;
  completed: boolean;
  order: number;
}

export interface FocusTask {
  id: string;
  title: string;
  notes: string;
  completed: boolean;
  archived?: boolean;
  priority: string;
  project: string | null;
  tags: string[];
  dueDate: string | null;
  estimatedMinutes: number;
  timeSpentSeconds: number;
  recurrence: string;
  order: number;
  createdAt: Date | string;
  subtasks: FocusSubtask[];
}

interface FocusWorkspaceProps {
  task: FocusTask | null;
  taskId: string;
  isGuest: boolean;
}

type TimerMode = "focus" | "shortBreak" | "longBreak";

const MODE_CONFIG: Record<
  TimerMode,
  { label: string; minutes: number; accent: string; ring: string }
> = {
  focus: {
    label: "Focus",
    minutes: 25,
    accent: "text-orange-400",
    ring: "#f97316",
  },
  shortBreak: {
    label: "Short Break",
    minutes: 5,
    accent: "text-emerald-400",
    ring: "#10b981",
  },
  longBreak: {
    label: "Long Break",
    minutes: 15,
    accent: "text-amber-400",
    ring: "#f59e0b",
  },
};

const emptySubscribe = () => () => {};

function formatClock(totalSeconds: number): string {
  const clamped = Math.max(0, Math.floor(totalSeconds));
  const mins = Math.floor(clamped / 60);
  const secs = clamped % 60;
  return `${String(mins).padStart(2, "0")}:${String(secs).padStart(2, "0")}`;
}

export default function FocusWorkspace({
  task: serverTask,
  taskId,
  isGuest,
}: FocusWorkspaceProps) {
  const router = useRouter();
  const isClient = useSyncExternalStore(
    emptySubscribe,
    () => true,
    () => false
  );
  const guestTasks = useGuestStore((s) => s.tasks);

  const task: FocusTask | null = useMemo(() => {
    if (isGuest) {
      if (!isClient) return null;
      const found = guestTasks.find((t) => t.id === taskId);
      return found ? (found as unknown as FocusTask) : null;
    }
    return serverTask;
  }, [isGuest, isClient, guestTasks, taskId, serverTask]);

  const [mode, setMode] = useState<TimerMode>("focus");
  const [secondsLeft, setSecondsLeft] = useState<number>(
    MODE_CONFIG.focus.minutes * 60
  );
  const [isRunning, setIsRunning] = useState(false);
  const [pomodoroCount, setPomodoroCount] = useState(0);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [notificationsEnabled, setNotificationsEnabled] = useState(() => {
    if (typeof window === "undefined" || !("Notification" in window)) {
      return false;
    }
    return Notification.permission === "granted";
  });

  const [notesDraft, setNotesDraft] = useState<string>(serverTask?.notes ?? "");
  const [notesInitializedFor, setNotesInitializedFor] = useState<string | null>(
    serverTask?.id ?? null
  );
  const [noteStatus, setNoteStatus] = useState<"idle" | "saving" | "saved">(
    "idle"
  );

  const [newSubtask, setNewSubtask] = useState("");
  const [thoughtInput, setThoughtInput] = useState("");
  const [parkedThoughts, setParkedThoughts] = useState<
    { id: string; text: string }[]
  >([]);
  const [statusBanner, setStatusBanner] = useState<string | null>(null);

  const endTimeMsRef = useRef<number | null>(null);
  const sessionTotalSecondsRef = useRef<number>(
    MODE_CONFIG.focus.minutes * 60
  );
  const debounceTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  if (task && notesInitializedFor !== task.id) {
    setNotesInitializedFor(task.id);
    setNotesDraft(task.notes ?? "");
  }

  const playChime = useCallback(() => {
    if (!soundEnabled || typeof window === "undefined") return;
    try {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext })
          .webkitAudioContext;
      if (!AudioCtx) return;
      const ctx = new AudioCtx();
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.setValueAtTime(587.33, ctx.currentTime);
      osc.frequency.exponentialRampToValueAtTime(880, ctx.currentTime + 0.18);
      gain.gain.setValueAtTime(0.12, ctx.currentTime);
      gain.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + 0.6);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start();
      osc.stop(ctx.currentTime + 0.65);
    } catch {
      // Ignore audio autoplay blocks
    }
  }, [soundEnabled]);

  const sendBrowserNotification = useCallback(
    (title: string, body: string) => {
      if (
        !notificationsEnabled ||
        typeof window === "undefined" ||
        !("Notification" in window)
      ) {
        return;
      }
      if (Notification.permission === "granted") {
        new Notification(title, { body });
      }
    },
    [notificationsEnabled]
  );

  const persistSession = useCallback(
    async (sessionMode: TimerMode, elapsedSeconds: number) => {
      if (!task || elapsedSeconds <= 0) return;

      if (isGuest) {
        const nowIso = new Date().toISOString();
        useGuestStore.setState((state) => ({
          tasks: state.tasks.map((t) => {
            if (t.id !== task.id) return t;
            const prevSessions = Array.isArray(t.sessions) ? t.sessions : [];
            return {
              ...t,
              timeSpentSeconds:
                sessionMode === "focus"
                  ? (t.timeSpentSeconds || 0) + elapsedSeconds
                  : t.timeSpentSeconds || 0,
              sessions: [
                ...prevSessions,
                {
                  id: `gs_${Date.now()}`,
                  mode: sessionMode,
                  durationSeconds: elapsedSeconds,
                  note: "",
                  createdAt: nowIso,
                },
              ],
            };
          }),
        }));
      } else {
        await saveFocusSession(task.id, sessionMode, elapsedSeconds);
        router.refresh();
      }
    },
    [task, isGuest, router]
  );

  const switchMode = useCallback((nextMode: TimerMode) => {
    setIsRunning(false);
    endTimeMsRef.current = null;
    setMode(nextMode);
    const secs = MODE_CONFIG[nextMode].minutes * 60;
    sessionTotalSecondsRef.current = secs;
    setSecondsLeft(secs);
  }, []);

  const handleTimerFinished = useCallback(async () => {
    setIsRunning(false);
    endTimeMsRef.current = null;
    const finishedMode = mode;
    const duration = sessionTotalSecondsRef.current;

    playChime();
    await persistSession(finishedMode, duration);

    if (finishedMode === "focus") {
      const nextCount = pomodoroCount + 1;
      setPomodoroCount(nextCount);
      const nextMode: TimerMode =
        nextCount % 4 === 0 ? "longBreak" : "shortBreak";
      sendBrowserNotification(
        "Focus session complete!",
        nextMode === "longBreak"
          ? "Great work! Time for a 15-minute long break."
          : "Nice focus block! Take a 5-minute break."
      );
      setStatusBanner(
        `Saved ${Math.round(duration / 60)}m focus session. Ready for ${
          MODE_CONFIG[nextMode].label
        }.`
      );
      switchMode(nextMode);
    } else {
      sendBrowserNotification(
        "Break finished!",
        "Ready to jump back into your next focus block?"
      );
      setStatusBanner("Break complete. Ready for your next focus session.");
      switchMode("focus");
    }
  }, [
    mode,
    pomodoroCount,
    playChime,
    persistSession,
    sendBrowserNotification,
    switchMode,
  ]);

  // Drift-free Date.now() interval
  useEffect(() => {
    if (!isRunning) return;
    const id = setInterval(() => {
      if (!endTimeMsRef.current) return;
      const remaining = Math.ceil((endTimeMsRef.current - Date.now()) / 1000);
      if (remaining <= 0) {
        setSecondsLeft(0);
        clearInterval(id);
        void handleTimerFinished();
      } else {
        setSecondsLeft(remaining);
      }
    }, 250);
    return () => clearInterval(id);
  }, [isRunning, handleTimerFinished]);

  // Update document title while running
  useEffect(() => {
    if (typeof document === "undefined") return;
    if (isRunning) {
      document.title = `${formatClock(secondsLeft)} · ${
        task?.title ?? "FocusToDo"
      }`;
    } else {
      document.title = "FocusToDo";
    }
    return () => {
      document.title = "FocusToDo";
    };
  }, [isRunning, secondsLeft, task?.title]);

  const handleToggleRun = () => {
    if (isRunning) {
      setIsRunning(false);
      endTimeMsRef.current = null;
    } else {
      endTimeMsRef.current = Date.now() + secondsLeft * 1000;
      setIsRunning(true);
      setStatusBanner(null);
    }
  };

  const handleReset = () => {
    setIsRunning(false);
    endTimeMsRef.current = null;
    const secs = MODE_CONFIG[mode].minutes * 60;
    sessionTotalSecondsRef.current = secs;
    setSecondsLeft(secs);
  };

  const handleLogElapsedNow = async () => {
    const elapsed = sessionTotalSecondsRef.current - secondsLeft;
    if (elapsed < 5) {
      setStatusBanner("Run the timer for at least 5 seconds to log.");
      return;
    }
    setIsRunning(false);
    endTimeMsRef.current = null;
    await persistSession(mode, elapsed);
    setStatusBanner(`Logged ${formatClock(elapsed)} to this task.`);
    handleReset();
  };

  const handleToggleFullscreen = async () => {
    if (typeof document === "undefined") return;
    if (!document.fullscreenElement) {
      await document.documentElement.requestFullscreen();
      setIsFullscreen(true);
    } else {
      await document.exitFullscreen();
      setIsFullscreen(false);
    }
  };

  const handleToggleNotifications = async () => {
    if (typeof window === "undefined" || !("Notification" in window)) return;
    if (Notification.permission === "granted") {
      setNotificationsEnabled((prev) => !prev);
      return;
    }
    const perm = await Notification.requestPermission();
    setNotificationsEnabled(perm === "granted");
  };

  const handleNotesChange = (value: string) => {
    setNotesDraft(value);
    if (!task) return;
    setNoteStatus("saving");
    if (debounceTimerRef.current) clearTimeout(debounceTimerRef.current);
    debounceTimerRef.current = setTimeout(async () => {
      if (isGuest) {
        useGuestStore.setState((state) => ({
          tasks: state.tasks.map((t) =>
            t.id === task.id ? { ...t, notes: value } : t
          ),
        }));
      } else {
        await updateTaskNotes(task.id, value);
      }
      setNoteStatus("saved");
    }, 400);
  };

  const handleToggleTaskComplete = async () => {
    if (!task) return;
    const nextCompleted = !task.completed;
    if (isGuest) {
      useGuestStore.setState((state) => ({
        tasks: state.tasks.map((t) =>
          t.id === task.id ? { ...t, completed: nextCompleted } : t
        ),
      }));
    } else {
      const todayIso = new Date().toISOString().slice(0, 10);
      await toggleTask(task.id, nextCompleted, todayIso);
      router.refresh();
    }
  };

  const handleAddSubtask = async (e: React.FormEvent) => {
    e.preventDefault();
    const title = newSubtask.trim();
    if (!title || !task) return;
    setNewSubtask("");
    if (isGuest) {
      useGuestStore.setState((state) => ({
        tasks: state.tasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                subtasks: [
                  ...(t.subtasks ?? []),
                  {
                    id: `sub_${Date.now()}`,
                    title,
                    completed: false,
                    order: (t.subtasks ?? []).length,
                  },
                ],
              }
            : t
        ),
      }));
    } else {
      await addSubtask(task.id, title);
      router.refresh();
    }
  };

  const handleToggleSubtask = async (sub: FocusSubtask) => {
    if (!task) return;
    if (isGuest) {
      useGuestStore.setState((state) => ({
        tasks: state.tasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                subtasks: (t.subtasks ?? []).map((s) =>
                  s.id === sub.id ? { ...s, completed: !s.completed } : s
                ),
              }
            : t
        ),
      }));
    } else {
      await toggleSubtask(sub.id, !sub.completed);
      router.refresh();
    }
  };

  const handleDeleteSubtask = async (subId: string) => {
    if (!task) return;
    if (isGuest) {
      useGuestStore.setState((state) => ({
        tasks: state.tasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                subtasks: (t.subtasks ?? []).filter((s) => s.id !== subId),
              }
            : t
        ),
      }));
    } else {
      await deleteSubtask(subId);
      router.refresh();
    }
  };

  const handlePromoteSubtask = async (sub: FocusSubtask) => {
    if (!task) return;
    if (isGuest) {
      useGuestStore.setState((state) => {
        const parentTask = state.tasks.find((item) => item.id === task.id);
        const updatedTasks = state.tasks.map((t) =>
          t.id === task.id
            ? {
                ...t,
                subtasks: (t.subtasks ?? []).filter((s) => s.id !== sub.id),
              }
            : t
        );
        if (!parentTask) return { tasks: updatedTasks };
        return {
          tasks: [
            ...updatedTasks,
            {
              ...parentTask,
              id: `task_${Date.now()}`,
              title: sub.title,
              notes: "",
              completed: false,
              completedAt: null,
              archived: false,
              tags: [],
              estimatedMinutes: 25,
              timeSpentSeconds: 0,
              recurrence: "none",
              order: state.tasks.length,
              createdAt: new Date().toISOString(),
              subtasks: [],
              sessions: [],
            },
          ],
        };
      });
      setStatusBanner(`Promoted "${sub.title}" to a standalone task.`);
    } else {
      await promoteSubtask(sub.id, false);
      setStatusBanner(`Promoted "${sub.title}" to a standalone task.`);
      router.refresh();
    }
  };

  const handleParkThought = (e: React.FormEvent) => {
    e.preventDefault();
    const text = thoughtInput.trim();
    if (!text) return;
    setParkedThoughts((prev) => [{ id: `pt_${Date.now()}`, text }, ...prev]);
    setThoughtInput("");
  };

  if (isGuest && !isClient) {
    return (
      <div className="min-h-screen bg-[#0d0f17] flex items-center justify-center text-zinc-400 text-sm">
        Loading focus workspace...
      </div>
    );
  }

  if (!task) {
    return (
      <div className="min-h-screen bg-[#0d0f17] text-zinc-100 flex flex-col items-center justify-center px-4 text-center">
        <div className="rounded-2xl border border-white/10 bg-[#161925] p-8 max-w-md w-full space-y-4">
          <h1 className="text-xl font-bold text-white">Task not found</h1>
          <p className="text-sm text-zinc-400">
            This task may have been deleted or belongs to another session.
          </p>
          <Link
            href="/"
            className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-4 py-2.5 text-sm font-semibold text-white hover:bg-orange-600 transition"
          >
            <ArrowLeft className="h-4 w-4" />
            Back to Tasks
          </Link>
        </div>
      </div>
    );
  }

  const totalModeSeconds = MODE_CONFIG[mode].minutes * 60;
  const progressRatio = Math.max(
    0,
    Math.min(1, (totalModeSeconds - secondsLeft) / totalModeSeconds)
  );
  const radius = 112;
  const circumference = 2 * Math.PI * radius;
  const strokeDashoffset = circumference * (1 - progressRatio);

  return (
    <div className="min-h-screen bg-[#0d0f17] text-zinc-100">
      <div className="mx-auto max-w-6xl px-4 py-6 sm:px-6 lg:px-8 space-y-6">
        {/* Top Bar */}
        <header className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <Link
              href="/"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#161925] px-3.5 py-2 text-sm font-medium text-zinc-300 transition hover:border-white/20 hover:text-white"
            >
              <ArrowLeft className="h-4 w-4" />
              Tasks
            </Link>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#161925] px-3 py-1 text-xs font-medium text-zinc-300">
              <span className="h-2 w-2 rounded-full bg-orange-500" />
              {isGuest ? "Guest Mode" : "Cloud Synced"}
            </span>
          </div>

          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setSoundEnabled((v) => !v)}
              title={soundEnabled ? "Mute chime" : "Enable chime"}
              className="rounded-xl border border-white/10 bg-[#161925] p-2.5 text-zinc-300 hover:border-white/20 hover:text-white transition"
            >
              {soundEnabled ? (
                <Volume2 className="h-4 w-4 text-orange-400" />
              ) : (
                <VolumeX className="h-4 w-4 text-zinc-500" />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleNotifications}
              title="Toggle browser notifications"
              className="rounded-xl border border-white/10 bg-[#161925] p-2.5 text-zinc-300 hover:border-white/20 hover:text-white transition"
            >
              {notificationsEnabled ? (
                <Bell className="h-4 w-4 text-orange-400" />
              ) : (
                <BellOff className="h-4 w-4 text-zinc-500" />
              )}
            </button>
            <button
              type="button"
              onClick={handleToggleFullscreen}
              title="Toggle fullscreen"
              className="rounded-xl border border-white/10 bg-[#161925] p-2.5 text-zinc-300 hover:border-white/20 hover:text-white transition"
            >
              {isFullscreen ? (
                <Minimize2 className="h-4 w-4 text-orange-400" />
              ) : (
                <Maximize2 className="h-4 w-4" />
              )}
            </button>
            <Link
              href="/stats"
              className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#161925] px-3.5 py-2 text-sm font-medium text-zinc-300 hover:border-white/20 hover:text-white transition"
            >
              <BarChart3 className="h-4 w-4 text-orange-400" />
              Stats
            </Link>
          </div>
        </header>

        {statusBanner && (
          <div className="flex items-center justify-between rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-2.5 text-sm text-orange-200">
            <span>{statusBanner}</span>
            <button
              type="button"
              onClick={() => setStatusBanner(null)}
              className="text-xs text-orange-300 hover:text-white"
            >
              Dismiss
            </button>
          </div>
        )}

        {/* Main Workspace Grid */}
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-12">
          {/* Left: Timer & Task Header */}
          <section className="lg:col-span-7 rounded-2xl border border-white/10 bg-[#161925] p-6 sm:p-8 flex flex-col items-center justify-between space-y-6">
            <div className="w-full flex flex-wrap items-start justify-between gap-4 border-b border-white/10 pb-5">
              <div className="space-y-2 min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span
                    className={`inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-bold uppercase ${
                      task.priority === "high"
                        ? "bg-rose-500/20 text-rose-300 border border-rose-500/30"
                        : task.priority === "medium"
                        ? "bg-amber-500/20 text-amber-300 border border-amber-500/30"
                        : "bg-orange-500/15 text-orange-300 border border-orange-500/30"
                    }`}
                  >
                    <Flag className="h-3 w-3" />
                    {task.priority}
                  </span>
                  {task.project && (
                    <span className="inline-flex items-center gap-1 rounded-md border border-white/10 bg-[#0d0f17] px-2 py-0.5 text-xs text-zinc-300">
                      <Folder className="h-3 w-3 text-orange-400" />
                      {task.project}
                    </span>
                  )}
                  <span className="text-xs text-zinc-400">
                    Total focused: {Math.round(task.timeSpentSeconds / 60)}m
                  </span>
                </div>
                <h1
                  className={`text-xl sm:text-2xl font-bold tracking-tight ${
                    task.completed
                      ? "line-through text-zinc-500"
                      : "text-white"
                  }`}
                >
                  {task.title}
                </h1>
              </div>

              <button
                type="button"
                onClick={handleToggleTaskComplete}
                className={`inline-flex items-center gap-2 rounded-xl px-3.5 py-2 text-sm font-semibold transition ${
                  task.completed
                    ? "border border-emerald-500/30 bg-emerald-500/15 text-emerald-300"
                    : "border border-white/10 bg-[#0d0f17] text-zinc-200 hover:border-orange-500/40 hover:text-white"
                }`}
              >
                <CheckCircle2 className="h-4 w-4" />
                {task.completed ? "Completed" : "Mark Done"}
              </button>
            </div>

            {/* Mode Tabs */}
            <div className="inline-flex rounded-xl border border-white/10 bg-[#0d0f17] p-1">
              {(Object.keys(MODE_CONFIG) as TimerMode[]).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => switchMode(m)}
                  className={`rounded-lg px-3.5 py-1.5 text-xs sm:text-sm font-medium transition ${
                    mode === m
                      ? "bg-orange-500 text-white shadow"
                      : "text-zinc-400 hover:text-white"
                  }`}
                >
                  {MODE_CONFIG[m].label}
                </button>
              ))}
            </div>

            {/* Circular Progress Ring */}
            <div className="relative flex items-center justify-center py-2">
              <svg className="h-64 w-64 -rotate-90" viewBox="0 0 256 256">
                <circle
                  cx="128"
                  cy="128"
                  r={radius}
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="10"
                />
                <circle
                  cx="128"
                  cy="128"
                  r={radius}
                  fill="none"
                  stroke={MODE_CONFIG[mode].ring}
                  strokeWidth="10"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={strokeDashoffset}
                  className="transition-all duration-300"
                />
              </svg>
              <div className="absolute inset-0 flex flex-col items-center justify-center">
                <span className="text-5xl sm:text-6xl font-bold tracking-tight text-white tabular-nums">
                  {formatClock(secondsLeft)}
                </span>
                <span
                  className={`mt-2 text-xs font-semibold uppercase tracking-widest ${MODE_CONFIG[mode].accent}`}
                >
                  {MODE_CONFIG[mode].label} · Cycle #{pomodoroCount + 1}
                </span>
              </div>
            </div>

            {/* Timer Controls */}
            <div className="flex flex-wrap items-center justify-center gap-3 w-full">
              <button
                type="button"
                onClick={handleToggleRun}
                className="inline-flex items-center gap-2 rounded-xl bg-orange-500 px-6 py-3 text-sm font-semibold text-white shadow-lg shadow-orange-500/25 transition hover:bg-orange-600"
              >
                {isRunning ? (
                  <>
                    <Pause className="h-4 w-4" />
                    Pause
                  </>
                ) : (
                  <>
                    <Play className="h-4 w-4" />
                    Start {MODE_CONFIG[mode].label}
                  </>
                )}
              </button>

              <button
                type="button"
                onClick={handleReset}
                className="inline-flex items-center gap-2 rounded-xl border border-white/10 bg-[#0d0f17] px-4 py-3 text-sm font-medium text-zinc-300 hover:border-white/20 hover:text-white transition"
              >
                <RotateCcw className="h-4 w-4" />
                Reset
              </button>

              <button
                type="button"
                onClick={handleLogElapsedNow}
                className="inline-flex items-center gap-2 rounded-xl border border-orange-500/30 bg-orange-500/10 px-4 py-3 text-sm font-medium text-orange-300 hover:bg-orange-500/20 transition"
              >
                <Check className="h-4 w-4" />
                Log Elapsed
              </button>
            </div>
          </section>

          {/* Right: Subtasks, Scratchpad, Notes */}
          <aside className="lg:col-span-5 space-y-6">
            {/* Subtasks */}
            <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 space-y-4">
              <div className="flex items-center justify-between">
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Subtasks (
                  {(task.subtasks ?? []).filter((s) => s.completed).length}/
                  {(task.subtasks ?? []).length})
                </h2>
              </div>

              <form onSubmit={handleAddSubtask} className="flex gap-2">
                <input
                  type="text"
                  value={newSubtask}
                  onChange={(e) => setNewSubtask(e.target.value)}
                  placeholder="Break this task into smaller steps..."
                  className="flex-1 rounded-xl border border-white/10 bg-[#0d0f17] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-orange-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="inline-flex items-center justify-center rounded-xl bg-orange-500 px-3.5 py-2 text-sm font-semibold text-white hover:bg-orange-600 transition"
                >
                  <Plus className="h-4 w-4" />
                </button>
              </form>

              <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                {(task.subtasks ?? []).length === 0 ? (
                  <p className="text-xs text-zinc-500 py-2">
                    No subtasks yet. Add a step above to stay on track.
                  </p>
                ) : (
                  (task.subtasks ?? []).map((sub) => (
                    <div
                      key={sub.id}
                      className="group flex items-center justify-between gap-2 rounded-xl border border-white/5 bg-[#0d0f17]/70 px-3 py-2"
                    >
                      <button
                        type="button"
                        onClick={() => handleToggleSubtask(sub)}
                        className="flex items-center gap-2.5 text-left min-w-0 flex-1"
                      >
                        {sub.completed ? (
                          <CheckCircle2 className="h-4 w-4 shrink-0 text-orange-400" />
                        ) : (
                          <Circle className="h-4 w-4 shrink-0 text-zinc-500" />
                        )}
                        <span
                          className={`truncate text-sm ${
                            sub.completed
                              ? "line-through text-zinc-500"
                              : "text-zinc-200"
                          }`}
                        >
                          {sub.title}
                        </span>
                      </button>

                      <div className="flex items-center gap-1 opacity-0 group-hover:opacity-100 transition">
                        <button
                          type="button"
                          onClick={() => handlePromoteSubtask(sub)}
                          title="Promote to standalone task"
                          className="rounded-lg p-1 text-zinc-400 hover:bg-white/5 hover:text-orange-400"
                        >
                          <ArrowUpRight className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteSubtask(sub.id)}
                          title="Delete subtask"
                          className="rounded-lg p-1 text-zinc-400 hover:bg-white/5 hover:text-rose-400"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            </div>

            {/* Park a Thought Scratchpad */}
            <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 space-y-3">
              <div className="flex items-center gap-2">
                <Sparkles className="h-4 w-4 text-orange-400" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Park a Thought
                </h2>
              </div>

              <form onSubmit={handleParkThought} className="flex gap-2">
                <input
                  type="text"
                  value={thoughtInput}
                  onChange={(e) => setThoughtInput(e.target.value)}
                  placeholder="Jot down a distraction without breaking focus..."
                  className="flex-1 rounded-xl border border-white/10 bg-[#0d0f17] px-3.5 py-2 text-sm text-white placeholder:text-zinc-500 focus:border-orange-500 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl border border-white/10 bg-[#0d0f17] px-3 py-2 text-xs font-semibold text-zinc-200 hover:border-orange-500/40 hover:text-white transition"
                >
                  Park
                </button>
              </form>

              {parkedThoughts.length > 0 && (
                <ul className="space-y-1.5 max-h-28 overflow-y-auto pr-1">
                  {parkedThoughts.map((item) => (
                    <li
                      key={item.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-white/5 bg-[#0d0f17]/60 px-3 py-1.5 text-xs text-zinc-300"
                    >
                      <span className="truncate">{item.text}</span>
                      <button
                        type="button"
                        onClick={() =>
                          setParkedThoughts((prev) =>
                            prev.filter((p) => p.id !== item.id)
                          )
                        }
                        className="text-zinc-500 hover:text-rose-400"
                      >
                        ×
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>

            {/* Debounced Task Notes */}
            <div className="rounded-2xl border border-white/10 bg-[#161925] p-5 space-y-3">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-2">
                  <StickyNote className="h-4 w-4 text-orange-400" />
                  <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Session Notes
                  </h2>
                </div>
                <span className="text-[11px] text-zinc-500">
                  {noteStatus === "saving"
                    ? "Saving..."
                    : noteStatus === "saved"
                    ? "Saved"
                    : "Auto-saves"}
                </span>
              </div>

              <textarea
                rows={4}
                value={notesDraft}
                onChange={(e) => handleNotesChange(e.target.value)}
                placeholder="Write notes, links, or progress updates for this task..."
                className="w-full rounded-xl border border-white/10 bg-[#0d0f17] p-3 text-sm text-zinc-100 placeholder:text-zinc-500 focus:border-orange-500 focus:outline-none resize-none"
              />
            </div>
          </aside>
        </div>
      </div>
    </div>
  );
}