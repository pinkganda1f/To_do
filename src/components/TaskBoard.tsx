"use client";

import React, {
  useCallback,
  useEffect,
  useMemo,
  useOptimistic,
  useRef,
  useState,
  useSyncExternalStore,
  useTransition,
} from "react";
import Link from "next/link";
import {
  DndContext,
  DragEndEvent,
  KeyboardSensor,
  PointerSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
} from "@dnd-kit/core";
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable";
import { CSS } from "@dnd-kit/utilities";
import {
  compressToEncodedURIComponent,
  decompressFromEncodedURIComponent,
} from "lz-string";
import {
  Archive,
  ArchiveRestore,
  ArrowDown,
  ArrowUp,
  BarChart3,
  Calendar,
  CalendarDays,
  Check,
  CheckCircle2,
  CheckSquare,
  ChevronDown,
  ChevronRight,
  Clock,
  Command,
  Copy,
  Download,
  FileText,
  Filter,
  Flag,
  FolderKanban,
  GripVertical,
  Keyboard,
  LayoutGrid,
  ListTodo,
  LogIn,
  LogOut,
  Play,
  Plus,
  Repeat,
  RotateCcw,
  Search,
  Share2,
  Sparkles,
  Square,
  Tag,
  Timer,
  Trash2,
  X,
} from "lucide-react";
import {
  addSubtask,
  archiveTask,
  bulkArchiveTasks,
  bulkCompleteTasks,
  bulkRescheduleTasks,
  clearCompletedTasks,
  createTask,
  deleteSubtask,
  deleteTask,
  duplicateTask,
  importTasks,
  promoteSubtask,
  reorderTasks,
  toggleSubtask,
  toggleTask,
  updateTask,
} from "@/actions/tasks";
import { logoutUser } from "@/actions/auth";
import { addDaysISO, parseQuickAdd, toLocalISODate } from "@/lib/parse";
import { useGuestStore } from "@/store/useGuestStore";

export type PriorityOption = "low" | "medium" | "high";
export type RecurrenceOption = "none" | "daily" | "weekly";
type TabFilter = "TODAY" | "UPCOMING" | "ALL" | "COMPLETED";
type ViewMode = "LIST" | "PLAN" | "CALENDAR" | "MATRIX" | "ARCHIVE";

export interface SubtaskItem {
  id: string;
  title: string;
  completed: boolean;
  order: number;
  taskId?: string;
}

export interface SessionItem {
  id: string;
  mode: string;
  createdAt: Date | string;
  note: string;
  taskId?: string;
  durationSeconds: number;
}

export interface TaskItem {
  id: string;
  title: string;
  notes: string;
  completed: boolean;
  archived: boolean;
  priority: string;
  project: string | null;
  tags: string[];
  dueDate: string | null;
  estimatedMinutes: number;
  timeSpentSeconds: number;
  recurrence: string;
  order: number;
  createdAt: Date | string;
  subtasks: SubtaskItem[];
  sessions?: SessionItem[];
}

interface TaskBoardProps {
  initialTasks: TaskItem[];
  isGuest: boolean;
  userName?: string | null;
}

interface UndoToastState {
  id: number;
  message: string;
  onUndo: () => void;
}

const PRIORITY_BADGE: Record<PriorityOption, string> = {
  high: "bg-rose-500/20 text-rose-300 border-rose-500/30",
  medium: "bg-amber-500/20 text-amber-300 border-amber-500/30",
  low: "bg-emerald-500/20 text-emerald-300 border-emerald-500/30",
};

function subscribeNoop() {
  return () => {};
}

function subscribeLocation(cb: () => void) {
  window.addEventListener("popstate", cb);
  window.addEventListener("focustodo-location-change", cb);
  return () => {
    window.removeEventListener("popstate", cb);
    window.removeEventListener("focustodo-location-change", cb);
  };
}

function getSearchSnapshot(): string {
  return window.location.search;
}

function getSearchServerSnapshot(): string {
  return "";
}

function normalizePriority(p: string): PriorityOption {
  const lower = p.toLowerCase();
  if (lower === "high" || lower === "medium" || lower === "low") return lower;
  return "medium";
}

function normalizeRecurrence(r: string): RecurrenceOption {
  const lower = r.toLowerCase();
  if (lower === "daily" || lower === "weekly" || lower === "none") return lower;
  return "none";
}

function formatDurationShort(totalSeconds: number): string {
  const mins = Math.floor(totalSeconds / 60);
  if (mins < 60) return `${mins}m`;
  const hrs = Math.floor(mins / 60);
  const rem = mins % 60;
  return rem > 0 ? `${hrs}h ${rem}m` : `${hrs}h`;
}

function formatDateLabel(isoDate: string | null, todayISO: string): string {
  if (!isoDate) return "No due date";
  if (isoDate === todayISO) return "Today";
  if (isoDate === addDaysISO(todayISO, 1)) return "Tomorrow";
  if (isoDate < todayISO) return `Overdue (${isoDate})`;
  return isoDate;
}

function extractMinutesFromText(raw: string): number {
  const match = raw.match(/\b(\d+)\s*m(?:in)?\b/i);
  if (!match) return 25;
  const val = Number(match[1]);
  return Number.isFinite(val) && val >= 5 ? Math.min(480, val) : 25;
}

interface SortableTaskRowProps {
  task: TaskItem;
  todayISO: string;
  isExpanded: boolean;
  bulkMode: boolean;
  isSelected: boolean;
  canReorder: boolean;
  isFirst: boolean;
  isLast: boolean;
  onToggleSelect: (id: string) => void;
  onToggleExpand: (id: string) => void;
  onToggleComplete: (task: TaskItem) => void;
  onArchive: (task: TaskItem) => void;
  onRestore: (task: TaskItem) => void;
  onDelete: (task: TaskItem) => void;
  onDuplicate: (task: TaskItem) => void;
  onUpdateField: (
    id: string,
    data: {
      title?: string;
      notes?: string;
      priority?: PriorityOption;
      dueDate?: string | null;
      project?: string | null;
      estimatedMinutes?: number;
      recurrence?: RecurrenceOption;
    }
  ) => void;
  onAddSubtask: (taskId: string, title: string) => void;
  onToggleSubtask: (taskId: string, subtaskId: string, next: boolean) => void;
  onDeleteSubtask: (taskId: string, subtaskId: string) => void;
  onPromoteSubtask: (
    taskId: string,
    subtaskId: string,
    pushToNextDay: boolean
  ) => void;
  onMoveByOffset: (id: string, delta: -1 | 1) => void;
}

function SortableTaskRow({
  task,
  todayISO,
  isExpanded,
  bulkMode,
  isSelected,
  canReorder,
  isFirst,
  isLast,
  onToggleSelect,
  onToggleExpand,
  onToggleComplete,
  onArchive,
  onRestore,
  onDelete,
  onDuplicate,
  onUpdateField,
  onAddSubtask,
  onToggleSubtask,
  onDeleteSubtask,
  onPromoteSubtask,
  onMoveByOffset,
}: SortableTaskRowProps) {
  const {
    attributes,
    listeners,
    setNodeRef,
    transform,
    transition,
    isDragging,
  } = useSortable({ id: task.id, disabled: !canReorder });

  const [newSubtaskTitle, setNewSubtaskTitle] = useState("");
  const [editingTitle, setEditingTitle] = useState(false);
  const [titleDraft, setTitleDraft] = useState(task.title);
  const touchStartXRef = useRef<number | null>(null);
  const [swipeOffset, setSwipeOffset] = useState(0);

  const style: React.CSSProperties = {
    transform: CSS.Transform.toString(transform),
    transition,
    opacity: isDragging ? 0.65 : 1,
  };

  const priority = normalizePriority(task.priority);
  const recurrence = normalizeRecurrence(task.recurrence);
  const completedSubtasks = task.subtasks.filter((s) => s.completed).length;
  const isOverdue = Boolean(
    task.dueDate && task.dueDate < todayISO && !task.completed && !task.archived
  );

  const handleTouchStart = (e: React.TouchEvent) => {
    if (e.touches.length === 1) touchStartXRef.current = e.touches[0].clientX;
  };

  const handleTouchMove = (e: React.TouchEvent) => {
    if (touchStartXRef.current === null) return;
    const dx = e.touches[0].clientX - touchStartXRef.current;
    if (Math.abs(dx) > 12) setSwipeOffset(Math.max(-96, Math.min(96, dx)));
  };

  const handleTouchEnd = () => {
    if (swipeOffset > 64) onToggleComplete(task);
    else if (swipeOffset < -64) {
      if (task.archived) onDelete(task);
      else onArchive(task);
    }
    touchStartXRef.current = null;
    setSwipeOffset(0);
  };

  return (
    <div
      ref={setNodeRef}
      style={style}
      className={`group rounded-2xl border transition-all ${
        isSelected
          ? "border-orange-500 bg-orange-500/10"
          : isOverdue
            ? "border-rose-500/40 bg-[#161925]"
            : "border-white/10 bg-[#161925] hover:border-white/20"
      }`}
    >
      <div
        onTouchStart={handleTouchStart}
        onTouchMove={handleTouchMove}
        onTouchEnd={handleTouchEnd}
        style={{
          transform:
            swipeOffset !== 0 ? `translateX(${swipeOffset}px)` : undefined,
        }}
        className="flex items-start gap-2.5 p-3.5 sm:p-4 transition-transform"
      >
        {canReorder && !bulkMode && (
          <button
            type="button"
            aria-label="Drag to reorder"
            {...attributes}
            {...listeners}
            className="mt-1 hidden sm:inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-500 hover:bg-white/5 hover:text-slate-300 cursor-grab active:cursor-grabbing"
          >
            <GripVertical className="h-4 w-4" />
          </button>
        )}

        {bulkMode && (
          <button
            type="button"
            onClick={() => onToggleSelect(task.id)}
            aria-label={isSelected ? "Deselect task" : "Select task"}
            className="mt-0.5 inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-orange-400 hover:bg-orange-500/10"
          >
            {isSelected ? (
              <CheckSquare className="h-5 w-5" />
            ) : (
              <Square className="h-5 w-5 text-slate-500" />
            )}
          </button>
        )}

        <button
          type="button"
          onClick={() => onToggleComplete(task)}
          aria-label={task.completed ? "Mark incomplete" : "Mark complete"}
          className={`mt-0.5 inline-flex min-h-9 min-w-9 shrink-0 items-center justify-center rounded-full border transition ${
            task.completed
              ? "border-emerald-500 bg-emerald-500 text-white"
              : "border-orange-500/50 hover:border-orange-400 hover:bg-orange-500/10"
          }`}
        >
          {task.completed && <Check className="h-4 w-4" />}
        </button>

        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            {editingTitle ? (
              <input
                type="text"
                value={titleDraft}
                autoFocus
                onChange={(e) => setTitleDraft(e.target.value)}
                onBlur={() => {
                  setEditingTitle(false);
                  const trimmed = titleDraft.trim();
                  if (trimmed && trimmed !== task.title) {
                    onUpdateField(task.id, { title: trimmed });
                  } else {
                    setTitleDraft(task.title);
                  }
                }}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.currentTarget.blur();
                  else if (e.key === "Escape") {
                    setTitleDraft(task.title);
                    setEditingTitle(false);
                  }
                }}
                className="w-full rounded-lg border border-orange-500 bg-[#0d0f17] px-2 py-1 text-sm font-medium text-white outline-none"
              />
            ) : (
              <button
                type="button"
                onDoubleClick={() => {
                  setTitleDraft(task.title);
                  setEditingTitle(true);
                }}
                onClick={() => onToggleExpand(task.id)}
                className={`text-left text-sm sm:text-base font-medium leading-snug ${
                  task.completed
                    ? "line-through text-slate-500"
                    : "text-slate-100"
                }`}
              >
                {task.title}
              </button>
            )}
          </div>

          <div className="mt-2 flex flex-wrap items-center gap-1.5 text-xs">
            <span
              className={`inline-flex items-center rounded-full border px-2 py-0.5 font-semibold uppercase tracking-wide text-[11px] ${PRIORITY_BADGE[priority]}`}
            >
              {priority}
            </span>

            {task.project && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 border border-orange-500/25 px-2.5 py-0.5 font-medium text-orange-300 text-[11px]">
                #{task.project}
              </span>
            )}

            {task.dueDate && (
              <span
                className={`inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium text-[11px] ${
                  isOverdue
                    ? "bg-rose-500/15 text-rose-300 border border-rose-500/30"
                    : "bg-white/5 text-slate-300 border border-white/10"
                }`}
              >
                <Calendar className="h-3 w-3 text-slate-400" />
                {formatDateLabel(task.dueDate, todayISO)}
              </span>
            )}

            <span className="inline-flex items-center gap-1 rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-slate-300 text-[11px]">
              <Clock className="h-3 w-3 text-slate-400" />
              {task.estimatedMinutes}m
              {task.timeSpentSeconds > 0 && (
                <span className="text-emerald-400">
                  ({formatDurationShort(task.timeSpentSeconds)})
                </span>
              )}
            </span>

            {recurrence !== "none" && (
              <span className="inline-flex items-center gap-1 rounded-full bg-orange-500/15 border border-orange-500/25 px-2.5 py-0.5 text-orange-300 text-[11px]">
                <Repeat className="h-3 w-3" />
                {recurrence}
              </span>
            )}

            {task.subtasks.length > 0 && (
              <span className="inline-flex items-center gap-1 rounded-full bg-white/5 border border-white/10 px-2.5 py-0.5 text-slate-300 text-[11px]">
                <ListTodo className="h-3 w-3 text-slate-400" />
                {completedSubtasks}/{task.subtasks.length}
              </span>
            )}
          </div>
        </div>

        <div className="flex shrink-0 items-center gap-1.5">
          {!task.archived && (
            <Link
              href={`/focus/${task.id}`}
              aria-label={`Focus on ${task.title}`}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white shadow-md shadow-orange-500/20 hover:bg-orange-400 transition"
            >
              <Play className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">Focus</span>
            </Link>
          )}

          {canReorder && (
            <div className="hidden md:flex items-center gap-0.5">
              <button
                type="button"
                disabled={isFirst}
                onClick={() => onMoveByOffset(task.id, -1)}
                aria-label="Move task up"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-25"
              >
                <ArrowUp className="h-4 w-4" />
              </button>
              <button
                type="button"
                disabled={isLast}
                onClick={() => onMoveByOffset(task.id, 1)}
                aria-label="Move task down"
                className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white disabled:opacity-25"
              >
                <ArrowDown className="h-4 w-4" />
              </button>
            </div>
          )}

          <button
            type="button"
            onClick={() => onToggleExpand(task.id)}
            aria-label={isExpanded ? "Collapse details" : "Expand details"}
            className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-lg text-slate-400 hover:bg-white/5 hover:text-white"
          >
            {isExpanded ? (
              <ChevronDown className="h-4 w-4" />
            ) : (
              <ChevronRight className="h-4 w-4" />
            )}
          </button>
        </div>
      </div>

      {isExpanded && (
        <div className="border-t border-white/10 px-4 py-3.5 space-y-3 text-sm bg-[#121420]/60 rounded-b-2xl">
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
            <label className="flex flex-col gap-1 text-xs text-slate-400">
              Priority
              <select
                value={priority}
                onChange={(e) =>
                  onUpdateField(task.id, {
                    priority: e.target.value as PriorityOption,
                  })
                }
                className="min-h-9.5 rounded-xl border border-white/10 bg-[#0d0f17] px-2.5 text-sm text-slate-100 outline-none focus:border-orange-500"
              >
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
              </select>
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-400">
              Due Date
              <input
                type="date"
                value={task.dueDate ?? ""}
                onChange={(e) =>
                  onUpdateField(task.id, {
                    dueDate: e.target.value || null,
                  })
                }
                className="min-h-9.5 rounded-xl border border-white/10 bg-[#0d0f17] px-2.5 text-sm text-slate-100 outline-none focus:border-orange-500"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-400">
              Estimate (mins)
              <input
                type="number"
                min={5}
                max={480}
                step={5}
                value={task.estimatedMinutes}
                onChange={(e) =>
                  onUpdateField(task.id, {
                    estimatedMinutes: Math.max(
                      5,
                      Number(e.target.value) || 25
                    ),
                  })
                }
                className="min-h-9.5 rounded-xl border border-white/10 bg-[#0d0f17] px-2.5 text-sm text-slate-100 outline-none focus:border-orange-500"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-400">
              Recurrence
              <select
                value={recurrence}
                onChange={(e) =>
                  onUpdateField(task.id, {
                    recurrence: e.target.value as RecurrenceOption,
                  })
                }
                className="min-h-9.5 rounded-xl border border-white/10 bg-[#0d0f17] px-2.5 text-sm text-slate-100 outline-none focus:border-orange-500"
              >
                <option value="none">None</option>
                <option value="daily">Daily</option>
                <option value="weekly">Weekly</option>
              </select>
            </label>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
            <label className="flex flex-col gap-1 text-xs text-slate-400">
              Project Tag
              <input
                type="text"
                defaultValue={task.project ?? ""}
                placeholder="e.g. work, study"
                onBlur={(e) => {
                  const val = e.target.value.trim() || null;
                  if (val !== task.project)
                    onUpdateField(task.id, { project: val });
                }}
                className="min-h-9.5 rounded-xl border border-white/10 bg-[#0d0f17] px-2.5 text-sm text-slate-100 outline-none focus:border-orange-500"
              />
            </label>

            <label className="flex flex-col gap-1 text-xs text-slate-400">
              Notes
              <input
                type="text"
                defaultValue={task.notes ?? ""}
                placeholder="Optional details..."
                onBlur={(e) => {
                  const val = e.target.value.trim();
                  if (val !== task.notes)
                    onUpdateField(task.id, { notes: val });
                }}
                className="min-h-9.5 rounded-xl border border-white/10 bg-[#0d0f17] px-2.5 text-sm text-slate-100 outline-none focus:border-orange-500"
              />
            </label>
          </div>

          <div className="space-y-2 pt-1">
            <div className="text-xs font-semibold uppercase tracking-wide text-slate-400">
              Subtasks
            </div>
            {task.subtasks.map((sub) => (
              <div
                key={sub.id}
                className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-1.5"
              >
                <button
                  type="button"
                  onClick={() =>
                    onToggleSubtask(task.id, sub.id, !sub.completed)
                  }
                  className="flex min-w-0 flex-1 items-center gap-2 text-left"
                >
                  <span
                    className={`inline-flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                      sub.completed
                        ? "border-emerald-500 bg-emerald-500 text-white"
                        : "border-slate-500"
                    }`}
                  >
                    {sub.completed && <Check className="h-3 w-3" />}
                  </span>
                  <span
                    className={`truncate text-sm ${
                      sub.completed ? "line-through text-slate-500" : "text-slate-200"
                    }`}
                  >
                    {sub.title}
                  </span>
                </button>
                <div className="flex items-center gap-1">
                  <button
                    type="button"
                    onClick={() => onPromoteSubtask(task.id, sub.id, true)}
                    className="rounded-lg px-2 py-1 text-xs text-orange-400 hover:bg-orange-500/10"
                  >
                    Promote
                  </button>
                  <button
                    type="button"
                    aria-label="Delete subtask"
                    onClick={() => onDeleteSubtask(task.id, sub.id)}
                    className="rounded-lg p-1 text-slate-400 hover:text-rose-400"
                  >
                    <Trash2 className="h-3.5 w-3.5" />
                  </button>
                </div>
              </div>
            ))}

            <form
              onSubmit={(e) => {
                e.preventDefault();
                const trimmed = newSubtaskTitle.trim();
                if (!trimmed) return;
                onAddSubtask(task.id, trimmed);
                setNewSubtaskTitle("");
              }}
              className="flex gap-2"
            >
              <input
                type="text"
                value={newSubtaskTitle}
                onChange={(e) => setNewSubtaskTitle(e.target.value)}
                placeholder="Add a subtask..."
                className="min-h-9 flex-1 rounded-xl border border-white/10 bg-[#0d0f17] px-3 text-sm text-slate-100 outline-none focus:border-orange-500"
              />
              <button
                type="submit"
                className="min-h-9 rounded-xl bg-white/10 px-3 text-xs font-semibold text-white hover:bg-white/15"
              >
                Add
              </button>
            </form>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-white/10">
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => onDuplicate(task)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-slate-200 hover:bg-white/10"
              >
                <Copy className="h-3.5 w-3.5" />
                Duplicate
              </button>

              {task.archived ? (
                <button
                  type="button"
                  onClick={() => onRestore(task)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-emerald-500/30 bg-emerald-500/10 px-3 text-xs font-medium text-emerald-300 hover:bg-emerald-500/20"
                >
                  <ArchiveRestore className="h-3.5 w-3.5" />
                  Restore
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => onArchive(task)}
                  className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-white/5 px-3 text-xs font-medium text-slate-200 hover:bg-white/10"
                >
                  <Archive className="h-3.5 w-3.5" />
                  Archive
                </button>
              )}
            </div>

            <button
              type="button"
              onClick={() => onDelete(task)}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-500/15 px-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
            >
              <Trash2 className="h-3.5 w-3.5" />
              Delete Permanently
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

export default function TaskBoard({
  initialTasks,
  isGuest,
  userName,
}: TaskBoardProps) {
  const guestStore = useGuestStore();
  const [isPending, startTransition] = useTransition();

  const [todayISO] = useState(() => toLocalISODate());
  const isClient = useSyncExternalStore(
    subscribeNoop,
    () => true,
    () => false
  );
  const locationSearch = useSyncExternalStore(
    subscribeLocation,
    getSearchSnapshot,
    getSearchServerSnapshot
  );

  const [viewMode, setViewMode] = useState<ViewMode>("LIST");
  const [tab, setTab] = useState<TabFilter>("TODAY");
  const [searchQuery, setSearchQuery] = useState("");
  const [projectFilter, setProjectFilter] = useState<string>("ALL");
  const [priorityFilter, setPriorityFilter] = useState<"ALL" | PriorityOption>(
    "ALL"
  );
  const [quickText, setQuickText] = useState("");
  const [expandedIds, setExpandedIds] = useState<Record<string, boolean>>({});
  const [showShortcuts, setShowShortcuts] = useState(false);
  const [showCommandPalette, setShowCommandPalette] = useState(false);
  const [commandQuery, setCommandQuery] = useState("");
  const [showMobileAdd, setShowMobileAdd] = useState(false);

  const [plannedIds, setPlannedIds] = useState<Record<string, boolean>>({});
  const [availableHours, setAvailableHours] = useState<number>(4);

  const [bulkMode, setBulkMode] = useState(false);
  const [selectedIds, setSelectedIds] = useState<Record<string, boolean>>({});
  const [bulkDate, setBulkDate] = useState(todayISO);

  const [errorToast, setErrorToast] = useState<string | null>(null);
  const [infoToast, setInfoToast] = useState<string | null>(null);
  const [undoToast, setUndoToast] = useState<UndoToastState | null>(null);
  const undoTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const pendingCommitRef = useRef<(() => void) | null>(null);
  const toastSeqRef = useRef(0);
  const mergedOnceRef = useRef(false);

  const [showSignOutModal, setShowSignOutModal] = useState(false);
  const [shareDismissed, setShareDismissed] = useState(false);

  const quickInputRef = useRef<HTMLInputElement | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);

  const shareImportPrompt = useMemo<
    Array<{
      title?: string;
      priority?: string;
      project?: string | null;
      dueDate?: string | null;
      estimatedMinutes?: number;
      recurrence?: string;
      tags?: string[];
    }> | null
  >(() => {
    if (shareDismissed || !locationSearch) return null;
    const shareParam = new URLSearchParams(locationSearch).get("share");
    if (!shareParam) return null;
    try {
      let jsonStr = decompressFromEncodedURIComponent(shareParam);
      if (!jsonStr) jsonStr = decodeURIComponent(escape(atob(shareParam)));
      const parsed = JSON.parse(jsonStr);
      return Array.isArray(parsed) && parsed.length > 0 ? parsed : null;
    } catch {
      return null;
    }
  }, [locationSearch, shareDismissed]);

  const baseTasks: TaskItem[] = useMemo(() => {
    if (isGuest) {
      return isClient ? guestStore.tasks : [];
    }
    return initialTasks;
  }, [isGuest, isClient, guestStore.tasks, initialTasks]);

  const [optimisticTasks, addOptimisticAction] = useOptimistic(
    baseTasks,
    (
      state: TaskItem[],
      action:
        | { type: "toggle"; id: string; completed: boolean }
        | { type: "delete"; id: string }
        | { type: "archive"; id: string; archived: boolean }
        | { type: "reorder"; orderedIds: string[] }
    ) => {
      switch (action.type) {
        case "toggle":
          return state.map((t) =>
            t.id === action.id ? { ...t, completed: action.completed } : t
          );
        case "delete":
          return state.filter((t) => t.id !== action.id);
        case "archive":
          return state.map((t) =>
            t.id === action.id ? { ...t, archived: action.archived } : t
          );
        case "reorder": {
          const map = new Map(state.map((t) => [t.id, t]));
          const ordered: TaskItem[] = [];
          action.orderedIds.forEach((id, idx) => {
            const item = map.get(id);
            if (item) {
              ordered.push({ ...item, order: idx });
              map.delete(id);
            }
          });
          return [...ordered, ...Array.from(map.values())];
        }
        default:
          return state;
      }
    }
  );

  const showError = useCallback((msg: string) => {
    setErrorToast(msg);
    setTimeout(() => setErrorToast(null), 4000);
  }, []);

  const showInfo = useCallback((msg: string) => {
    setInfoToast(msg);
    setTimeout(() => setInfoToast(null), 3000);
  }, []);

  useEffect(() => {
    if (
      mergedOnceRef.current ||
      isGuest ||
      !isClient ||
      guestStore.tasks.length === 0
    ) {
      return;
    }
    mergedOnceRef.current = true;
    const toImport = guestStore.tasks;
    startTransition(async () => {
      const res = await importTasks(toImport);
      if (res && "imported" in res) {
        useGuestStore.setState({ tasks: [] });
        showInfo(`Merged ${res.imported} guest task(s) into your account.`);
      }
    });
  }, [isGuest, isClient, guestStore.tasks, showInfo]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isTyping =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        target?.isContentEditable;

      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setShowCommandPalette((prev) => !prev);
        setCommandQuery("");
        return;
      }

      if (e.key === "Escape") {
        setShowCommandPalette(false);
        setShowShortcuts(false);
        setShowMobileAdd(false);
        return;
      }

      if (isTyping) return;

      if (e.key === "/") {
        e.preventDefault();
        searchInputRef.current?.focus();
      } else if (e.key === "?") {
        e.preventDefault();
        setShowShortcuts((prev) => !prev);
      } else if (e.key.toLowerCase() === "n") {
        e.preventDefault();
        quickInputRef.current?.focus();
      }
    };

    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const scheduleUndoableAction = useCallback(
    (message: string, commitFn: () => void, onUndo?: () => void) => {
      if (undoTimerRef.current) {
        clearTimeout(undoTimerRef.current);
        pendingCommitRef.current?.();
      }
      pendingCommitRef.current = commitFn;
      toastSeqRef.current += 1;
      const toastId = toastSeqRef.current;

      setUndoToast({
        id: toastId,
        message,
        onUndo: () => {
          if (undoTimerRef.current) clearTimeout(undoTimerRef.current);
          pendingCommitRef.current = null;
          setUndoToast(null);
          onUndo?.();
        },
      });

      undoTimerRef.current = setTimeout(() => {
        pendingCommitRef.current?.();
        pendingCommitRef.current = null;
        setUndoToast(null);
      }, 5000);
    },
    []
  );

  const projects = useMemo(() => {
    const set = new Set<string>();
    optimisticTasks.forEach((t) => {
      if (t.project && !t.archived) set.add(t.project);
    });
    return Array.from(set).sort();
  }, [optimisticTasks]);

  const activeTasks = useMemo(
    () => optimisticTasks.filter((t) => !t.archived),
    [optimisticTasks]
  );

  const archivedTasks = useMemo(
    () => optimisticTasks.filter((t) => t.archived),
    [optimisticTasks]
  );

  const todayFocusMinutes = useMemo(() => {
    let totalSeconds = 0;
    activeTasks.forEach((t) => {
      (t.sessions ?? []).forEach((s) => {
        const d =
          s.createdAt instanceof Date
            ? toLocalISODate(s.createdAt)
            : toLocalISODate(new Date(s.createdAt));
        if (d === todayISO) totalSeconds += s.durationSeconds;
      });
    });
    return Math.floor(totalSeconds / 60);
  }, [activeTasks, todayISO]);

  const todayGoalMinutes = 45;
  const todayGoalPct = Math.min(
    100,
    Math.round((todayFocusMinutes / todayGoalMinutes) * 100)
  );

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return activeTasks
      .filter((t) => {
        if (tab === "TODAY") {
          if (t.completed) return false;
          if (t.dueDate && t.dueDate > todayISO) return false;
        } else if (tab === "UPCOMING") {
          if (t.completed) return false;
          if (!t.dueDate || t.dueDate <= todayISO) return false;
        } else if (tab === "COMPLETED") {
          if (!t.completed) return false;
        }
        if (projectFilter !== "ALL" && t.project !== projectFilter) return false;
        if (
          priorityFilter !== "ALL" &&
          normalizePriority(t.priority) !== priorityFilter
        ) {
          return false;
        }
        if (q) {
          const inTitle = t.title.toLowerCase().includes(q);
          const inProj = (t.project ?? "").toLowerCase().includes(q);
          const inNotes = t.notes.toLowerCase().includes(q);
          if (!inTitle && !inProj && !inNotes) return false;
        }
        return true;
      })
      .sort((a, b) => a.order - b.order);
  }, [activeTasks, tab, todayISO, projectFilter, priorityFilter, searchQuery]);

  const canReorder =
    viewMode === "LIST" &&
    !searchQuery.trim() &&
    projectFilter === "ALL" &&
    priorityFilter === "ALL";

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 6 } }),
    useSensor(TouchSensor, {
      activationConstraint: { delay: 180, tolerance: 5 },
    }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates })
  );

  const handleQuickAdd = (e: React.FormEvent) => {
    e.preventDefault();
    const raw = quickText.trim();
    if (!raw) return;

    const parsed = parseQuickAdd(raw);
    const defaultDue = parsed.dueDate ?? (tab === "TODAY" ? todayISO : null);
    const estMins = extractMinutesFromText(raw);

    if (isGuest) {
      guestStore.addTask({
        title: parsed.title,
        priority: parsed.priority,
        project: parsed.project,
        dueDate: defaultDue,
        tags: parsed.tags,
        recurrence: parsed.recurrence,
        estimatedMinutes: estMins,
      });
      setQuickText("");
      setShowMobileAdd(false);
      return;
    }

    setQuickText("");
    setShowMobileAdd(false);
    startTransition(async () => {
      const res = await createTask({
        title: parsed.title,
        priority: parsed.priority,
        project: parsed.project,
        dueDate: defaultDue,
        tags: parsed.tags,
        recurrence: parsed.recurrence,
        estimatedMinutes: estMins,
      });
      if (res && "error" in res && res.error) showError(res.error);
    });
  };

  const handleToggleComplete = (task: TaskItem) => {
    const next = !task.completed;
    if (isGuest) {
      guestStore.toggleTask(task.id, next, todayISO);
      return;
    }
    startTransition(async () => {
      addOptimisticAction({ type: "toggle", id: task.id, completed: next });
      const res = await toggleTask(task.id, next, todayISO);
      if (res && "error" in res && res.error) showError(res.error);
    });
  };

  const handleArchiveTask = (task: TaskItem) => {
    if (isGuest) {
      guestStore.archiveTask(task.id, true);
      scheduleUndoableAction(
        `Archived "${task.title}"`,
        () => {},
        () => guestStore.archiveTask(task.id, false)
      );
      return;
    }
    startTransition(() => {
      addOptimisticAction({ type: "archive", id: task.id, archived: true });
    });
    scheduleUndoableAction(
      `Archived "${task.title}"`,
      () => {
        startTransition(async () => {
          const res = await archiveTask(task.id, true);
          if (res && "error" in res && res.error) showError(res.error);
        });
      },
      () => {
        startTransition(() => {
          addOptimisticAction({
            type: "archive",
            id: task.id,
            archived: false,
          });
        });
      }
    );
  };

  const handleRestoreTask = (task: TaskItem) => {
    if (isGuest) {
      guestStore.archiveTask(task.id, false);
      return;
    }
    startTransition(async () => {
      addOptimisticAction({ type: "archive", id: task.id, archived: false });
      const res = await archiveTask(task.id, false);
      if (res && "error" in res && res.error) showError(res.error);
    });
  };

  const handleDeleteTask = (task: TaskItem) => {
    if (isGuest) {
      const snapshot = guestStore.tasks.find((t) => t.id === task.id);
      guestStore.deleteTask(task.id);
      if (snapshot) {
        scheduleUndoableAction(
          `Deleted "${task.title}"`,
          () => {},
          () => {
            guestStore.addTask({
              title: snapshot.title,
              priority: normalizePriority(snapshot.priority),
              project: snapshot.project,
              dueDate: snapshot.dueDate,
              tags: snapshot.tags,
              recurrence: normalizeRecurrence(snapshot.recurrence),
              estimatedMinutes: snapshot.estimatedMinutes,
            });
          }
        );
      }
      return;
    }

    startTransition(() => {
      addOptimisticAction({ type: "delete", id: task.id });
    });
    scheduleUndoableAction(`Deleted "${task.title}"`, () => {
      startTransition(async () => {
        const res = await deleteTask(task.id);
        if (res && "error" in res && res.error) showError(res.error);
      });
    });
  };

  const handleClearCompleted = () => {
    if (isGuest) {
      guestStore.clearCompletedTasks();
      showInfo("Completed tasks moved to Archive.");
      return;
    }
    startTransition(async () => {
      const res = await clearCompletedTasks();
      if (res && "error" in res && res.error) showError(res.error);
      else showInfo("Completed tasks moved to Archive.");
    });
  };

  const handleUpdateField = (
    id: string,
    data: {
      title?: string;
      notes?: string;
      priority?: PriorityOption;
      dueDate?: string | null;
      project?: string | null;
      estimatedMinutes?: number;
      recurrence?: RecurrenceOption;
    }
  ) => {
    if (isGuest) {
      guestStore.updateTask(id, data);
      return;
    }
    startTransition(async () => {
      const res = await updateTask(id, data);
      if (res && "error" in res && res.error) showError(res.error);
    });
  };

  const handleDuplicate = (task: TaskItem) => {
    if (isGuest) {
      guestStore.duplicateTask(task.id);
      return;
    }
    startTransition(async () => {
      const res = await duplicateTask(task.id);
      if (res && "error" in res && res.error) showError(res.error);
    });
  };

  const handleDragEnd = (event: DragEndEvent) => {
    const { active, over } = event;
    if (!over || active.id === over.id) return;
    const oldIndex = filteredTasks.findIndex((t) => t.id === active.id);
    const newIndex = filteredTasks.findIndex((t) => t.id === over.id);
    if (oldIndex === -1 || newIndex === -1) return;
    const reordered = arrayMove(filteredTasks, oldIndex, newIndex).map(
      (t) => t.id
    );

    if (isGuest) {
      guestStore.reorderTasks(reordered);
      return;
    }
    startTransition(async () => {
      addOptimisticAction({ type: "reorder", orderedIds: reordered });
      const res = await reorderTasks(reordered);
      if (res && "error" in res && res.error) showError(res.error);
    });
  };

  const handleMoveByOffset = (id: string, delta: -1 | 1) => {
    const idx = filteredTasks.findIndex((t) => t.id === id);
    const target = idx + delta;
    if (idx === -1 || target < 0 || target >= filteredTasks.length) return;
    const reordered = arrayMove(filteredTasks, idx, target).map((t) => t.id);

    if (isGuest) {
      guestStore.reorderTasks(reordered);
      return;
    }
    startTransition(async () => {
      addOptimisticAction({ type: "reorder", orderedIds: reordered });
      const res = await reorderTasks(reordered);
      if (res && "error" in res && res.error) showError(res.error);
    });
  };

  const selectedIdList = useMemo(
    () => Object.keys(selectedIds).filter((id) => selectedIds[id]),
    [selectedIds]
  );

  const handleBulkComplete = () => {
    if (selectedIdList.length === 0) return;
    if (isGuest) {
      guestStore.bulkCompleteTasks(selectedIdList);
      setSelectedIds({});
      setBulkMode(false);
      return;
    }
    startTransition(async () => {
      const res = await bulkCompleteTasks(selectedIdList);
      if (res && "error" in res && res.error) showError(res.error);
      setSelectedIds({});
      setBulkMode(false);
    });
  };

  const handleBulkArchive = () => {
    if (selectedIdList.length === 0) return;
    if (isGuest) {
      guestStore.bulkArchiveTasks(selectedIdList);
      setSelectedIds({});
      setBulkMode(false);
      return;
    }
    startTransition(async () => {
      const res = await bulkArchiveTasks(selectedIdList);
      if (res && "error" in res && res.error) showError(res.error);
      setSelectedIds({});
      setBulkMode(false);
    });
  };

  const handleBulkReschedule = (dateStr: string | null) => {
    if (selectedIdList.length === 0) return;
    if (isGuest) {
      guestStore.bulkRescheduleTasks(selectedIdList, dateStr);
      setSelectedIds({});
      setBulkMode(false);
      return;
    }
    startTransition(async () => {
      const res = await bulkRescheduleTasks(selectedIdList, dateStr);
      if (res && "error" in res && res.error) showError(res.error);
      setSelectedIds({});
      setBulkMode(false);
    });
  };

  const escapeCsvCell = (value: string | number | null | undefined): string => {
    const raw = String(value ?? "");
    const safe = /^[=+\-@\t\r]/.test(raw) ? `'${raw}` : raw;
    return `"${safe.replace(/"/g, '""')}"`;
  };

  const handleExportCSV = () => {
    const headers = [
      "Title",
      "Status",
      "Priority",
      "Project",
      "Due Date",
      "Estimated Minutes",
      "Time Spent Seconds",
      "Recurrence",
    ];
    const rows = activeTasks.map((t) =>
      [
        escapeCsvCell(t.title),
        escapeCsvCell(t.completed ? "Done" : "Open"),
        escapeCsvCell(t.priority),
        escapeCsvCell(t.project ?? ""),
        escapeCsvCell(t.dueDate ?? ""),
        escapeCsvCell(t.estimatedMinutes),
        escapeCsvCell(t.timeSpentSeconds),
        escapeCsvCell(t.recurrence),
      ].join(",")
    );
    const blob = new Blob([[headers.join(","), ...rows].join("\n")], {
      type: "text/csv;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `focustodo-${todayISO}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleExportMarkdown = () => {
    const lines = [
      `# FocusToDo Tasks (${todayISO})`,
      "",
      ...activeTasks.map((t) => {
        const box = t.completed ? "[x]" : "[ ]";
        const meta = [
          t.priority,
          t.project ? `#${t.project}` : null,
          t.dueDate ? `due:${t.dueDate}` : null,
          `~${t.estimatedMinutes}m`,
        ]
          .filter(Boolean)
          .join(" · ");
        return `- ${box} **${t.title}** (${meta})`;
      }),
    ];
    const blob = new Blob([lines.join("\n")], {
      type: "text/markdown;charset=utf-8;",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `focustodo-${todayISO}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyShareLink = async () => {
    const payload = activeTasks.slice(0, 40).map((t) => ({
      title: t.title,
      priority: normalizePriority(t.priority),
      project: t.project,
      dueDate: t.dueDate,
      estimatedMinutes: t.estimatedMinutes,
      recurrence: normalizeRecurrence(t.recurrence),
      tags: t.tags,
    }));
    const encoded = compressToEncodedURIComponent(JSON.stringify(payload));
    const url = `${window.location.origin}/?share=${encoded}`;
    try {
      await navigator.clipboard.writeText(url);
      showInfo("Compressed share link copied to clipboard!");
    } catch {
      showError("Failed to copy share link.");
    }
  };

  const clearShareUrl = () => {
    setShareDismissed(true);
    window.history.replaceState({}, "", "/");
    window.dispatchEvent(new Event("focustodo-location-change"));
  };

  const handleAcceptSharedTasks = () => {
    if (!shareImportPrompt) return;
    if (isGuest) {
      shareImportPrompt.forEach((t) => {
        guestStore.addTask({
          title: t.title || "Shared Task",
          priority: normalizePriority(t.priority || "medium"),
          project: t.project ?? null,
          dueDate: t.dueDate ?? null,
          tags: Array.isArray(t.tags) ? t.tags : [],
          recurrence: normalizeRecurrence(t.recurrence || "none"),
          estimatedMinutes: t.estimatedMinutes || 25,
        });
      });
      clearShareUrl();
      showInfo("Shared tasks imported!");
      return;
    }

    startTransition(async () => {
      for (const t of shareImportPrompt) {
        const res = await createTask({
          title: t.title || "Shared Task",
          priority: normalizePriority(t.priority || "medium"),
          project: t.project ?? null,
          dueDate: t.dueDate ?? null,
          tags: Array.isArray(t.tags) ? t.tags : [],
          recurrence: normalizeRecurrence(t.recurrence || "none"),
          estimatedMinutes: t.estimatedMinutes || 25,
        });
        if (res && "error" in res && res.error) {
          showError(res.error);
          return;
        }
      }
      clearShareUrl();
      showInfo("Shared tasks imported!");
    });
  };

  const plannedTasks = useMemo(
    () => activeTasks.filter((t) => !t.completed && plannedIds[t.id]),
    [activeTasks, plannedIds]
  );
  const plannedTotalMinutes = useMemo(
    () => plannedTasks.reduce((acc, t) => acc + t.estimatedMinutes, 0),
    [plannedTasks]
  );
  const availableMinutes = availableHours * 60;

  const sevenDays = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysISO(todayISO, i)),
    [todayISO]
  );

  const eisenhower = useMemo(() => {
    const open = activeTasks.filter((t) => !t.completed);
    const isUrgent = (t: TaskItem) =>
      Boolean(t.dueDate && t.dueDate <= addDaysISO(todayISO, 1));
    return {
      doFirst: open.filter(
        (t) => normalizePriority(t.priority) === "high" && isUrgent(t)
      ),
      schedule: open.filter(
        (t) => normalizePriority(t.priority) === "high" && !isUrgent(t)
      ),
      delegate: open.filter(
        (t) => normalizePriority(t.priority) !== "high" && isUrgent(t)
      ),
      eliminate: open.filter(
        (t) => normalizePriority(t.priority) !== "high" && !isUrgent(t)
      ),
    };
  }, [activeTasks, todayISO]);

  const commandMatches = useMemo(() => {
    const q = commandQuery.trim().toLowerCase();
    if (!q) return activeTasks.slice(0, 6);
    return activeTasks
      .filter(
        (t) =>
          t.title.toLowerCase().includes(q) ||
          (t.project ?? "").toLowerCase().includes(q)
      )
      .slice(0, 8);
  }, [activeTasks, commandQuery]);

  const completedCount = activeTasks.filter((t) => t.completed).length;
  const openCount = activeTasks.length - completedCount;

  return (
    <div className="min-h-screen bg-[#0d0f17] text-slate-100">
      <div className="mx-auto max-w-6xl px-4 py-5 sm:px-6 pb-24">
        {/* Top Navbar */}
        <header className="flex flex-wrap items-center justify-between gap-3 mb-6 pb-4 border-b border-white/10">
          <div className="flex items-center gap-3">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-orange-500 text-white shadow-lg shadow-orange-500/25">
              <Timer className="h-5 w-5" />
            </div>
            <h1 className="text-lg font-bold tracking-tight text-white">
              FocusToDo
            </h1>
            <span className="inline-flex items-center gap-1.5 rounded-full border border-white/10 bg-[#161925] px-2.5 py-1 text-xs font-medium text-slate-300">
              <span className="h-1.5 w-1.5 rounded-full bg-orange-500" />
              {isGuest ? "Guest Mode" : userName || "Account"}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                setShowCommandPalette(true);
                setCommandQuery("");
              }}
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-[#161925] px-3 text-xs font-medium text-slate-200 hover:bg-white/5 transition"
            >
              <Command className="h-3.5 w-3.5 text-slate-400" />
              <span className="hidden sm:inline">Palette</span>
              <kbd className="hidden md:inline rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                Ctrl+K
              </kbd>
            </button>

            <Link
              href="/stats"
              className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-[#161925] px-3 text-xs font-medium text-slate-200 hover:bg-white/5 transition"
            >
              <BarChart3 className="h-3.5 w-3.5 text-orange-400" />
              <span>Stats</span>
            </Link>

            <button
              type="button"
              onClick={() => setShowShortcuts(true)}
              aria-label="Keyboard shortcuts"
              className="inline-flex min-h-9 min-w-9 items-center justify-center rounded-xl border border-white/10 bg-[#161925] text-slate-300 hover:bg-white/5 transition"
            >
              <Keyboard className="h-4 w-4" />
            </button>

            {isGuest ? (
              <Link
                href="/login"
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-orange-500 px-3.5 text-xs font-semibold text-white shadow-md shadow-orange-500/20 hover:bg-orange-400 transition"
              >
                <LogIn className="h-3.5 w-3.5" />
                Sign In / Sync
              </Link>
            ) : (
              <button
                type="button"
                onClick={() => setShowSignOutModal(true)}
                className="inline-flex min-h-9 items-center gap-1.5 rounded-xl border border-white/10 bg-[#161925] px-3 text-xs font-medium text-slate-200 hover:bg-white/5 transition"
              >
                <LogOut className="h-3.5 w-3.5" />
                Sign Out
              </button>
            )}
          </div>
        </header>

        {shareImportPrompt && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-orange-500/40 bg-orange-500/10 p-4">
            <div className="text-sm text-slate-100">
              <strong>Shared task list detected:</strong>{" "}
              {shareImportPrompt.length} task(s) ready to import.
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={handleAcceptSharedTasks}
                className="rounded-xl bg-orange-500 px-3 py-1.5 text-xs font-semibold text-white hover:bg-orange-400"
              >
                Import Tasks
              </button>
              <button
                type="button"
                onClick={clearShareUrl}
                className="rounded-xl border border-white/20 px-3 py-1.5 text-xs font-medium text-slate-200"
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {/* Quick-Add Bar */}
        <form onSubmit={handleQuickAdd} className="mb-5">
          <div className="flex flex-col sm:flex-row items-stretch sm:items-center gap-2 rounded-2xl border border-orange-500/40 focus-within:border-orange-500 bg-[#161925] p-1.5 shadow-lg shadow-black/20">
            <div className="relative flex-1 flex items-center">
              <Sparkles className="pointer-events-none ml-3 h-4 w-4 shrink-0 text-orange-400" />
              <input
                ref={quickInputRef}
                type="text"
                value={quickText}
                onChange={(e) => setQuickText(e.target.value)}
                placeholder='Quick add: "Finish report #work !high next friday 45m daily"'
                className="min-h-10 w-full bg-transparent px-3 text-sm text-slate-100 placeholder:text-slate-500 outline-none"
              />
              <div className="hidden md:flex items-center gap-2.5 pr-3 text-slate-500">
                <Flag className="h-3.5 w-3.5" />
                <Calendar className="h-3.5 w-3.5" />
                <Tag className="h-3.5 w-3.5" />
                <Clock className="h-3.5 w-3.5" />
              </div>
            </div>
            <button
              type="submit"
              disabled={isPending}
              className="inline-flex min-h-10 items-center justify-center gap-1.5 rounded-xl bg-orange-500 px-5 text-sm font-semibold text-white hover:bg-orange-400 disabled:opacity-60 transition"
            >
              <Plus className="h-4 w-4" />
              Add Task
            </button>
          </div>
        </form>

        {/* View Switcher + Export / Bulk Toolbar */}
        <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-1 rounded-2xl border border-white/10 bg-[#161925] p-1">
            {(
              [
                { id: "LIST", label: "List", icon: ListTodo },
                { id: "PLAN", label: "Plan My Day", icon: CheckCircle2 },
                { id: "CALENDAR", label: "7-Day", icon: CalendarDays },
                { id: "MATRIX", label: "Eisenhower Matrix", icon: LayoutGrid },
                {
                  id: "ARCHIVE",
                  label: `Archive (${archivedTasks.length})`,
                  icon: Archive,
                },
              ] as const
            ).map(({ id, label, icon: Icon }) => (
              <button
                key={id}
                type="button"
                onClick={() => setViewMode(id)}
                className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl px-3 text-xs font-semibold transition ${
                  viewMode === id
                    ? "bg-orange-500/15 text-orange-400 border border-orange-500/30"
                    : "text-slate-400 hover:bg-white/5 hover:text-slate-200"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-1.5">
            <button
              type="button"
              onClick={() => {
                setBulkMode((prev) => !prev);
                setSelectedIds({});
              }}
              className={`inline-flex min-h-9 items-center gap-1.5 rounded-xl border px-3 text-xs font-medium transition ${
                bulkMode
                  ? "border-orange-500 bg-orange-500/15 text-orange-400"
                  : "border-white/10 bg-[#161925] text-slate-300 hover:bg-white/5"
              }`}
            >
              <CheckSquare className="h-3.5 w-3.5" />
              Bulk Select
            </button>

            <button
              type="button"
              onClick={handleExportCSV}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-white/10 bg-[#161925] px-2.5 text-xs font-medium text-slate-300 hover:bg-white/5"
            >
              <Download className="h-3.5 w-3.5" />
              CSV
            </button>

            <button
              type="button"
              onClick={handleExportMarkdown}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-white/10 bg-[#161925] px-2.5 text-xs font-medium text-slate-300 hover:bg-white/5"
            >
              <FileText className="h-3.5 w-3.5" />
              MD
            </button>

            <button
              type="button"
              onClick={handleCopyShareLink}
              className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-white/10 bg-[#161925] px-2.5 text-xs font-medium text-slate-300 hover:bg-white/5"
            >
              <Share2 className="h-3.5 w-3.5" />
              Share
            </button>
          </div>
        </div>

        {bulkMode && (
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-orange-500/40 bg-orange-500/10 p-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="font-semibold text-orange-300">
                {selectedIdList.length} selected
              </span>
              <button
                type="button"
                onClick={() => {
                  const next: Record<string, boolean> = {};
                  filteredTasks.forEach((t) => {
                    next[t.id] = true;
                  });
                  setSelectedIds(next);
                }}
                className="underline hover:text-orange-400"
              >
                Select all visible
              </button>
              <button
                type="button"
                onClick={() => setSelectedIds({})}
                className="underline hover:text-orange-400"
              >
                Clear
              </button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={handleBulkComplete}
                className="rounded-xl bg-emerald-600 px-3 py-1.5 font-semibold text-white hover:bg-emerald-500"
              >
                Complete
              </button>
              <button
                type="button"
                onClick={handleBulkArchive}
                className="rounded-xl bg-white/10 px-3 py-1.5 font-semibold text-white hover:bg-white/20"
              >
                Archive
              </button>
              <input
                type="date"
                value={bulkDate}
                onChange={(e) => setBulkDate(e.target.value)}
                className="rounded-xl border border-white/15 bg-[#0d0f17] px-2 py-1 text-slate-100"
              />
              <button
                type="button"
                onClick={() => handleBulkReschedule(bulkDate)}
                className="rounded-xl bg-orange-500 px-3 py-1.5 font-semibold text-white hover:bg-orange-400"
              >
                Reschedule
              </button>
            </div>
          </div>
        )}

        {/* Main Content + Daily Focus Goal Side Card */}
        <div className="grid grid-cols-1 lg:grid-cols-[1fr_240px] gap-5 items-start">
          <div className="min-w-0">
            {viewMode === "LIST" && (
              <>
                <div className="mb-4 flex flex-col md:flex-row md:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(["TODAY", "UPCOMING", "ALL", "COMPLETED"] as const).map(
                      (t) => (
                        <button
                          key={t}
                          type="button"
                          onClick={() => setTab(t)}
                          className={`min-h-9 rounded-xl px-3.5 text-xs font-semibold transition ${
                            tab === t
                              ? "bg-orange-500 text-white shadow-md shadow-orange-500/20"
                              : "border border-white/10 bg-[#161925] text-slate-300 hover:bg-white/5"
                          }`}
                        >
                          {t === "TODAY"
                            ? "Today"
                            : t === "UPCOMING"
                              ? "Upcoming"
                              : t === "ALL"
                                ? `All (${activeTasks.length})`
                                : `Completed (${completedCount})`}
                        </button>
                      )
                    )}

                    {completedCount > 0 && (
                      <button
                        type="button"
                        onClick={handleClearCompleted}
                        className="inline-flex min-h-9 items-center gap-1 rounded-xl border border-white/10 bg-[#161925] px-3 text-xs font-medium text-slate-400 hover:text-orange-400"
                      >
                        <Archive className="h-3.5 w-3.5" />
                        Archive Completed
                      </button>
                    )}
                  </div>

                  <div className="flex flex-wrap items-center gap-2">
                    <div className="relative flex-1 sm:w-44">
                      <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-slate-400" />
                      <input
                        ref={searchInputRef}
                        type="text"
                        value={searchQuery}
                        onChange={(e) => setSearchQuery(e.target.value)}
                        placeholder="Search (/..."
                        className="min-h-9 w-full rounded-xl border border-white/10 bg-[#161925] pl-8 pr-3 text-xs text-slate-100 placeholder:text-slate-500 outline-none focus:border-orange-500"
                      />
                    </div>

                    <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#161925] px-2">
                      <FolderKanban className="h-3.5 w-3.5 text-slate-400" />
                      <select
                        value={projectFilter}
                        onChange={(e) => setProjectFilter(e.target.value)}
                        aria-label="Filter by project"
                        className="min-h-9 bg-transparent text-xs text-slate-200 outline-none"
                      >
                        <option value="ALL" className="bg-[#161925]">
                          All Projects
                        </option>
                        {projects.map((p) => (
                          <option key={p} value={p} className="bg-[#161925]">
                            #{p}
                          </option>
                        ))}
                      </select>
                    </div>

                    <div className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-[#161925] px-2">
                      <Filter className="h-3.5 w-3.5 text-slate-400" />
                      <select
                        value={priorityFilter}
                        onChange={(e) =>
                          setPriorityFilter(
                            e.target.value as "ALL" | PriorityOption
                          )
                        }
                        aria-label="Filter by priority"
                        className="min-h-9 bg-transparent text-xs text-slate-200 outline-none"
                      >
                        <option value="ALL" className="bg-[#161925]">
                          All Priorities
                        </option>
                        <option value="high" className="bg-[#161925]">
                          High
                        </option>
                        <option value="medium" className="bg-[#161925]">
                          Medium
                        </option>
                        <option value="low" className="bg-[#161925]">
                          Low
                        </option>
                      </select>
                    </div>
                  </div>
                </div>

                {filteredTasks.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-[#161925]/50 p-10 text-center">
                    <p className="text-sm font-medium text-slate-400">
                      No tasks match this view. Add one above or switch tabs.
                    </p>
                  </div>
                ) : (
                  <DndContext
                    sensors={sensors}
                    collisionDetection={closestCenter}
                    onDragEnd={handleDragEnd}
                  >
                    <SortableContext
                      items={filteredTasks.map((t) => t.id)}
                      strategy={verticalListSortingStrategy}
                    >
                      <div className="space-y-2.5">
                        {filteredTasks.map((task, idx) => (
                          <SortableTaskRow
                            key={task.id}
                            task={task}
                            todayISO={todayISO}
                            isExpanded={Boolean(expandedIds[task.id])}
                            bulkMode={bulkMode}
                            isSelected={Boolean(selectedIds[task.id])}
                            canReorder={canReorder}
                            isFirst={idx === 0}
                            isLast={idx === filteredTasks.length - 1}
                            onToggleSelect={(id) =>
                              setSelectedIds((prev) => ({
                                ...prev,
                                [id]: !prev[id],
                              }))
                            }
                            onToggleExpand={(id) =>
                              setExpandedIds((prev) => ({
                                ...prev,
                                [id]: !prev[id],
                              }))
                            }
                            onToggleComplete={handleToggleComplete}
                            onArchive={handleArchiveTask}
                            onRestore={handleRestoreTask}
                            onDelete={handleDeleteTask}
                            onDuplicate={handleDuplicate}
                            onUpdateField={handleUpdateField}
                            onMoveByOffset={handleMoveByOffset}
                            onAddSubtask={(taskId, title) => {
                              if (isGuest) {
                                guestStore.addSubtask(taskId, title);
                                return;
                              }
                              startTransition(async () => {
                                const res = await addSubtask(taskId, title);
                                if (res && "error" in res && res.error)
                                  showError(res.error);
                              });
                            }}
                            onToggleSubtask={(taskId, subId, next) => {
                              if (isGuest) {
                                guestStore.toggleSubtask(taskId, subId, next);
                                return;
                              }
                              startTransition(async () => {
                                const res = await toggleSubtask(subId, next);
                                if (res && "error" in res && res.error)
                                  showError(res.error);
                              });
                            }}
                            onDeleteSubtask={(taskId, subId) => {
                              if (isGuest) {
                                guestStore.deleteSubtask(taskId, subId);
                                return;
                              }
                              startTransition(async () => {
                                const res = await deleteSubtask(subId);
                                if (res && "error" in res && res.error)
                                  showError(res.error);
                              });
                            }}
                            onPromoteSubtask={(taskId, subId, pushNext) => {
                              if (isGuest) {
                                guestStore.promoteSubtask(
                                  taskId,
                                  subId,
                                  pushNext,
                                  todayISO
                                );
                                return;
                              }
                              startTransition(async () => {
                                const res = await promoteSubtask(
                                  subId,
                                  pushNext,
                                  todayISO
                                );
                                if (res && "error" in res && res.error)
                                  showError(res.error);
                              });
                            }}
                          />
                        ))}
                      </div>
                    </SortableContext>
                  </DndContext>
                )}
              </>
            )}

            {viewMode === "PLAN" && (
              <div className="space-y-4">
                <div className="rounded-2xl border border-white/10 bg-[#161925] p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <div>
                      <h2 className="text-base font-bold text-white">
                        Plan My Day
                      </h2>
                      <p className="text-xs text-slate-400">
                        Pick tasks for today and compare against your available
                        hours.
                      </p>
                    </div>
                    <label className="flex items-center gap-2 text-xs font-medium text-slate-300">
                      Available hours:
                      <input
                        type="number"
                        min={0.5}
                        max={16}
                        step={0.5}
                        value={availableHours}
                        onChange={(e) =>
                          setAvailableHours(
                            Math.max(0.5, Number(e.target.value) || 4)
                          )
                        }
                        className="w-20 rounded-xl border border-white/10 bg-[#0d0f17] px-2.5 py-1 text-sm text-white"
                      />
                    </label>
                  </div>

                  <div className="space-y-1.5">
                    <div className="flex justify-between text-xs font-semibold">
                      <span className="text-slate-200">
                        Planned: {formatDurationShort(plannedTotalMinutes * 60)}{" "}
                        ({plannedTasks.length} tasks)
                      </span>
                      <span
                        className={
                          plannedTotalMinutes > availableMinutes
                            ? "text-rose-400"
                            : "text-orange-400"
                        }
                      >
                        Capacity: {availableHours}h (
                        {plannedTotalMinutes > availableMinutes
                          ? `${plannedTotalMinutes - availableMinutes}m over`
                          : `${availableMinutes - plannedTotalMinutes}m free`}
                        )
                      </span>
                    </div>
                    <div className="h-2.5 w-full overflow-hidden rounded-full bg-white/10">
                      <div
                        className={`h-full transition-all ${
                          plannedTotalMinutes > availableMinutes
                            ? "bg-rose-500"
                            : "bg-orange-500"
                        }`}
                        style={{
                          width: `${Math.min(
                            100,
                            Math.round(
                              (plannedTotalMinutes /
                                Math.max(1, availableMinutes)) *
                                100
                            )
                          )}%`,
                        }}
                      />
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {activeTasks
                    .filter((t) => !t.completed)
                    .map((t) => {
                      const checked = Boolean(plannedIds[t.id]);
                      return (
                        <div
                          key={t.id}
                          onClick={() =>
                            setPlannedIds((prev) => ({
                              ...prev,
                              [t.id]: !prev[t.id],
                            }))
                          }
                          className={`flex cursor-pointer items-center justify-between gap-3 rounded-2xl border p-3.5 transition ${
                            checked
                              ? "border-orange-500 bg-orange-500/10"
                              : "border-white/10 bg-[#161925]"
                          }`}
                        >
                          <div className="flex items-center gap-3 min-w-0">
                            {checked ? (
                              <CheckSquare className="h-5 w-5 shrink-0 text-orange-400" />
                            ) : (
                              <Square className="h-5 w-5 shrink-0 text-slate-500" />
                            )}
                            <span className="truncate text-sm font-medium text-slate-100">
                              {t.title}
                            </span>
                          </div>
                          <span className="shrink-0 rounded-full bg-white/5 px-2.5 py-0.5 text-xs font-medium text-slate-300">
                            {t.estimatedMinutes}m
                          </span>
                        </div>
                      );
                    })}
                </div>
              </div>
            )}

            {viewMode === "CALENDAR" && (
              <div className="grid grid-cols-1 sm:grid-cols-2 xl:grid-cols-7 gap-3">
                {sevenDays.map((dayISO, idx) => {
                  const dayTasks = activeTasks.filter(
                    (t) => !t.completed && t.dueDate === dayISO
                  );
                  return (
                    <div
                      key={dayISO}
                      className={`rounded-2xl border p-3 space-y-2 ${
                        idx === 0
                          ? "border-orange-500/50 bg-orange-500/5"
                          : "border-white/10 bg-[#161925]"
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="text-xs font-bold text-white">
                          {idx === 0
                            ? "Today"
                            : idx === 1
                              ? "Tomorrow"
                              : dayISO.slice(5)}
                        </span>
                        <span className="text-[11px] text-slate-400">
                          {dayTasks.length}
                        </span>
                      </div>
                      <div className="space-y-1.5">
                        {dayTasks.length === 0 ? (
                          <p className="text-[11px] text-slate-500">No tasks</p>
                        ) : (
                          dayTasks.map((t) => (
                            <div
                              key={t.id}
                              className="rounded-xl border border-white/10 bg-[#0d0f17]/70 p-2 text-xs space-y-1"
                            >
                              <div className="font-medium leading-snug text-slate-200">
                                {t.title}
                              </div>
                              <div className="flex items-center justify-between text-[10px] text-slate-400">
                                <span>{t.estimatedMinutes}m</span>
                                <button
                                  type="button"
                                  onClick={() =>
                                    handleUpdateField(t.id, {
                                      dueDate: addDaysISO(dayISO, 1),
                                    })
                                  }
                                  className="text-orange-400 hover:underline"
                                >
                                  +1d
                                </button>
                              </div>
                            </div>
                          ))
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}

            {viewMode === "MATRIX" && (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {[
                  {
                    title: "Do First (Urgent & Important)",
                    accent: "border-rose-500/40 bg-rose-500/5",
                    items: eisenhower.doFirst,
                  },
                  {
                    title: "Schedule (Important, Not Urgent)",
                    accent: "border-orange-500/40 bg-orange-500/5",
                    items: eisenhower.schedule,
                  },
                  {
                    title: "Delegate (Urgent, Lower Priority)",
                    accent: "border-amber-500/40 bg-amber-500/5",
                    items: eisenhower.delegate,
                  },
                  {
                    title: "Eliminate / Later (Neither)",
                    accent: "border-white/10 bg-[#161925]",
                    items: eisenhower.eliminate,
                  },
                ].map((quad) => (
                  <div
                    key={quad.title}
                    className={`rounded-2xl border p-4 space-y-2.5 ${quad.accent}`}
                  >
                    <div className="flex items-center justify-between">
                      <h3 className="text-sm font-bold text-white">
                        {quad.title}
                      </h3>
                      <span className="text-xs text-slate-400">
                        {quad.items.length}
                      </span>
                    </div>
                    {quad.items.length === 0 ? (
                      <p className="text-xs text-slate-500">Empty quadrant</p>
                    ) : (
                      <div className="space-y-1.5">
                        {quad.items.map((t) => (
                          <div
                            key={t.id}
                            className="flex items-center justify-between gap-2 rounded-xl bg-[#0d0f17]/80 border border-white/5 px-3 py-2 text-xs"
                          >
                            <button
                              type="button"
                              onClick={() => handleToggleComplete(t)}
                              className="truncate text-left font-medium text-slate-200 hover:text-orange-400"
                            >
                              {t.title}
                            </button>
                            <Link
                              href={`/focus/${t.id}`}
                              className="shrink-0 text-orange-400 hover:underline"
                            >
                              Focus
                            </Link>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ))}
              </div>
            )}

            {viewMode === "ARCHIVE" && (
              <div className="space-y-2.5">
                {archivedTasks.length === 0 ? (
                  <div className="rounded-2xl border border-dashed border-white/15 bg-[#161925]/50 p-10 text-center">
                    <p className="text-sm text-slate-400">Archive is empty.</p>
                  </div>
                ) : (
                  archivedTasks.map((task) => (
                    <div
                      key={task.id}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-[#161925] p-4"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="truncate text-sm font-medium text-slate-400 line-through">
                          {task.title}
                        </div>
                        <div className="mt-1 text-xs text-slate-500">
                          {task.project ? `#${task.project} · ` : ""}
                          {task.priority}
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <button
                          type="button"
                          onClick={() => handleRestoreTask(task)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-emerald-500/15 px-3 text-xs font-semibold text-emerald-300 hover:bg-emerald-500/25"
                        >
                          <ArchiveRestore className="h-3.5 w-3.5" />
                          Restore
                        </button>
                        <button
                          type="button"
                          onClick={() => handleDeleteTask(task)}
                          className="inline-flex min-h-9 items-center gap-1.5 rounded-xl bg-rose-500/15 px-3 text-xs font-semibold text-rose-300 hover:bg-rose-500/25"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                          Delete
                        </button>
                      </div>
                    </div>
                  ))
                )}
              </div>
            )}
          </div>

          {/* Daily Focus Goal Side Card */}
          <aside className="rounded-2xl border border-white/10 bg-[#161925] p-4 space-y-4">
            <div className="flex items-center justify-between gap-3">
              <div>
                <div className="text-xs font-medium text-slate-400">
                  Daily Focus Goal
                </div>
                <div className="mt-1 text-xl font-bold text-white">
                  {todayFocusMinutes}/{todayGoalMinutes}m
                </div>
              </div>
              <svg className="h-12 w-12 -rotate-90" viewBox="0 0 48 48">
                <circle
                  cx="24"
                  cy="24"
                  r="19"
                  fill="none"
                  stroke="rgba(255,255,255,0.08)"
                  strokeWidth="4"
                />
                <circle
                  cx="24"
                  cy="24"
                  r="19"
                  fill="none"
                  stroke="#f97316"
                  strokeWidth="4"
                  strokeLinecap="round"
                  strokeDasharray={2 * Math.PI * 19}
                  strokeDashoffset={
                    2 * Math.PI * 19 * (1 - todayGoalPct / 100)
                  }
                />
              </svg>
            </div>

            <div className="border-t border-white/10 pt-3 space-y-1.5">
              <div className="text-xs font-semibold text-white">
                Today&apos;s Summary
              </div>
              <div className="flex justify-between text-xs text-slate-400">
                <span>Open tasks</span>
                <span className="font-semibold text-slate-200">{openCount}</span>
              </div>
              <div className="flex justify-between text-xs text-slate-400">
                <span>Completed</span>
                <span className="font-semibold text-emerald-400">
                  {completedCount}
                </span>
              </div>
            </div>
          </aside>
        </div>
      </div>

      <button
        type="button"
        onClick={() => setShowMobileAdd(true)}
        aria-label="Quick add task"
        className="fixed bottom-6 right-6 z-30 inline-flex h-14 w-14 items-center justify-center rounded-full bg-orange-500 text-white shadow-lg shadow-orange-500/30 sm:hidden"
      >
        <Plus className="h-6 w-6" />
      </button>

      {showMobileAdd && (
        <div className="fixed inset-0 z-50 flex items-end bg-black/70 p-4 sm:hidden">
          <form
            onSubmit={handleQuickAdd}
            className="w-full rounded-3xl border border-white/10 bg-[#161925] p-4 space-y-3"
          >
            <div className="flex items-center justify-between">
              <span className="text-sm font-bold text-white">New Task</span>
              <button
                type="button"
                onClick={() => setShowMobileAdd(false)}
                className="p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <input
              type="text"
              autoFocus
              value={quickText}
              onChange={(e) => setQuickText(e.target.value)}
              placeholder='e.g. "Study math #school !high tomorrow 30m"'
              className="min-h-11 w-full rounded-xl border border-white/10 bg-[#0d0f17] px-3 text-sm text-white"
            />
            <button
              type="submit"
              className="min-h-11 w-full rounded-xl bg-orange-500 text-sm font-semibold text-white"
            >
              Add Task
            </button>
          </form>
        </div>
      )}

      {showCommandPalette && (
        <div
          onClick={() => setShowCommandPalette(false)}
          className="fixed inset-0 z-50 flex items-start justify-center bg-black/70 p-4 pt-20"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-lg rounded-2xl border border-white/10 bg-[#161925] p-4 shadow-2xl space-y-3"
          >
            <div className="flex items-center gap-2 border-b border-white/10 pb-2">
              <Search className="h-4 w-4 text-slate-400" />
              <input
                type="text"
                autoFocus
                value={commandQuery}
                onChange={(e) => setCommandQuery(e.target.value)}
                placeholder="Search tasks or run a command..."
                className="w-full bg-transparent text-sm text-white outline-none"
              />
              <button
                type="button"
                onClick={() => setShowCommandPalette(false)}
                className="rounded-lg p-1 text-slate-400 hover:bg-white/5"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="flex flex-wrap gap-1.5 text-xs">
              <button
                type="button"
                onClick={() => {
                  setViewMode("PLAN");
                  setShowCommandPalette(false);
                }}
                className="rounded-xl bg-white/5 px-2.5 py-1.5 text-slate-200 hover:bg-orange-500/20 hover:text-orange-300"
              >
                Plan My Day
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode("CALENDAR");
                  setShowCommandPalette(false);
                }}
                className="rounded-xl bg-white/5 px-2.5 py-1.5 text-slate-200 hover:bg-orange-500/20 hover:text-orange-300"
              >
                7-Day Calendar
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode("MATRIX");
                  setShowCommandPalette(false);
                }}
                className="rounded-xl bg-white/5 px-2.5 py-1.5 text-slate-200 hover:bg-orange-500/20 hover:text-orange-300"
              >
                Eisenhower Matrix
              </button>
              <button
                type="button"
                onClick={() => {
                  setViewMode("ARCHIVE");
                  setShowCommandPalette(false);
                }}
                className="rounded-xl bg-white/5 px-2.5 py-1.5 text-slate-200 hover:bg-orange-500/20 hover:text-orange-300"
              >
                Archive
              </button>
            </div>

            <div className="max-h-64 overflow-y-auto space-y-1">
              {commandMatches.map((t) => (
                <Link
                  key={t.id}
                  href={`/focus/${t.id}`}
                  onClick={() => setShowCommandPalette(false)}
                  className="flex items-center justify-between rounded-xl px-3 py-2 text-sm text-slate-200 hover:bg-white/5"
                >
                  <span className="truncate">{t.title}</span>
                  <span className="text-xs text-orange-400">Focus →</span>
                </Link>
              ))}
            </div>
          </div>
        </div>
      )}

      {showShortcuts && (
        <div
          onClick={() => setShowShortcuts(false)}
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-2xl border border-white/10 bg-[#161925] p-5 space-y-3"
          >
            <div className="flex items-center justify-between">
              <h2 className="text-base font-bold text-white">
                Keyboard Shortcuts
              </h2>
              <button
                type="button"
                onClick={() => setShowShortcuts(false)}
                className="p-1 text-slate-400"
              >
                <X className="h-4 w-4" />
              </button>
            </div>
            <ul className="space-y-2 text-sm text-slate-300">
              <li className="flex justify-between">
                <span>Command Palette</span>
                <kbd className="rounded bg-white/10 px-2 py-0.5 text-xs">
                  Ctrl + K
                </kbd>
              </li>
              <li className="flex justify-between">
                <span>Focus Quick Add</span>
                <kbd className="rounded bg-white/10 px-2 py-0.5 text-xs">
                  N
                </kbd>
              </li>
              <li className="flex justify-between">
                <span>Search Tasks</span>
                <kbd className="rounded bg-white/10 px-2 py-0.5 text-xs">
                  /
                </kbd>
              </li>
              <li className="flex justify-between">
                <span>Toggle Shortcuts</span>
                <kbd className="rounded bg-white/10 px-2 py-0.5 text-xs">
                  ?
                </kbd>
              </li>
              <li className="flex justify-between">
                <span>Mobile Swipe Right / Left</span>
                <span className="text-xs text-slate-400">
                  Complete / Archive
                </span>
              </li>
            </ul>
          </div>
        </div>
      )}

      {showSignOutModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-sm rounded-2xl border border-white/10 bg-[#161925] p-5 space-y-4">
            <h2 className="text-base font-bold text-white">Sign Out</h2>
            <p className="text-xs text-slate-400">
              Your account tasks stay safely saved in PostgreSQL. Would you also
              like to clear any local browser guest data?
            </p>
            <div className="flex flex-col gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowSignOutModal(false);
                  startTransition(async () => {
                    await logoutUser();
                  });
                }}
                className="min-h-10 rounded-xl bg-orange-500 text-xs font-semibold text-white hover:bg-orange-400"
              >
                Sign Out (Keep Browser Data)
              </button>
              <button
                type="button"
                onClick={() => {
                  useGuestStore.setState({ tasks: [] });
                  setShowSignOutModal(false);
                  startTransition(async () => {
                    await logoutUser();
                  });
                }}
                className="min-h-10 rounded-xl bg-rose-600 text-xs font-semibold text-white hover:bg-rose-500"
              >
                Sign Out & Clear Browser Data
              </button>
              <button
                type="button"
                onClick={() => setShowSignOutModal(false)}
                className="min-h-10 rounded-xl border border-white/10 text-xs font-medium text-slate-300"
              >
                Cancel
              </button>
            </div>
          </div>
        </div>
      )}

      {errorToast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-rose-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          {errorToast}
        </div>
      )}

      {infoToast && (
        <div className="fixed bottom-5 left-1/2 z-50 -translate-x-1/2 rounded-2xl bg-emerald-600 px-4 py-2.5 text-xs font-semibold text-white shadow-lg">
          {infoToast}
        </div>
      )}

      {undoToast && (
        <div className="fixed bottom-5 left-1/2 z-50 flex -translate-x-1/2 items-center gap-3 rounded-2xl border border-white/10 bg-[#161925] px-4 py-2.5 text-xs font-medium text-white shadow-xl">
          <span>{undoToast.message}</span>
          <button
            type="button"
            onClick={undoToast.onUndo}
            className="inline-flex items-center gap-1 font-bold text-orange-400 hover:text-orange-300"
          >
            <RotateCcw className="h-3.5 w-3.5" />
            Undo
          </button>
        </div>
      )}
    </div>
  );
}