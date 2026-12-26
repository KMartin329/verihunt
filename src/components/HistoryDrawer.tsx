"use client";

import type { SavedInvestigation } from "@/lib/types/investigation";

interface HistoryDrawerProps {
  open: boolean;
  items: SavedInvestigation[];
  onClose: () => void;
  onSelect: (item: SavedInvestigation) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export function HistoryDrawer({
  open,
  items,
  onClose,
  onSelect,
  onDelete,
  onClearAll,
}: HistoryDrawerProps) {
  if (!open) return null;

  return (
    <div
      className="no-print fixed inset-0 z-50 flex justify-end bg-black/40"
      role="presentation"
      onClick={onClose}
    >
      <aside
        aria-label="Saved checks"
        onClick={(e) => e.stopPropagation()}
        className="flex h-full w-full max-w-md flex-col border-l border-[var(--border)] bg-[var(--bg-card)] shadow-lg"
      >
        <div className="flex items-center justify-between border-b border-[var(--border)] px-4 py-3">
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            Saved checks ({items.length})
          </h2>
          <div className="flex items-center gap-3 text-xs">
            {items.length > 0 && (
              <button
                type="button"
                onClick={onClearAll}
                className="text-[var(--bad)] underline cursor-pointer"
              >
                Clear all
              </button>
            )}
            <button
              type="button"
              onClick={onClose}
              className="rounded border border-[var(--border)] px-2 py-0.5 text-[var(--text-main)] hover:bg-[var(--bg-muted)] cursor-pointer"
            >
              Close
            </button>
          </div>
        </div>

        <div className="flex-1 overflow-y-auto p-3 space-y-2">
          {items.length === 0 ? (
            <p className="p-4 text-center text-xs text-[var(--text-muted)]">
              No saved checks yet. Completed reports are stored locally in your browser.
            </p>
          ) : (
            items.map((item) => (
              <div
                key={item.id}
                className="rounded border border-[var(--border)] bg-[var(--bg-page)] p-2.5 text-xs"
              >
                <div className="flex items-start justify-between gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      onSelect(item);
                      onClose();
                    }}
                    className="flex-1 text-left cursor-pointer"
                  >
                    <div className="font-semibold text-[var(--link)] hover:underline">
                      {item.dossier.subjectName}
                    </div>
                    <p className="mt-0.5 text-[var(--text-sub)] line-clamp-2">
                      {item.dossier.headline}
                    </p>
                    <div className="mono mt-1 text-[11px] text-[var(--text-muted)]">
                      Score: {item.dossier.trustScore}/100 ·{" "}
                      {new Date(item.createdAt).toLocaleString()}
                    </div>
                  </button>
                  <button
                    type="button"
                    onClick={() => onDelete(item.id)}
                    aria-label={`Delete ${item.dossier.subjectName}`}
                    className="text-[11px] text-[var(--text-muted)] hover:text-[var(--bad)] cursor-pointer"
                  >
                    Delete
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </aside>
    </div>
  );
}
