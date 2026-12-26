"use client";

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

function badgeStyle(status?: ToolStatus): string {
  switch (status) {
    case "pass":
      return "bg-[var(--ok-bg)] text-[var(--ok)] border-[var(--ok-border)]";
    case "warn":
      return "bg-[var(--warn-bg)] text-[var(--warn)] border-[var(--warn-border)]";
    case "fail":
    case "error":
      return "bg-[var(--bad-bg)] text-[var(--bad)] border-[var(--bad-border)]";
    default:
      return "bg-[var(--info-bg)] text-[var(--info)] border-[var(--info-border)]";
  }
}

function formatArgs(args: Record<string, unknown>): string {
  return Object.entries(args)
    .map(([k, v]) => {
      const s = Array.isArray(v) ? v.join(", ") : String(v);
      return `${k}=${s.length > 48 ? `${s.slice(0, 48)}…` : s}`;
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
      className="rounded-md border border-[var(--border)] bg-[var(--bg-card)]"
    >
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border)] bg-[var(--bg-muted)] px-3.5 py-2">
        <div className="flex items-center gap-2">
          <h2 className="text-sm font-semibold text-[var(--text-main)]">
            Agent Activity Log
          </h2>
          {stats && (
            <span className="mono text-xs text-[var(--text-muted)]">
              ({stats.toolCallsCount} tool calls, {stats.turns} turn
              {stats.turns === 1 ? "" : "s"}
              {stats.followUpPivots > 0
                ? `, ${stats.followUpPivots} follow-up`
                : ""}
              )
            </span>
          )}
        </div>
        <span className="mono text-xs text-[var(--text-muted)]">
          {((stats?.elapsedMs ?? elapsedMs) / 1000).toFixed(1)}s
        </span>
      </div>

      <div className="space-y-3 p-3.5 text-xs">
        {isRunning && (
          <div className="rounded border border-[var(--info-border)] bg-[var(--info-bg)] px-3 py-2 text-[var(--info)]">
            <span className="mono font-medium">Working:</span>{" "}
            {statusMessage || "Thinking..."}
          </div>
        )}

        {plan && (
          <div className="rounded border border-[var(--border)] bg-[var(--bg-muted)] p-3 space-y-1.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span className="font-semibold text-[var(--text-main)]">
                Plan ({plan.listingType})
              </span>
              {plan.targets.length > 0 && (
                <span className="mono text-[11px] text-[var(--text-sub)]">
                  Targets: {plan.targets.join(", ")}
                </span>
              )}
            </div>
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
              <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-wide text-[var(--text-muted)]">
                <span className="mono">
                  Turn {turnNum}
                  {turnNum >= 2 ? " — follow-up check" : ""}
                </span>
                <div className="h-px flex-1 bg-[var(--border)]" />
              </div>

              {turnThought && (
                <p className="border-l-2 border-[var(--border-dark)] pl-2.5 text-[var(--text-sub)]">
                  {turnThought.text}
                </p>
              )}

              <ul className="divide-y divide-[var(--border)] rounded border border-[var(--border)]">
                {items.map((item) => (
                  <li key={item.callId} className="p-2.5 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="min-w-0">
                        <code className="font-semibold text-[var(--text-main)]">
                          {item.toolName}
                        </code>
                        <span className="mono ml-1.5 text-[11px] text-[var(--text-muted)] break-all">
                          ({formatArgs(item.args)})
                        </span>
                      </div>

                      <div className="flex shrink-0 items-center gap-2">
                        {item.state === "running" ? (
                          <span className="mono text-[11px] text-[var(--info)]">
                            running...
                          </span>
                        ) : (
                          <>
                            {item.durationMs !== undefined && (
                              <span className="mono text-[11px] text-[var(--text-muted)]">
                                {item.durationMs}ms
                              </span>
                            )}
                            <span
                              className={`mono rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${badgeStyle(item.status)}`}
                            >
                              {item.status === "fail" ? "flagged" : item.status}
                            </span>
                          </>
                        )}
                      </div>
                    </div>

                    {item.state === "done" && item.summary && (
                      <p className="text-[var(--text-main)]">{item.summary}</p>
                    )}

                    {item.state === "done" && (item.data || item.sourceUrl) && (
                      <div className="flex flex-wrap items-start justify-between gap-2 pt-0.5">
                        {item.data && (
                          <details className="raw-details w-full">
                            <summary className="mono text-[11px] text-[var(--text-muted)] hover:text-[var(--link)]">
                              Raw JSON output
                            </summary>
                            <pre className="mt-1.5 max-h-52 overflow-auto rounded border border-[var(--border)] bg-[var(--bg-muted)] p-2 text-[11px] text-[var(--text-sub)]">
                              {JSON.stringify(item.data, null, 2)}
                            </pre>
                          </details>
                        )}
                        {item.sourceUrl && (
                          <a
                            href={item.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="mono text-[11px] text-[var(--link)] underline"
                          >
                            Source link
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
              className="rounded border border-[var(--border)] bg-[var(--bg-muted)] p-2.5 text-[var(--text-sub)]"
            >
              <strong className="text-[var(--text-main)]">Agent note: </strong>
              {thought.text}
            </div>
          ))}
      </div>
    </section>
  );
}
