"use client";

import { useEffect, useRef } from "react";

interface ApiKeyDialogProps {
  open: boolean;
  currentKey: string;
  onSave: (key: string) => void;
  onClose: () => void;
}

export function ApiKeyDialog({
  open,
  currentKey,
  onSave,
  onClose,
}: ApiKeyDialogProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  return (
    <dialog
      ref={dialogRef}
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="simple-dialog m-auto w-full max-w-md rounded-md border border-[var(--border-dark)] bg-[var(--bg-card)] p-0 text-[var(--text-main)] shadow-lg"
    >
      <div className="p-4 space-y-3 text-xs">
        <div className="flex items-center justify-between">
          <h2 className="text-sm font-semibold">Custom Gemini API Key</h2>
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border)] px-2 py-0.5 text-xs hover:bg-[var(--bg-muted)] cursor-pointer"
          >
            Close
          </button>
        </div>

        <p className="text-[var(--text-sub)]">
          Optional: override the server’s default{" "}
          <code>GEMINI_API_KEY</code> with your own free key from{" "}
          <a
            href="https://aistudio.google.com/apikey"
            target="_blank"
            rel="noopener noreferrer"
            className="text-[var(--link)] underline"
          >
            Google AI Studio
          </a>
          . Stored in browser memory for this tab only.
        </p>

        <div>
          <label
            htmlFor="byok-gemini-input"
            className="mb-1 block font-medium text-[var(--text-main)]"
          >
            API Key
          </label>
          <input
            key={`${open}-${currentKey}`}
            ref={inputRef}
            id="byok-gemini-input"
            type="password"
            defaultValue={currentKey}
            placeholder="AIzaSy... or AQ...."
            autoComplete="off"
            className="mono w-full rounded border border-[var(--border-dark)] bg-[var(--bg-card)] px-2.5 py-2 text-xs text-[var(--text-main)] focus:border-[var(--link)] focus:outline-none"
          />
        </div>

        <div className="flex items-center justify-end gap-2 pt-1">
          {currentKey && (
            <button
              type="button"
              onClick={() => {
                onSave("");
                onClose();
              }}
              className="rounded border border-[var(--bad-border)] px-2.5 py-1.5 text-xs text-[var(--bad)] cursor-pointer"
            >
              Clear
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            className="rounded border border-[var(--border)] px-3 py-1.5 text-xs text-[var(--text-sub)] cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              onSave((inputRef.current?.value ?? "").trim());
              onClose();
            }}
            className="rounded bg-[var(--btn-bg)] px-3 py-1.5 text-xs font-medium text-[var(--btn-text)] cursor-pointer"
          >
            Save
          </button>
        </div>
      </div>
    </dialog>
  );
}
