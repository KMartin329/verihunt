"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import {
  AlertTriangle,
  History,
  KeyRound,
  Moon,
  ShieldCheck,
  Sun,
} from "lucide-react";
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

  const flaggedCount = trace.filter(
    (t) => t.status === "fail" || t.status === "warn"
  ).length;
  const passedCount = trace.filter((t) => t.status === "pass").length;

  return (
    <div className="min-h-dvh">
      {/* Clean Top Bar */}
      <header className="no-print border-b border-[var(--border)] bg-[var(--bg-card)]">
        <div className="mx-auto flex max-w-6xl items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-2.5">
            <div className="flex h-8 w-8 items-center justify-center rounded-lg bg-[var(--accent-soft)] border border-[var(--info-border)] text-[var(--link)]">
              <ShieldCheck className="h-4.5 w-4.5" aria-hidden="true" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-bold tracking-tight text-[var(--text-main)]">
                  VeriHunt
                </h1>
                <span className="hidden rounded border border-[var(--border)] bg-[var(--bg-muted)] px-1.5 py-0.5 mono text-[10px] font-medium text-[var(--text-sub)] sm:inline">
                  8 live tools
                </span>
              </div>
              <p className="text-xs text-[var(--text-sub)]">
                Ghost-job, fake recruiter &amp; rental scam checker
              </p>
            </div>
          </div>

          <nav className="flex items-center gap-2 text-xs">
            <button
              type="button"
              onClick={() => setHistoryOpen(true)}
              className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-card)] px-2.5 py-1.5 font-medium text-[var(--text-main)] hover:bg-[var(--bg-muted)] cursor-pointer"
            >
              <History className="h-3.5 w-3.5 text-[var(--text-sub)]" />
              <span>History</span>
              <span className="mono rounded bg-[var(--bg-muted)] px-1 text-[11px] text-[var(--text-sub)]">
                {history.length}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setApiKeyOpen(true)}
              className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-1.5 font-medium cursor-pointer ${
                customApiKey
                  ? "border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok)]"
                  : "border-[var(--border)] bg-[var(--bg-card)] text-[var(--text-main)] hover:bg-[var(--bg-muted)]"
              }`}
            >
              <KeyRound className="h-3.5 w-3.5" />
              <span className="hidden sm:inline">
                {customApiKey ? "Custom key" : "API key"}
              </span>
            </button>
            <button
              type="button"
              onClick={() => setTheme((t) => (t === "light" ? "dark" : "light"))}
              aria-label="Toggle color theme"
              className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-1.5 text-[var(--text-sub)] hover:bg-[var(--bg-muted)] hover:text-[var(--text-main)] cursor-pointer"
            >
              {theme === "light" ? (
                <Moon className="h-4 w-4" />
              ) : (
                <Sun className="h-4 w-4" />
              )}
            </button>
          </nav>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-5 sm:px-6 space-y-5">
        <p className="no-print max-w-3xl text-sm text-[var(--text-sub)]">
          Paste a job URL, recruiter email, or screenshot. VeriHunt runs live RDAP, DNS/MX, TLS/SSL, Greenhouse/Lever/Ashby ATS, and OpenStreetMap checks to verify whether a listing is genuine.
        </p>

        <IntakeConsole
          isRunning={isRunning}
          onStartInvestigation={handleStartInvestigation}
          onCancelInvestigation={handleCancel}
        />

        {errorMessage && (
          <div
            role="alert"
            className="no-print flex items-start gap-2.5 rounded-lg border border-[var(--bad-border)] bg-[var(--bad-bg)] p-3.5 text-xs text-[var(--bad)]"
          >
            <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>Check failed:</strong> {errorMessage}
            </div>
          </div>
        )}

        {/* Completed KPI Strip */}
        {dossier && stats && (
          <section
            aria-label="Investigation summary metrics"
            className="grid grid-cols-2 gap-3 sm:grid-cols-4"
          >
            <div className="card p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                Trust Score
              </div>
              <div
                className="mono mt-1 text-xl font-bold"
                style={{
                  color:
                    dossier.trustScore >= 75
                      ? "var(--ok)"
                      : dossier.trustScore >= 40
                        ? "var(--warn)"
                        : "var(--bad)",
                }}
              >
                {dossier.trustScore}/100
              </div>
            </div>
            <div className="card p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                Live Checks Run
              </div>
              <div className="mono mt-1 text-xl font-bold text-[var(--text-main)]">
                {stats.toolCallsCount}
                <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
                  ({passedCount} ok · {flaggedCount} flags)
                </span>
              </div>
            </div>
            <div className="card p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                Official ATS Match
              </div>
              <div className="mono mt-1 text-xl font-bold text-[var(--text-main)]">
                {dossier.listingCategory === "rental_listing"
                  ? "N/A"
                  : dossier.ghostJobSignals.matchedOfficialAts === true
                    ? "Matched"
                    : dossier.ghostJobSignals.matchedOfficialAts === false
                      ? "Missing"
                      : "Unknown"}
              </div>
            </div>
            <div className="card p-3.5">
              <div className="text-[11px] font-medium text-[var(--text-muted)]">
                Agent Runtime
              </div>
              <div className="mono mt-1 text-xl font-bold text-[var(--text-main)]">
                {(stats.elapsedMs / 1000).toFixed(1)}s
                <span className="ml-1.5 text-xs font-normal text-[var(--text-muted)]">
                  ({stats.turns} turn{stats.turns === 1 ? "" : "s"})
                </span>
              </div>
            </div>
          </section>
        )}

        {/* Active Dashboard Workspace */}
        {hasActivity ? (
          <div className="grid gap-5 lg:grid-cols-12 items-start">
            {dossier && (
              <div className="lg:col-span-7 space-y-5">
                <VerdictDossier dossier={dossier} stats={stats} />
                <FollowUpPanel dossier={dossier} customApiKey={customApiKey} />
              </div>
            )}

            <div
              className={
                dossier ? "lg:col-span-5 lg:sticky lg:top-5" : "lg:col-span-12"
              }
            >
              <MissionControl
                isRunning={isRunning}
                statusMessage={statusMessage}
                elapsedMs={elapsedMs}
                plan={plan}
                thoughts={thoughts}
                trace={trace}
                stats={stats}
              />
            </div>
          </div>
        ) : (
          /* Clean 4-item capability reference bar (compact, non-marketing) */
          <section
            aria-label="Live verification tools"
            className="no-print grid gap-3 sm:grid-cols-2 lg:grid-cols-4"
          >
            {[
              {
                title: "Domain & SSL",
                desc: "RDAP registration age, registrar, and live port-443 TLS certificate checks.",
              },
              {
                title: "Email & Spoofing",
                desc: "MX, SPF, DMARC records plus Levenshtein brand-impersonation detection.",
              },
              {
                title: "Live ATS Boards",
                desc: "Matches roles on Greenhouse, Lever & Ashby and flags stale ghost jobs.",
              },
              {
                title: "Address & Web",
                desc: "OpenStreetMap building verification plus scam & reputation lookups.",
              },
            ].map((item) => (
              <div key={item.title} className="card p-3.5 space-y-1">
                <h2 className="text-xs font-semibold text-[var(--text-main)]">
                  {item.title}
                </h2>
                <p className="text-xs leading-snug text-[var(--text-sub)]">
                  {item.desc}
                </p>
              </div>
            ))}
          </section>
        )}

        <footer className="no-print border-t border-[var(--border)] pt-4 pb-6 text-xs text-[var(--text-muted)]">
          Live sources: rdap.org · Node DNS/TLS · Greenhouse / Lever / Ashby public APIs · OpenStreetMap Nominatim · Gemini function calling.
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
