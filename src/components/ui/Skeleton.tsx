export function Skeleton({ className = "" }: { className?: string }) {
  return (
    <div
      aria-hidden="true"
      className={`skeleton-surface rounded-(--radius-control) ${className}`}
    />
  );
}

export function TaskBoardSkeleton() {
  return (
    <div
      role="status"
      aria-label="Loading tasks"
      className="mx-auto w-full max-w-6xl space-y-6 px-4 py-8 sm:px-6"
    >
      {/* Header placeholder */}
      <div className="flex items-center justify-between gap-4">
        <div className="space-y-2">
          <Skeleton className="h-7 w-40" />
          <Skeleton className="h-4 w-56" />
        </div>
        <div className="flex items-center gap-2">
          <Skeleton className="h-11 w-24" />
          <Skeleton className="h-11 w-28" />
        </div>
      </div>

      {/* Quick-add bar placeholder */}
      <Skeleton className="h-14 w-full rounded-(--radius-card)" />

      {/* Main grid: task rows + sidebar summary */}
      <div className="grid gap-6 lg:grid-cols-[1fr_280px]">
        <div className="space-y-3">
          <div className="flex gap-2">
            <Skeleton className="h-9 w-20" />
            <Skeleton className="h-9 w-20" />
            <Skeleton className="h-9 w-24" />
            <Skeleton className="h-9 w-24" />
          </div>

          {[0, 1, 2, 3, 4].map((row) => (
            <div
              key={row}
              className="flex items-center gap-3 rounded-(--radius-card) border border-line bg-card p-4"
            >
              <Skeleton className="h-5 w-5 shrink-0 rounded-full" />
              <div className="flex-1 space-y-2">
                <Skeleton className="h-4 w-2/3" />
                <Skeleton className="h-3 w-1/3" />
              </div>
              <Skeleton className="h-9 w-16 shrink-0" />
            </div>
          ))}
        </div>

        <div className="hidden space-y-4 lg:block">
          <div className="space-y-3 rounded-(--radius-card) border border-line bg-card p-5">
            <Skeleton className="h-5 w-32" />
            <Skeleton className="mx-auto h-28 w-28 rounded-full" />
            <Skeleton className="h-4 w-full" />
            <Skeleton className="h-4 w-4/5" />
          </div>
        </div>
      </div>
    </div>
  );
}