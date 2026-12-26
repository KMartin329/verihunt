"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import { ApiKeyDialog } from "@/components/ApiKeyDialog";
import { FollowUpPanel } from "@/components/FollowUpPanel";
import { HistoryDrawer } from "@/components/HistoryDrawer";
import { IntakeConsole } from "@/components/IntakeConsole";
import {
  MissionControl,
  type PlanSnapshot,
  type ThoughtSnapshot,
} from "@/components/MissionControl";
import { VerdictDossier } from "@/components/VerdictDossier";
import type {
  AgentStreamEvent,
  InvestigationDossier,
  InvestigationInput,
  RunStats,
  SavedInvestigation,
  ToolTraceItem,
} from "@/lib/types/investigation";

const HISTORY_STORAGE_KEY = "verihunt_history_v1";
const HISTORY_UPDATE_EVENT = "verihunt:history-updated";

function subscribeHistory(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener(HISTORY_UPDATE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener(HISTORY_UPDATE_EVENT, callback);
  };
}

function getHistorySnapshot(): string {
  try {
    return localStorage.getItem(HISTORY_STORAGE_KEY) ?? "[]";
  } catch {
    return "[]";
  }
}

function getServerHistorySnapshot(): string {
  return "[]";
}

export default function HomePage() {
  const [isRunning, setIsRunning] = useState(false);
  const [statusMessage, setStatusMessage] = useState("");
  const [elapsedMs, setElapsedMs] = useState(0);
  const [plan, setPlan] = useState<PlanSnapshot | null>(null);
  const [thoughts, setThoughts] = useState<ThoughtSnapshot[]>([]);
  const [trace, setTrace] = useState<ToolTraceItem[]>([]);
  const [dossier, setDossier] = useState<InvestigationDossier | null>(null);
  const [stats, setStats] = useState<RunStats | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const historyJson = useSyncExternalStore(
    subscribeHistory,
    getHistorySnapshot,
    getServerHistorySnapshot
  );
  const history = useMemo<SavedInvestigation[]>(() => {
    try {
      const parsed = JSON.parse(historyJson) as SavedInvestigation[];
      return Array.isArray(parsed) ? parsed.slice(0, 20) : [];
    } catch {
      return [];
    }
  }, [historyJson]);

  const [historyOpen, setHistoryOpen] = useState(false);
  const [apiKeyOpen, setApiKeyOpen] = useState(false);
  const [customApiKey, setCustomApiKey] = useState("");
  const [theme, setTheme] = useState<"light" | "dark">("light");

  const abortRef = useRef<AbortController | null>(null);
  const startedAtRef = useRef<number>(0);

  useEffect(() => {
    document.documentElement.setAttribute("data-theme", theme);
  }, [theme]);

  useEffect(() => {
    if (!isRunning) return;
    const id = window.setInterval(() => {
      setElapsedMs(Date.now() - startedAtRef.current);
    }, 100);
    return () => window.clearInterval(id);
  }, [isRunning]);

  const persistHistory = useCallback((next: SavedInvestigation[]) => {
    try {
      localStorage.setItem(HISTORY_STORAGE_KEY, JSON.stringify(next));
      window.dispatchEvent(new Event(HISTORY_UPDATE_EVENT));
    } catch {
      // Storage quota full
    }
  }, []);

  const handleCancel = useCallback(() => {
    abortRef.current?.abort();
    abortRef.current = null;
    setIsRunning(false);
    setStatusMessage("Stopped.");
  }, []);

  const handleStartInvestigation = useCallback(
    async (input: InvestigationInput) => {
      abortRef.current?.abort();
      const controller = new AbortController();
      abortRef.current = controller;

      startedAtRef.current = Date.now();
      setIsRunning(true);
      setStatusMessage("Starting agent...");
      setElapsedMs(0);
      setPlan(null);
      setThoughts([]);
      setTrace([]);
      setDossier(null);
      setStats(null);
      setErrorMessage(null);

      let latestTrace: ToolTraceItem[] = [];

      try {
        const headers: Record<string, string> = {
          "Content-Type": "application/json",
        };
        if (customApiKey.trim()) {
          headers["x-gemini-api-key"] = customApiKey.trim();
        }

        const response = await fetch("/api/investigate", {
          method: "POST",
          headers,
          body: JSON.stringify(input),
          signal: controller.signal,
        });

        if (!response.ok) {
          let errText = `Server error (${response.status})`;
          try {
            const errJson = (await response.json()) as { error?: string };
            if (errJson.error) errText = errJson.error;
          } catch {
            // Non-JSON error
          }
          setErrorMessage(errText);
          setIsRunning(false);
          return;
        }

        const reader = response.body?.getReader();
        if (!reader) {
          throw new Error("Could not read response stream.");
        }

        const decoder = new TextDecoder();
        let buffer = "";

        while (true) {
          const { done, value } = await reader.read();
          if (done) break;
          buffer += decoder.decode(value, { stream: true });

          const frames = buffer.split("\n\n");
          buffer = frames.pop() ?? "";

          for (const frame of frames) {
            const dataLine = frame
              .split("\n")
              .find((l) => l.startsWith("data: "));
            if (!dataLine) continue;

            const event = JSON.parse(dataLine.slice(6)) as AgentStreamEvent;

            switch (event.type) {
              case "status":
                setStatusMessage(event.message);
                break;

              case "plan":
                setPlan({
                  listingType: event.listingType,
                  targets: event.targets,
                  steps: event.steps,
                  turn: event.turn,
                });
                break;

              case "thought":
                setThoughts((prev) => [
                  ...prev,
                  {
                    text: event.text,
                    turn: event.turn,
                    isFollowUp: event.isFollowUp,
                  },
                ]);
                break;

              case "tool_start":
                latestTrace = [
                  ...latestTrace,
                  {
                    callId: event.callId,
                    toolName: event.toolName,
                    args: event.args,
                    turn: event.turn,
                    isFollowUp: event.isFollowUp,
                    state: "running",
                  },
                ];
                setTrace(latestTrace);
                break;

              case "tool_result":
                latestTrace = latestTrace.map((item) =>
                  item.callId === event.callId
                    ? {
                        ...item,
                        state: "done",
                        status: event.status,
                        summary: event.summary,
                        durationMs: event.durationMs,
                        data: event.data,
                        sourceUrl: event.sourceUrl,
                      }
                    : item
                );
                setTrace(latestTrace);
                break;

              case "verdict": {
                setDossier(event.dossier);
                setStats(event.stats);
                setElapsedMs(event.stats.elapsedMs);

                const saved: SavedInvestigation = {
                  id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
                  createdAt: new Date().toISOString(),
                  inputPreview:
                    input.mode === "image"
                      ? `[Screenshot] ${input.content || "Uploaded image"}`
                      : input.content.slice(0, 140),
                  inputMode: input.mode,
                  dossier: event.dossier,
                  stats: event.stats,
                  trace: latestTrace,
                };
                persistHistory([saved, ...history].slice(0, 20));
                break;
              }

              case "error":
                setErrorMessage(event.message);
                break;
            }
          }
        }
      } catch (err) {
        if (!controller.signal.aborted) {
          setErrorMessage(
            err instanceof Error ? err.message : "Stream failed."
          );
        }
      } finally {
        setIsRunning(false);
        abortRef.current = null;
      }
    },
    [customApiKey, history, persistHistory]
  );

  const hasActivity =
    isRunning || plan !== null || trace.length > 0 || dossier !== null;

  return (
    <div className="min-h-dvh">
      {/* Simple utility header */}
      <header className="no-print border-b border-[var(--border)] bg-[var(--bg-card)]">
        <div className="mx-auto flex max-w-5xl items-center justify-between gap-3 px-4 py-3">
          <div>
            <h1 className="text-base font-bold text-[var(--text-main)]">
              VeriHunt
            </h1>
            <p className="text-xs text-[var(--text-sub)]">
              Ghost-job, fake recruiter &amp; rental scam checker
            </p>
          </div>

          <nav className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="rounded border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1 text-[var(--text-main)] hover:bg-[var(--bg-muted)] cursor-pointer"
            >
              History ({history.length})
            </button>
            <button
              type="button"
              onClick={() => setApiKeyOpen(true)}
              className="rounded border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1 text-[var(--text-main)] hover:bg-[var(--bg-muted)] cursor-pointer"
            >
              {customApiKey ? "API key (custom)" : "API key"}
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              className="rounded border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1 text-[var(--text-main)] hover:bg-[var(--bg-muted)] cursor-pointer"
            >
              {theme === "light" ? "Dark" : "Light"}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-5xl px-4 py-5 space-y-5">
        <p className="no-print text-sm text-[var(--text-sub)]">
          Paste a job URL, recruiter email, or screenshot. The agent runs live RDAP, DNS/MX, SSL, Greenhouse/Lever/Ashby ATS, and OpenStreetMap checks to see if it’s real.
        </p>

        <IntakeConsole
          isRunning={isRunning}
          onStartInvestigation={handleStartInvestigation}
          onCancelInvestigation={handleCancel}
        />

        {errorMessage && (
          <div
            role="alert"
            className="no-print rounded-md border border-[var(--bad-border)] bg-[var(--bad-bg)] p-3 text-xs text-[var(--bad)]"
          >
            <strong>Error:</strong> {errorMessage}
          </div>
        )}

        {hasActivity && (
          <div className="space-y-5">
            {dossier && <VerdictDossier dossier={dossier} stats={stats} />}

            <MissionControl
              isRunning={isRunning}
              statusMessage={statusMessage}
              elapsedMs={elapsedMs}
              plan={plan}
              thoughts={thoughts}
              trace={trace}
              stats={stats}
            />

            {dossier && (
              <FollowUpPanel dossier={dossier} customApiKey={customApiKey} />
            )}
          </div>
        )}

        <footer className="no-print border-t border-[var(--border)] pt-4 pb-6 text-xs text-[var(--text-muted)]">
          Tools used: RDAP (rdap.org), Node DNS/TLS, Greenhouse / Lever / Ashby public job boards, OpenStreetMap Nominatim, and Gemini function calling.
        </footer>
      </main>

      <HistoryDrawer
        open={historyOpen}
        items={history}
        onClose={() => setHistoryOpen(false)}
        onSelect={(item) => {
          setErrorMessage(null);
          setPlan(null);
          setThoughts([]);
          setTrace(item.trace);
          setDossier(item.dossier);
          setStats(item.stats);
          setElapsedMs(item.stats.elapsedMs);
        }}
        onDelete={(id) => {
          persistHistory(history.filter((h) => h.id !== id));
        }}
        onClearAll={() => persistHistory([])}
      />

      <ApiKeyDialog
        open={apiKeyOpen}
        currentKey={customApiKey}
        onSave={setCustomApiKey}
        onClose={() => setApiKeyOpen(false)}
      />
    </div>
  );
}
