"use client";

import type { ReactNode } from "react";
import { Plus } from "lucide-react";

interface EmptyStateProps {
  icon?: ReactNode;
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
}

export function EmptyState({
  icon,
  title,
  description,
  actionLabel = "Add a task",
  onAction,
}: EmptyStateProps) {
  return (
    <div className="animate-fade-in-up flex flex-col items-center justify-center rounded-(--radius-card) border border-dashed border-line bg-card/60 px-6 py-12 text-center">
      {icon && (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-raised text-ink-muted">
          {icon}
        </div>
      )}
      <h3 className="text-base font-medium text-ink">{title}</h3>
      <p className="mt-1 max-w-sm text-sm text-ink-muted">{description}</p>
      {onAction && (
        <button
          type="button"
          onClick={onAction}
          className="mt-4 inline-flex min-h-11 items-center gap-2 rounded-(--radius-control) bg-accent px-4 text-sm font-medium text-white hover:bg-accent-hover"
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {actionLabel}
        </button>
      )}
    </div>
  );
}