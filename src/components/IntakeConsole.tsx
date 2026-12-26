"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { DEMO_PRESETS, type DemoPreset } from "@/lib/agent/presets";
import type { InvestigationInput } from "@/lib/types/investigation";

interface IntakeConsoleProps {
  isRunning: boolean;
  onStartInvestigation: (input: InvestigationInput) => void;
  onCancelInvestigation: () => void;
}

const TABS = [
  { id: "text" as const, label: "Paste text / email" },
  { id: "url" as const, label: "Check URL" },
  { id: "image" as const, label: "Screenshot" },
];

export function IntakeConsole({
  isRunning,
  onStartInvestigation,
  onCancelInvestigation,
}: IntakeConsoleProps) {
  const baseId = useId();
  const [mode, setMode] = useState<"url" | "text" | "image">("text");
  const [urlValue, setUrlValue] = useState("");
  const [textValue, setTextValue] = useState("");
  const [imageNote, setImageNote] = useState("");
  const [imageData, setImageData] = useState<{
    base64: string;
    mimeType: "image/png" | "image/jpeg" | "image/webp";
    fileName: string;
    previewUrl: string;
  } | null>(null);
  const [contextHint, setContextHint] = useState<
    "auto" | "job" | "recruiter" | "rental"
  >("auto");
  const [localError, setLocalError] = useState<string | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);
  const tabRefs = useRef<Array<HTMLButtonElement | null>>([]);

  const handleImageFile = useCallback((file: File) => {
    setLocalError(null);
    const allowed = ["image/png", "image/jpeg", "image/webp"];
    if (!allowed.includes(file.type)) {
      setLocalError("Please upload a PNG, JPG, or WebP image.");
      return;
    }
    if (file.size > 4 * 1024 * 1024) {
      setLocalError("Image is over 4 MB. Please use a smaller screenshot.");
      return;
    }

    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result ?? "");
      const base64 = dataUrl.replace(/^data:[^;]+;base64,/, "");
      setImageData({
        base64,
        mimeType: file.type as "image/png" | "image/jpeg" | "image/webp",
        fileName: file.name || "pasted-screenshot.png",
        previewUrl: dataUrl,
      });
      setMode("image");
    };
    reader.readAsDataURL(file);
  }, []);

  useEffect(() => {
    const onPaste = (e: ClipboardEvent) => {
      const items = e.clipboardData?.items;
      if (!items) return;
      for (const item of items) {
        if (item.type.startsWith("image/")) {
          const file = item.getAsFile();
          if (file) {
            e.preventDefault();
            handleImageFile(file);
            return;
          }
        }
      }
    };
    window.addEventListener("paste", onPaste);
    return () => window.removeEventListener("paste", onPaste);
  }, [handleImageFile]);

  const handleTabKeyDown = (
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) => {
    let nextIdx = idx;
    if (e.key === "ArrowRight") nextIdx = (idx + 1) % TABS.length;
    else if (e.key === "ArrowLeft")
      nextIdx = (idx - 1 + TABS.length) % TABS.length;
    else if (e.key === "Home") nextIdx = 0;
    else if (e.key === "End") nextIdx = TABS.length - 1;
    else return;

    e.preventDefault();
    setMode(TABS[nextIdx].id);
    tabRefs.current[nextIdx]?.focus();
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);

    if (mode === "url") {
      if (urlValue.trim().length < 4) {
        setLocalError("Enter a URL first.");
        return;
      }
      onStartInvestigation({
        mode: "url",
        content: urlValue.trim(),
        contextHint,
      });
      return;
    }

    if (mode === "text") {
      if (textValue.trim().length < 15) {
        setLocalError("Paste at least a few lines of text to check.");
        return;
      }
      onStartInvestigation({
        mode: "text",
        content: textValue.trim(),
        contextHint,
      });
      return;
    }

    if (!imageData) {
      setLocalError("Choose or paste a screenshot first.");
      return;
    }

    onStartInvestigation({
      mode: "image",
      content: imageNote.trim(),
      imageBase64: imageData.base64,
      imageMimeType: imageData.mimeType,
      contextHint,
    });
  };

  const runPreset = (preset: DemoPreset) => {
    setLocalError(null);
    setMode(preset.mode);
    setContextHint(preset.contextHint);
    if (preset.mode === "url") {
      setUrlValue(preset.content);
    } else {
      setTextValue(preset.content);
    }
    onStartInvestigation({
      mode: preset.mode,
      content: preset.content,
      contextHint: preset.contextHint,
    });
  };

  return (
    <section
      aria-label="Check a listing"
      className="no-print rounded-md border border-[var(--border)] bg-[var(--bg-card)]"
    >
      {/* Simple tab strip + native <select> */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] px-4 pt-2">
        <div
          role="tablist"
          aria-label="Input type"
          className="flex items-center gap-4"
        >
          {TABS.map((tab, idx) => {
            const selected = mode === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[idx] = el;
                }}
                id={`${baseId}-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => {
                  setMode(tab.id);
                  setLocalError(null);
                }}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className={`pb-2.5 pt-1 text-sm cursor-pointer ${
                  selected
                    ? "font-semibold text-[var(--link)]"
                    : "text-[var(--text-sub)] hover:text-[var(--text-main)]"
                }`}
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-2 pb-2 text-xs text-[var(--text-sub)]">
          <span>Type:</span>
          <select
            value={contextHint}
            onChange={(e) =>
              setContextHint(
                e.target.value as "auto" | "job" | "recruiter" | "rental"
              )
            }
            className="rounded border border-[var(--border)] bg-[var(--bg-card)] px-2 py-1 text-xs text-[var(--text-main)]"
          >
            <option value="auto">Auto-detect</option>
            <option value="job">Job posting</option>
            <option value="recruiter">Recruiter email / DM</option>
            <option value="rental">Rental listing</option>
          </select>
        </label>
      </div>

      <form onSubmit={handleSubmit} className="p-4 space-y-3">
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-text`}
          hidden={mode !== "text"}
        >
          <label
            htmlFor={`${baseId}-text-input`}
            className="mb-1.5 block text-xs font-medium text-[var(--text-sub)]"
          >
            Job description, recruiter email, DM, or rental ad
          </label>
          <textarea
            id={`${baseId}-text-input`}
            rows={6}
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            placeholder="Paste the email, job post, or rental listing here (include sender email, links, or address if you have them)..."
            className="w-full rounded border border-[var(--border-dark)] bg-[var(--bg-card)] p-2.5 text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--link)] focus:outline-none"
          />
        </div>

        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-url`}
          hidden={mode !== "url"}
        >
          <label
            htmlFor={`${baseId}-url-input`}
            className="mb-1.5 block text-xs font-medium text-[var(--text-sub)]"
          >
            Listing or website URL
          </label>
          <input
            id={`${baseId}-url-input`}
            type="text"
            inputMode="url"
            value={urlValue}
            onChange={(e) => setUrlValue(e.target.value)}
            placeholder="https://boards.greenhouse.io/stripe/jobs/..."
            className="mono w-full rounded border border-[var(--border-dark)] bg-[var(--bg-card)] px-3 py-2 text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--link)] focus:outline-none"
          />
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">
            Note: LinkedIn/Indeed often block scrapers behind login walls — if that happens, paste the text or drop a screenshot instead.
          </p>
        </div>

        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-image`}
          hidden={mode !== "image"}
          className="space-y-2.5"
        >
          <label className="block text-xs font-medium text-[var(--text-sub)]">
            Upload or paste (Ctrl/Cmd+V) a screenshot (PNG, JPG, WebP, max 4 MB)
          </label>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImageFile(file);
            }}
            className="block w-full text-xs text-[var(--text-sub)] file:mr-3 file:rounded file:border file:border-[var(--border-dark)] file:bg-[var(--bg-muted)] file:px-3 file:py-1.5 file:text-xs file:font-medium file:text-[var(--text-main)] hover:file:bg-[var(--border)] cursor-pointer"
          />

          {imageData && (
            <div className="flex items-start gap-3 rounded border border-[var(--border)] bg-[var(--bg-muted)] p-2.5">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={imageData.previewUrl}
                alt="Uploaded screenshot preview"
                className="h-24 w-auto max-w-[180px] rounded border border-[var(--border)] object-cover"
              />
              <div className="flex-1 min-w-0 text-xs">
                <p className="mono truncate font-medium text-[var(--text-main)]">
                  {imageData.fileName}
                </p>
                <p className="mt-1 text-[var(--text-sub)]">
                  Ready to scan with Gemini Vision and run live verification tools.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setImageData(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="mt-2 text-xs text-[var(--bad)] underline cursor-pointer"
                >
                  Remove image
                </button>
              </div>
            </div>
          )}

          <input
            type="text"
            value={imageNote}
            onChange={(e) => setImageNote(e.target.value)}
            placeholder="Optional note (e.g. got this on WhatsApp)"
            className="w-full rounded border border-[var(--border)] bg-[var(--bg-card)] px-3 py-1.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--link)] focus:outline-none"
          />
        </div>

        {localError && (
          <p
            role="alert"
            className="rounded border border-[var(--bad-border)] bg-[var(--bad-bg)] px-3 py-2 text-xs text-[var(--bad)]"
          >
            {localError}
          </p>
        )}

        <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
          <div className="flex flex-wrap items-center gap-1.5 text-xs text-[var(--text-sub)]">
            <span className="text-[var(--text-muted)]">Try sample:</span>
            {DEMO_PRESETS.map((preset) => (
              <button
                key={preset.id}
                type="button"
                disabled={isRunning}
                onClick={() => runPreset(preset)}
                className="rounded border border-[var(--border)] bg-[var(--bg-muted)] px-2 py-1 text-xs text-[var(--text-main)] hover:border-[var(--link)] hover:text-[var(--link)] disabled:opacity-50 cursor-pointer"
              >
                {preset.label}
              </button>
            ))}
          </div>

          <div className="flex items-center gap-2">
            {isRunning && (
              <button
                type="button"
                onClick={onCancelInvestigation}
                className="rounded border border-[var(--border-dark)] bg-[var(--bg-card)] px-3 py-1.5 text-sm text-[var(--text-main)] hover:bg-[var(--bg-muted)] cursor-pointer"
              >
                Stop
              </button>
            )}
            <button
              type="submit"
              disabled={isRunning}
              className="rounded bg-[var(--btn-bg)] px-4 py-1.5 text-sm font-medium text-[var(--btn-text)] hover:bg-[var(--link-hover)] disabled:opacity-60 cursor-pointer"
            >
              {isRunning ? "Checking..." : "Run check"}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
