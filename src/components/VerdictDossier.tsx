"use client";

import { useState } from "react";
import {
  AlertOctagon,
  AlertTriangle,
  Briefcase,
  Check,
  CheckCircle2,
  Copy,
  Download,
  ExternalLink,
  Info,
  Printer,
  ShieldAlert,
  ShieldCheck,
  XCircle,
} from "lucide-react";
import { formatDossierAsMarkdown } from "@/lib/agent/export";
import type {
  InvestigationDossier,
  RunStats,
  VerdictLevel,
} from "@/lib/types/investigation";

interface VerdictDossierProps {
  dossier: InvestigationDossier;
  stats: RunStats | null;
}

const VERDICT_META: Record<
  VerdictLevel,
  {
    label: string;
    tone: "ok" | "warn" | "bad";
    icon: React.ComponentType<{ className?: string }>;
  }
> = {
  VERIFIED_LEGIT: {
    label: "Looks legitimate",
    tone: "ok",
    icon: ShieldCheck,
  },
  LIKELY_GHOST_JOB: {
    label: "Likely ghost job",
    tone: "warn",
    icon: Briefcase,
  },
  SUSPICIOUS: {
    label: "Suspicious — verify first",
    tone: "warn",
    icon: ShieldAlert,
  },
  HIGH_RISK_SCAM: {
    label: "High-risk scam",
    tone: "bad",
    icon: AlertOctagon,
  },
};

function toneClasses(tone: "ok" | "warn" | "bad" | "info"): string {
  switch (tone) {
    case "ok":
      return "bg-[var(--ok-bg)] text-[var(--ok)] border-[var(--ok-border)]";
    case "warn":
      return "bg-[var(--warn-bg)] text-[var(--warn)] border-[var(--warn-border)]";
    case "bad":
      return "bg-[var(--bad-bg)] text-[var(--bad)] border-[var(--bad-border)]";
    default:
      return "bg-[var(--info-bg)] text-[var(--info)] border-[var(--info-border)]";
  }
}

export function VerdictDossier({ dossier, stats }: VerdictDossierProps) {
  const [copiedMd, setCopiedMd] = useState(false);
  const [copiedReply, setCopiedReply] = useState(false);

  const meta = VERDICT_META[dossier.verdict];
  const VerdictIcon = meta.icon;
  const accentColor =
    meta.tone === "ok"
      ? "var(--ok)"
      : meta.tone === "warn"
        ? "var(--warn)"
        : "var(--bad)";

  const handleCopyMarkdown = async () => {
    const md = formatDossierAsMarkdown(dossier, stats ?? undefined);
    await navigator.clipboard.writeText(md);
    setCopiedMd(true);
    setTimeout(() => setCopiedMd(false), 2000);
  };

  const handleDownloadJson = () => {
    const blob = new Blob([JSON.stringify({ dossier, stats }, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `verihunt-${dossier.subjectName
      .toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .slice(0, 32)}.json`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleCopyReply = async () => {
    await navigator.clipboard.writeText(dossier.draftReply);
    setCopiedReply(true);
    setTimeout(() => setCopiedReply(false), 2000);
  };

  return (
    <article aria-label="Investigation Results" className="space-y-4">
      {/* Main Verdict Summary Card */}
      <div
        className="card overflow-hidden"
        style={{ borderTopWidth: "4px", borderTopColor: accentColor }}
      >
        <div className="p-5 space-y-3.5">
          <div className="flex flex-wrap items-start justify-between gap-3">
            <div className="space-y-1.5 flex-1 min-w-0">
              <div className="flex flex-wrap items-center gap-2">
                <span
                  className={`inline-flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-xs font-semibold ${toneClasses(meta.tone)}`}
                >
                  <VerdictIcon className="h-3.5 w-3.5" aria-hidden="true" />
                  {meta.label}
                </span>
                <span className="mono rounded border border-[var(--border)] bg-[var(--bg-muted)] px-2 py-0.5 text-[11px] text-[var(--text-sub)]">
                  {dossier.listingCategory.replace("_", " ")}
                </span>
              </div>
              <h2 className="text-lg font-bold tracking-tight text-[var(--text-main)]">
                {dossier.headline}
              </h2>
            </div>

            <div className="shrink-0 rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/60 px-3.5 py-2 text-right">
              <div
                className="mono text-2xl font-bold leading-none"
                style={{ color: accentColor }}
              >
                {dossier.trustScore}
                <span className="text-xs font-normal text-[var(--text-muted)]">
                  /100
                </span>
              </div>
              <div className="mt-1 text-[10px] font-medium uppercase tracking-wide text-[var(--text-muted)]">
                Trust score
              </div>
            </div>
          </div>

          {/* Horizontal Score Meter */}
          <div
            className="h-2 w-full overflow-hidden rounded-full bg-[var(--bg-muted)]"
            aria-hidden="true"
          >
            <div
              className="h-full rounded-full transition-all duration-500"
              style={{
                width: `${Math.max(4, Math.min(100, dossier.trustScore))}%`,
                backgroundColor: accentColor,
              }}
            />
          </div>

          <p className="text-sm leading-relaxed text-[var(--text-sub)]">
            {dossier.summary}
          </p>

          {/* Export Toolbar */}
          <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-xs">
            <span className="text-[var(--text-muted)]">
              Subject:{" "}
              <strong className="text-[var(--text-main)]">
                {dossier.subjectName}
              </strong>
            </span>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={handleCopyMarkdown}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] hover:border-[var(--link)] cursor-pointer"
              >
                {copiedMd ? (
                  <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedMd ? "Copied" : "Markdown"}</span>
              </button>
              <button
                type="button"
                onClick={handleDownloadJson}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] hover:border-[var(--link)] cursor-pointer"
              >
                <Download className="h-3.5 w-3.5" />
                <span>JSON</span>
              </button>
              <button
                type="button"
                onClick={() => window.print()}
                className="inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] hover:border-[var(--link)] cursor-pointer"
              >
                <Printer className="h-3.5 w-3.5" />
                <span>Print / PDF</span>
              </button>
            </div>
          </div>
        </div>
      </div>

      {/* Ghost-Job & Official ATS Banner */}
      {dossier.listingCategory !== "rental_listing" && (
        <div className="card p-4 space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="text-sm font-semibold text-[var(--text-main)]">
              Ghost-job &amp; official ATS check
            </h3>
            <div className="mono flex flex-wrap gap-2 text-[11px]">
              {dossier.ghostJobSignals.matchedOfficialAts !== null && (
                <span
                  className={`rounded border px-2 py-0.5 font-semibold ${
                    dossier.ghostJobSignals.matchedOfficialAts
                      ? toneClasses("ok")
                      : toneClasses("bad")
                  }`}
                >
                  ATS:{" "}
                  {dossier.ghostJobSignals.matchedOfficialAts
                    ? "Matched"
                    : "Not found"}
                </span>
              )}
              {dossier.ghostJobSignals.postingAgeDays !== null && (
                <span className="rounded border border-[var(--border)] bg-[var(--bg-muted)] px-2 py-0.5 text-[var(--text-sub)]">
                  Posting age: {dossier.ghostJobSignals.postingAgeDays}d
                </span>
              )}
            </div>
          </div>
          <p className="text-xs leading-relaxed text-[var(--text-sub)]">
            {dossier.ghostJobSignals.reason}
          </p>
        </div>
      )}

      {/* Red Flags vs Green Flags */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="card p-4" style={{ borderLeftWidth: "3px", borderLeftColor: "var(--bad)" }}>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--bad)]">
            <XCircle className="h-4 w-4" aria-hidden="true" />
            <span>Red flags ({dossier.redFlags.length})</span>
          </h3>
          {dossier.redFlags.length === 0 ? (
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              No major red flags observed.
            </p>
          ) : (
            <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-main)]">
              {dossier.redFlags.map((flag, idx) => (
                <li key={idx}>{flag}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="card p-4" style={{ borderLeftWidth: "3px", borderLeftColor: "var(--ok)" }}>
          <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--ok)]">
            <CheckCircle2 className="h-4 w-4" aria-hidden="true" />
            <span>Green flags ({dossier.greenFlags.length})</span>
          </h3>
          {dossier.greenFlags.length === 0 ? (
            <p className="mt-2 text-xs text-[var(--text-muted)]">
              No strong legitimacy signals verified.
            </p>
          ) : (
            <ul className="mt-2.5 list-disc space-y-1.5 pl-4 text-xs leading-relaxed text-[var(--text-main)]">
              {dossier.greenFlags.map((flag, idx) => (
                <li key={idx}>{flag}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Evidence Checks Table */}
      <div className="card overflow-hidden">
        <div className="border-b border-[var(--border)] bg-[var(--bg-muted)]/70 px-4 py-2.5">
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Evidence checks ({dossier.evidenceChecks.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-muted)]/40 text-[var(--text-sub)]">
                <th className="px-3.5 py-2 font-semibold">Status</th>
                <th className="px-3.5 py-2 font-semibold">Claim checked</th>
                <th className="px-3.5 py-2 font-semibold">Observed evidence</th>
                <th className="px-3.5 py-2 font-semibold">Tool</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--border)]">
              {dossier.evidenceChecks.map((check) => {
                const tone =
                  check.status === "pass"
                    ? "ok"
                    : check.status === "fail"
                      ? "bad"
                      : check.status === "warn"
                        ? "warn"
                        : "info";
                const Icon =
                  check.status === "pass"
                    ? CheckCircle2
                    : check.status === "fail"
                      ? XCircle
                      : check.status === "warn"
                        ? AlertTriangle
                        : Info;

                return (
                  <tr
                    key={check.id}
                    className="align-top transition-colors hover:bg-[var(--bg-muted)]/40"
                  >
                    <td className="px-3.5 py-2.5 whitespace-nowrap">
                      <span
                        className={`mono inline-flex items-center gap-1 rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${toneClasses(tone)}`}
                      >
                        <Icon className="h-3 w-3" aria-hidden="true" />
                        {check.status}
                      </span>
                    </td>
                    <td className="px-3.5 py-2.5 font-medium text-[var(--text-main)]">
                      {check.claim}
                    </td>
                    <td className="px-3.5 py-2.5 text-[var(--text-sub)]">
                      <p className="leading-snug">{check.observation}</p>
                      {check.sourceUrl && (
                        <a
                          href={check.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mono mt-1 inline-flex items-center gap-1 text-[11px] text-[var(--link)] hover:underline"
                        >
                          <span>Open source</span>
                          <ExternalLink className="h-3 w-3" aria-hidden="true" />
                        </a>
                      )}
                    </td>
                    <td className="mono px-3.5 py-2.5 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                      {check.toolUsed}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Verification Questions + Draft Reply */}
      <div className="card p-4 sm:p-5 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Questions to ask before sharing personal info
          </h3>
          <ol className="mt-2.5 space-y-2">
            {dossier.verificationQuestions.map((item, idx) => (
              <li
                key={idx}
                className="rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/50 p-3 text-xs"
              >
                <p className="font-semibold text-[var(--text-main)]">
                  {idx + 1}. “{item.question}”
                </p>
                <p className="mt-1 text-[var(--text-sub)]">
                  <strong className="text-[var(--text-main)]">Why:</strong>{" "}
                  {item.whyItWorks}
                </p>
              </li>
            ))}
          </ol>
        </div>

        {dossier.draftReply && (
          <div className="border-t border-[var(--border)] pt-4 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-[var(--text-main)]">
                Draft verification message
              </h4>
              <button
                type="button"
                onClick={handleCopyReply}
                className="no-print inline-flex items-center gap-1.5 rounded-md border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs font-medium text-[var(--text-main)] hover:border-[var(--link)] cursor-pointer"
              >
                {copiedReply ? (
                  <Check className="h-3.5 w-3.5 text-[var(--ok)]" />
                ) : (
                  <Copy className="h-3.5 w-3.5" />
                )}
                <span>{copiedReply ? "Copied" : "Copy"}</span>
              </button>
            </div>
            <pre className="whitespace-pre-wrap rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/60 p-3.5 font-sans text-xs leading-relaxed text-[var(--text-main)]">
              {dossier.draftReply}
            </pre>
          </div>
        )}

        {dossier.officialLinks.length > 0 && (
          <div className="border-t border-[var(--border)] pt-3.5">
            <h4 className="text-xs font-semibold text-[var(--text-sub)]">
              Verified reference links
            </h4>
            <div className="mt-2 flex flex-wrap gap-2">
              {dossier.officialLinks.map((link, idx) => (
                <a
                  key={`${link.url}-${idx}`}
                  href={link.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex items-center gap-1 rounded-md border border-[var(--border)] bg-[var(--bg-muted)]/50 px-2.5 py-1 text-xs font-medium text-[var(--link)] hover:border-[var(--link)]"
                >
                  <span>{link.label}</span>
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                </a>
              ))}
            </div>
          </div>
        )}
      </div>
    </article>
  );
}
