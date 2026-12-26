"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { FileText, Image as ImageIcon, Link2, Loader2, Play, Square, Upload } from "lucide-react";
import { DEMO_PRESETS, type DemoPreset } from "@/lib/agent/presets";
import type { InvestigationInput } from "@/lib/types/investigation";

interface IntakeConsoleProps {
  isRunning: boolean;
  onStartInvestigation: (input: InvestigationInput) => void;
  onCancelInvestigation: () => void;
}

const TABS = [
  { id: "text" as const, label: "Paste text / email", icon: FileText },
  { id: "url" as const, label: "Check URL", icon: Link2 },
  { id: "image" as const, label: "Screenshot", icon: ImageIcon },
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
  const [isDragging, setIsDragging] = useState(false);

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
    <section aria-label="Check a listing" className="no-print card overflow-hidden">
      {/* Tabs + Listing Type Select */}
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-muted)]/50 px-4 pt-2.5 sm:px-5">
        <div
          role="tablist"
          aria-label="Input type"
          className="flex items-center gap-5"
        >
          {TABS.map((tab, idx) => {
            const Icon = tab.icon;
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
                className={`flex items-center gap-1.5 pb-2.5 pt-1 text-sm transition-colors cursor-pointer ${
                  selected
                    ? "font-semibold text-[var(--link)]"
                    : "text-[var(--text-sub)] hover:text-[var(--text-main)]"
                }`}
              >
                <Icon className="h-3.5 w-3.5" aria-hidden="true" />
                <span>{tab.label}</span>
              </button>
            );
          })}
        </div>

        <label className="flex items-center gap-2 pb-2 text-xs text-[var(--text-sub)]">
          <span className="font-medium">Category:</span>
          <select
            value={contextHint}
            onChange={(e) =>
              setContextHint(
                e.target.value as "auto" | "job" | "recruiter" | "rental"
              )
            }
            className="rounded-md border border-[var(--border-dark)] bg-[var(--bg-card)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] focus:border-[var(--link)] focus:outline-none"
          >
            <option value="auto">Auto-detect</option>
            <option value="job">Job posting</option>
            <option value="recruiter">Recruiter email / DM</option>
            <option value="rental">Rental listing</option>
          </select>
        </label>
      </div>

      <form onSubmit={handleSubmit} className="p-4 sm:p-5 space-y-3.5">
        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-text`}
          hidden={mode !== "text"}
        >
          <label
            htmlFor={`${baseId}-text-input`}
            className="mb-1.5 block text-xs font-medium text-[var(--text-sub)]"
          >
            Paste job description, recruiter email, DM, or rental listing
          </label>
          <textarea
            id={`${baseId}-text-input`}
            rows={5}
            value={textValue}
            onChange={(e) => setTextValue(e.target.value)}
            placeholder="Include sender email, links, job title, company name, or street address for the most complete verification..."
            className="w-full rounded-lg border border-[var(--border-dark)] bg-[var(--bg-card)] p-3 text-sm leading-relaxed text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--link)] focus:outline-none focus:ring-2 focus:ring-[var(--info-border)]"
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
            Listing, ATS board, or recruiter website URL
          </label>
          <input
            id={`${baseId}-url-input`}
            type="text"
            inputMode="url"
            value={urlValue}
            onChange={(e) => setUrlValue(e.target.value)}
            placeholder="https://boards.greenhouse.io/stripe/jobs/..."
            className="mono w-full rounded-lg border border-[var(--border-dark)] bg-[var(--bg-card)] px-3.5 py-2.5 text-sm text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--link)] focus:outline-none focus:ring-2 focus:ring-[var(--info-border)]"
          />
          <p className="mt-1.5 text-xs text-[var(--text-muted)]">
            If a site like LinkedIn blocks automated bots behind a login wall, switch to{" "}
            <button
              type="button"
              onClick={() => setMode("text")}
              className="text-[var(--link)] underline cursor-pointer"
            >
              Paste text
            </button>{" "}
            or{" "}
            <button
              type="button"
              onClick={() => setMode("image")}
              className="text-[var(--link)] underline cursor-pointer"
            >
              Screenshot
            </button>
            .
          </p>
        </div>

        <div
          role="tabpanel"
          aria-labelledby={`${baseId}-tab-image`}
          hidden={mode !== "image"}
          className="space-y-3"
        >
          <input
            ref={fileInputRef}
            type="file"
            accept="image/png,image/jpeg,image/webp"
            className="sr-only"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) handleImageFile(file);
            }}
          />

          {!imageData ? (
            <div
              onDragOver={(e) => {
                e.preventDefault();
                setIsDragging(true);
              }}
              onDragLeave={() => setIsDragging(false)}
              onDrop={(e) => {
                e.preventDefault();
                setIsDragging(false);
                const file = e.dataTransfer.files?.[0];
                if (file) handleImageFile(file);
              }}
              onClick={() => fileInputRef.current?.click()}
              role="button"
              tabIndex={0}
              onKeyDown={(e) => {
                if (e.key === "Enter" || e.key === " ") {
                  e.preventDefault();
                  fileInputRef.current?.click();
                }
              }}
              className={`flex flex-col items-center justify-center gap-1.5 rounded-lg border-2 border-dashed p-6 text-center transition-colors cursor-pointer ${
                isDragging
                  ? "border-[var(--link)] bg-[var(--accent-soft)]"
                  : "border-[var(--border-dark)] bg-[var(--bg-muted)]/60 hover:border-[var(--link)]"
              }`}
            >
              <Upload className="h-5 w-5 text-[var(--text-sub)]" aria-hidden="true" />
              <p className="text-sm font-medium text-[var(--text-main)]">
                Drop a screenshot, click to browse, or press{" "}
                <kbd className="mono rounded border border-[var(--border-dark)] bg-[var(--bg-card)] px-1.5 py-0.5 text-xs">
                  Ctrl/Cmd+V
                </kbd>
              </p>
              <p className="text-xs text-[var(--text-muted)]">
                PNG, JPG, or WebP (max 4 MB) — ideal for LinkedIn DMs, WhatsApp messages, or rental ads
              </p>
            </div>
          ) : (
            <div className="flex items-start gap-3 rounded-lg border border-[var(--border)] bg-[var(--bg-muted)] p-3">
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
                  Gemini Vision will extract domains, emails, job titles, and addresses before running live tools.
                </p>
                <button
                  type="button"
                  onClick={() => {
                    setImageData(null);
                    if (fileInputRef.current) fileInputRef.current.value = "";
                  }}
                  className="mt-2 text-xs font-medium text-[var(--bad)] underline cursor-pointer"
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
            placeholder="Optional context (e.g. received via WhatsApp)"
            className="w-full rounded-lg border border-[var(--border)] bg-[var(--bg-card)] px-3 py-2 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--link)] focus:outline-none"
          />
        </div>

        {localError && (
          <p
            role="alert"
            className="rounded-md border border-[var(--bad-border)] bg-[var(--bad-bg)] px-3 py-2 text-xs font-medium text-[var(--bad)]"
          >
            {localError}
          </p>
        )}

        {/* Footer Controls + Live Sample Triggers */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-[var(--border)] pt-3">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-xs font-medium text-[var(--text-muted)]">
              Try sample:
            </span>
            {DEMO_PRESETS.map((preset) => {
              const dotColor =
                preset.badgeTone === "danger"
                  ? "bg-[var(--bad)]"
                  : preset.badgeTone === "safe"
                    ? "bg-[var(--ok)]"
                    : "bg-[var(--warn)]";

              return (
                <button
                  key={preset.id}
                  type="button"
                  disabled={isRunning}
                  onClick={() => runPreset(preset)}
                  className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] transition-colors hover:border-[var(--link)] hover:bg-[var(--accent-soft)] disabled:opacity-50 cursor-pointer"
                >
                  <span
                    className={`h-2 w-2 rounded-full ${dotColor}`}
                    aria-hidden="true"
                  />
                  <span>{preset.label}</span>
                </button>
              );
            })}
          </div>

          <div className="flex items-center gap-2">
            {isRunning && (
              <button
                type="button"
                onClick={onCancelInvestigation}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border-dark)] bg-[var(--bg-card)] px-3 py-2 text-xs font-medium text-[var(--text-main)] hover:bg-[var(--bg-muted)] cursor-pointer"
              >
                <Square className="h-3 w-3" aria-hidden="true" />
                <span>Stop</span>
              </button>
            )}
            <button
              type="submit"
              disabled={isRunning}
              className="inline-flex items-center gap-1.5 rounded-md bg-[var(--btn-bg)] px-4 py-2 text-sm font-medium text-[var(--btn-text)] transition-colors hover:bg-[var(--link-hover)] disabled:opacity-60 cursor-pointer"
            >
              {isRunning ? (
                <>
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                  <span>Checking...</span>
                </>
              ) : (
                <>
                  <Play className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Run check</span>
                </>
              )}
            </button>
          </div>
        </div>
      </form>
    </section>
  );
}
