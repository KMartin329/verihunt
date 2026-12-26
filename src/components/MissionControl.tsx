"use client";

import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  ExternalLink,
  Info,
  Loader2,
  XCircle,
} from "lucide-react";
import type {
  RunStats,
  ToolStatus,
  ToolTraceItem,
} from "@/lib/types/investigation";

export interface PlanSnapshot {
  listingType: string;
  targets: string[];
  steps: string[];
  turn: number;
}

export interface ThoughtSnapshot {
  text: string;
  turn: number;
  isFollowUp: boolean;
}

interface MissionControlProps {
  isRunning: boolean;
  statusMessage: string;
  elapsedMs: number;
  plan: PlanSnapshot | null;
  thoughts: ThoughtSnapshot[];
  trace: ToolTraceItem[];
  stats: RunStats | null;
}

function StatusPill({ status }: { status?: ToolStatus }) {
  switch (status) {
    case "pass":
      return (
        <span className="mono inline-flex items-center gap-1 rounded border border-[var(--ok-border)] bg-[var(--ok-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--ok)]">
          <CheckCircle2 className="h-3 w-3" aria-hidden="true" />
          pass
        </span>
      );
    case "warn":
      return (
        <span className="mono inline-flex items-center gap-1 rounded border border-[var(--warn-border)] bg-[var(--warn-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--warn)]">
          <AlertTriangle className="h-3 w-3" aria-hidden="true" />
          warn
        </span>
      );
    case "fail":
    case "error":
      return (
        <span className="mono inline-flex items-center gap-1 rounded border border-[var(--bad-border)] bg-[var(--bad-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--bad)]">
          <XCircle className="h-3 w-3" aria-hidden="true" />
          {status === "error" ? "error" : "flagged"}
        </span>
      );
    default:
      return (
        <span className="mono inline-flex items-center gap-1 rounded border border-[var(--info-border)] bg-[var(--info-bg)] px-1.5 py-0.5 text-[10px] font-semibold uppercase text-[var(--info)]">
          <Info className="h-3 w-3" aria-hidden="true" />
          info
        </span>
      );
  }
}

function formatArgs(args: Record<string, unknown>): string {
  return Object.entries(args)
    .map(([k, v]) => {
      const s = Array.isArray(v) ? v.join(", ") : String(v);
      return `${k}=${s.length > 42 ? `${s.slice(0, 42)}…` : s}`;
    })
    .join(", ");
}

export function MissionControl({
  isRunning,
  statusMessage,
  elapsedMs,
  plan,
  thoughts,
  trace,
  stats,
}: MissionControlProps) {
  const groupedByTurn = trace.reduce<Record<number, ToolTraceItem[]>>(
    (acc, item) => {
      acc[item.turn] = acc[item.turn] ?? [];
      acc[item.turn].push(item);
      return acc;
    },
    {}
  );

  const turns = Object.keys(groupedByTurn)
    .map(Number)
    .sort((a, b) => a - b);

  return (
    <section
      aria-label="Agent Activity Log"
      aria-live="polite"
      className="card overflow-hidden"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-muted)]/70 px-4 py-2.5">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            Agent Activity Log
          </h2>
          {stats && (
            <span className="mono rounded bg-[var(--bg-card)] border border-[var(--border)] px-1.5 py-0.5 text-[11px] text-[var(--text-sub)]">
              {stats.toolCallsCount} tools · {stats.turns} turn
              {stats.turns === 1 ? "" : "s"}
            </span>
          )}
        </div>
        <span className="mono inline-flex items-center gap-1 text-xs text-[var(--text-muted)]">
          <Clock className="h-3.5 w-3.5" aria-hidden="true" />
          {((stats?.elapsedMs ?? elapsedMs) / 1000).toFixed(1)}s
        </span>
      </div>

      <div className="space-y-3.5 p-4 text-xs">
        {isRunning && (
          <div className="flex items-center gap-2 rounded-md border border-[var(--info-border)] bg-[var(--info-bg)] px-3 py-2 text-[var(--info)]">
            <Loader2 className="h-3.5 w-3.5 shrink-0 animate-spin" aria-hidden="true" />
            <span className="font-medium">
              {statusMessage || "Thinking..."}
            </span>
          </div>
        )}

        {plan && (
          <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/75 p-3 space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-main)]">
                Investigation Plan
              </span>
              <span className="mono rounded border border-[var(--border)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[10px] uppercase text-[var(--text-sub)]">
                {plan.listingType}
              </span>
            </div>
            {plan.targets.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {plan.targets.map((t, i) => (
                  <span
                    key={`${t}-${i}`}
                    className="mono rounded border border-[var(--border)] bg-[var(--bg-card)] px-1.5 py-0.5 text-[11px] text-[var(--text-main)]"
                  >
                    {t}
                  </span>
                ))}
              </div>
            )}
            <ol className="list-decimal space-y-0.5 pl-4 text-[var(--text-sub)]">
              {plan.steps.map((step, idx) => (
                <li key={idx}>{step}</li>
              ))}
            </ol>
          </div>
        )}

        {turns.map((turnNum) => {
          const items = groupedByTurn[turnNum];
          const turnThought = thoughts.find((t) => t.turn === turnNum);

          return (
            <div key={turnNum} className="space-y-2">
              <div className="flex items-center gap-2">
                <span className="mono text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                  Turn {turnNum}
                </span>
                {turnNum >= 2 && (
                  <span className="rounded border border-[var(--info-border)] bg-[var(--info-bg)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--info)]">
                    Follow-up check
                  </span>
                )}
                <div className="h-px flex-1 bg-[var(--border)]" />
              </div>

              {turnThought && (
                <p className="border-l-2 border-[var(--link)] pl-2.5 text-[var(--text-sub)]">
                  {turnThought.text}
                </p>
              )}

              <ul className="divide-y divide-[var(--border)] rounded-lg border border-[var(--border)] bg-[var(--bg-card)]">
                {items.map((item) => (
                  <li key={item.callId} className="p-2.5 space-y-1.5">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <code className="font-semibold text-[var(--text-main)]">
                          {item.toolName}
                        </code>
                        <p className="mono mt-0.5 text-[11px] text-[var(--text-muted)] break-all">
                          {formatArgs(item.args)}
                        </p>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {item.state === "running" ? (
                          <span className="mono inline-flex items-center gap-1 text-[11px] text-[var(--info)]">
                            <Loader2 className="h-3 w-3 animate-spin" />
                            running
                          </span>
                        ) : (
                          <>
                            {item.durationMs !== undefined && (
                              <span className="mono text-[11px] text-[var(--text-muted)]">
                                {item.durationMs}ms
                              </span>
                            )}
                            <StatusPill status={item.status} />
                          </>
                        )}
                      </div>
                    </div>

                    {item.state === "done" && item.summary && (
                      <p className="text-[var(--text-main)] leading-snug">
                        {item.summary}
                      </p>
                    )}

                    {item.state === "done" && (item.data || item.sourceUrl) && (
                      <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                        {item.data && (
                          <details className="raw-details w-full">
                            <summary className="mono text-[11px] text-[var(--text-muted)] hover:text-[var(--link)]">
                              Raw JSON output
                            </summary>
                            <pre className="mt-1.5 max-h-52 overflow-auto rounded-md border border-[var(--border)] bg-[var(--bg-muted)] p-2.5 text-[11px] text-[var(--text-sub)]">
                              {JSON.stringify(item.data, null, 2)}
                            </pre>
                          </details>
                        )}
                        {item.sourceUrl && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mono inline-flex items-center gap-1 text-[11px] text-[var(--link)] hover:underline"
                          >
                            <span>Source</span>
                            <ExternalLink className="h-3 w-3" aria-hidden="true" />
                          </a>
                        )}
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            </div>
          );
        })}

        {thoughts
          .filter((t) => !turns.includes(t.turn))
          .map((thought, idx) => (
            <div
              key={`final-${idx}`}
              className="rounded-lg border border-[var(--border)] bg-[var(--bg-muted)] p-2.5 text-[var(--text-sub)]"
            >
              <strong className="text-[var(--text-main)]">Agent summary: </strong>
              {thought.text}
            </div>
          ))}
      </div>
    </section>
  );
}
