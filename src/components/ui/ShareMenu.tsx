"use client";

import { useEffect, useRef, useState } from "react";
import {
  ChevronDown,
  FileSpreadsheet,
  FileText,
  Link2,
  Share2,
} from "lucide-react";

interface ShareMenuProps {
  onExportCsv: () => void;
  onExportMarkdown: () => void;
  onCopyShareLink: () => void;
  disabled?: boolean;
}

export function ShareMenu({
  onExportCsv,
  onExportMarkdown,
  onCopyShareLink,
  disabled = false,
}: ShareMenuProps) {
  const [open, setOpen] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;

    function handlePointerDown(event: MouseEvent) {
      if (
        containerRef.current &&
        !containerRef.current.contains(event.target as Node)
      ) {
        setOpen(false);
      }
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") setOpen(false);
    }

    document.addEventListener("mousedown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("mousedown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open]);

  function runAndClose(action: () => void) {
    setOpen(false);
    action();
  }

  return (
    <div ref={containerRef} className="relative">
      <button
        type="button"
        disabled={disabled}
        aria-haspopup="menu"
        aria-expanded={open}
        onClick={() => setOpen((prev) => !prev)}
        className="inline-flex min-h-11 items-center gap-2 rounded-(--radius-control) border border-line bg-card px-3 text-sm font-medium text-ink hover:bg-raised disabled:cursor-not-allowed disabled:opacity-50"
      >
        <Share2 className="h-4 w-4 text-ink-muted" aria-hidden="true" />
        <span>Share</span>
        <ChevronDown
          className={`h-4 w-4 text-ink-muted transition-transform duration-150 ${
            open ? "rotate-180" : ""
          }`}
          aria-hidden="true"
        />
      </button>

      {open && (
        <div
          role="menu"
          aria-label="Export and share options"
          className="animate-fade-in-up absolute right-0 z-40 mt-2 w-52 origin-top-right rounded-(--radius-card) border border-line bg-raised p-1.5 shadow-(--shadow-card)"
        >
          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(onExportCsv)}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-(--radius-control) px-3 text-left text-sm text-ink hover:bg-card"
          >
            <FileSpreadsheet className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <span>Export CSV</span>
          </button>

          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(onExportMarkdown)}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-(--radius-control) px-3 text-left text-sm text-ink hover:bg-card"
          >
            <FileText className="h-4 w-4 text-ink-muted" aria-hidden="true" />
            <span>Export Markdown</span>
          </button>

          <div className="my-1 border-t border-line" />

          <button
            type="button"
            role="menuitem"
            onClick={() => runAndClose(onCopyShareLink)}
            className="flex min-h-11 w-full items-center gap-2.5 rounded-(--radius-control) px-3 text-left text-sm text-ink hover:bg-card"
          >
            <Link2 className="h-4 w-4 text-accent" aria-hidden="true" />
            <span>Copy Share Link</span>
          </button>
        </div>
      )}
    </div>
  );
}