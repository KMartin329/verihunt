"use client";

import { useState } from "react";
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
  { label: string; tone: "ok" | "warn" | "bad" }
> = {
  VERIFIED_LEGIT: { label: "Looks legitimate", tone: "ok" },
  LIKELY_GHOST_JOB: { label: "Likely ghost job", tone: "warn" },
  SUSPICIOUS: { label: "Suspicious — verify before replying", tone: "warn" },
  HIGH_RISK_SCAM: { label: "High-risk scam", tone: "bad" },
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
  const barColor =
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
      {/* Main Verdict Summary Box */}
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-4 space-y-3">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="space-y-1">
            <div className="flex flex-wrap items-center gap-2">
              <span
                className={`rounded border px-2 py-0.5 text-xs font-semibold ${toneClasses(meta.tone)}`}
              >
                {meta.label}
              </span>
              <span className="mono text-xs text-[var(--text-muted)]">
                {dossier.listingCategory.replace("_", " ")}
              </span>
            </div>
            <h2 className="text-lg font-semibold text-[var(--text-main)]">
              {dossier.headline}
            </h2>
          </div>

          <div className="text-right">
            <div
              className="mono text-2xl font-bold leading-none"
              style={{ color: barColor }}
            >
              {dossier.trustScore}
              <span className="text-sm font-normal text-[var(--text-muted)]">
                /100
              </span>
            </div>
            <div className="mt-1 text-[11px] text-[var(--text-muted)]">
              Trust score
            </div>
          </div>
        </div>

        {/* Plain progress bar */}
        <div
          className="h-2 w-full overflow-hidden rounded bg-[var(--bg-muted)]"
          aria-hidden="true"
        >
          <div
            className="h-full"
            style={{
              width: `${Math.max(0, Math.min(100, dossier.trustScore))}%`,
              backgroundColor: barColor,
            }}
          />
        </div>

        <p className="text-sm text-[var(--text-sub)]">{dossier.summary}</p>

        {/* Export actions */}
        <div className="no-print flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border)] pt-3 text-xs">
          <span className="text-[var(--text-muted)]">
            Subject:{" "}
            <strong className="text-[var(--text-main)]">
              {dossier.subjectName}
            </strong>
          </span>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={handleCopyMarkdown}
              className="rounded border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs text-[var(--text-main)] hover:border-[var(--link)] cursor-pointer"
            >
              {copiedMd ? "Copied markdown" : "Copy markdown"}
            </button>
            <button
              type="button"
              onClick={handleDownloadJson}
              className="rounded border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs text-[var(--text-main)] hover:border-[var(--link)] cursor-pointer"
            >
              Download JSON
            </button>
            <button
              type="button"
              onClick={() => window.print()}
              className="rounded border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs text-[var(--text-main)] hover:border-[var(--link)] cursor-pointer"
            >
              Print / PDF
            </button>
          </div>
        </div>
      </div>

      {/* Ghost Job Check */}
      {dossier.listingCategory !== "rental_listing" && (
        <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-4 text-sm space-y-1.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="font-semibold text-[var(--text-main)]">
              Ghost-job &amp; ATS check
            </h3>
            <div className="mono flex flex-wrap gap-2 text-xs">
              {dossier.ghostJobSignals.matchedOfficialAts !== null && (
                <span
                  className={`rounded border px-1.5 py-0.5 ${
                    dossier.ghostJobSignals.matchedOfficialAts
                      ? toneClasses("ok")
                      : toneClasses("bad")
                  }`}
                >
                  ATS:{" "}
                  {dossier.ghostJobSignals.matchedOfficialAts
                    ? "found"
                    : "not found"}
                </span>
              )}
              {dossier.ghostJobSignals.postingAgeDays !== null && (
                <span className="rounded border border-[var(--border)] bg-[var(--bg-muted)] px-1.5 py-0.5 text-[var(--text-sub)]">
                  Age: {dossier.ghostJobSignals.postingAgeDays}d
                </span>
              )}
            </div>
          </div>
          <p className="text-xs text-[var(--text-sub)]">
            {dossier.ghostJobSignals.reason}
          </p>
        </div>
      )}

      {/* Red Flags & Green Flags */}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="rounded-md border border-[var(--bad-border)] bg-[var(--bg-card)] p-4">
          <h3 className="text-sm font-semibold text-[var(--bad)]">
            Red flags ({dossier.redFlags.length})
          </h3>
          {dossier.redFlags.length === 0 ? (
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              None found.
            </p>
          ) : (
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-[var(--text-main)]">
              {dossier.redFlags.map((flag, idx) => (
                <li key={idx}>{flag}</li>
              ))}
            </ul>
          )}
        </div>

        <div className="rounded-md border border-[var(--ok-border)] bg-[var(--bg-card)] p-4">
          <h3 className="text-sm font-semibold text-[var(--ok)]">
            Green flags ({dossier.greenFlags.length})
          </h3>
          {dossier.greenFlags.length === 0 ? (
            <p className="mt-1.5 text-xs text-[var(--text-muted)]">
              None verified.
            </p>
          ) : (
            <ul className="mt-2 list-disc space-y-1.5 pl-4 text-xs text-[var(--text-main)]">
              {dossier.greenFlags.map((flag, idx) => (
                <li key={idx}>{flag}</li>
              ))}
            </ul>
          )}
        </div>
      </div>

      {/* Plain HTML Table for Evidence Checks */}
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] overflow-hidden">
        <div className="border-b border-[var(--border)] bg-[var(--bg-muted)] px-4 py-2">
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Evidence checks ({dossier.evidenceChecks.length})
          </h3>
        </div>
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-xs">
            <thead>
              <tr className="border-b border-[var(--border)] bg-[var(--bg-muted)]/60 text-[var(--text-sub)]">
                <th className="px-3 py-2 font-medium">Status</th>
                <th className="px-3 py-2 font-medium">Check</th>
                <th className="px-3 py-2 font-medium">What was found</th>
                <th className="px-3 py-2 font-medium">Tool</th>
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

                return (
                  <tr key={check.id} className="align-top">
                    <td className="px-3 py-2.5 whitespace-nowrap">
                      <span
                        className={`mono rounded border px-1.5 py-0.5 text-[10px] font-semibold uppercase ${toneClasses(tone)}`}
                      >
                        {check.status}
                      </span>
                    </td>
                    <td className="px-3 py-2.5 font-medium text-[var(--text-main)]">
                      {check.claim}
                    </td>
                    <td className="px-3 py-2.5 text-[var(--text-sub)]">
                      <p>{check.observation}</p>
                      {check.sourceUrl && (
                        <a
                          href={check.sourceUrl}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="mono mt-1 inline-block text-[11px] text-[var(--link)] underline"
                        >
                          Open source
                        </a>
                      )}
                    </td>
                    <td className="mono px-3 py-2.5 text-[11px] text-[var(--text-muted)] whitespace-nowrap">
                      {check.toolUsed}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>

      {/* Questions & Suggested Reply */}
      <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-4 space-y-4">
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Questions to ask before sharing personal info
          </h3>
          <ol className="mt-2 list-decimal space-y-2 pl-4 text-xs">
            {dossier.verificationQuestions.map((item, idx) => (
              <li key={idx} className="text-[var(--text-main)]">
                <span className="font-medium">“{item.question}”</span>
                <p className="mt-0.5 text-[var(--text-sub)]">
                  Why: {item.whyItWorks}
                </p>
              </li>
            ))}
          </ol>
        </div>

        {dossier.draftReply && (
          <div className="border-t border-[var(--border)] pt-3 space-y-1.5">
            <div className="flex items-center justify-between gap-2">
              <h4 className="text-sm font-semibold text-[var(--text-main)]">
                Draft verification message
              </h4>
              <button
                type="button"
                onClick={handleCopyReply}
                className="no-print rounded border border-[var(--border)] bg-[var(--bg-muted)] px-2.5 py-1 text-xs text-[var(--text-main)] hover:border-[var(--link)] cursor-pointer"
              >
                {copiedReply ? "Copied" : "Copy"}
              </button>
            </div>
            <pre className="whitespace-pre-wrap rounded border border-[var(--border)] bg-[var(--bg-muted)] p-3 font-sans text-xs text-[var(--text-main)]">
              {dossier.draftReply}
            </pre>
          </div>
        )}

        {dossier.officialLinks.length > 0 && (
          <div className="border-t border-[var(--border)] pt-3">
            <h4 className="text-xs font-semibold text-[var(--text-sub)]">
              Reference links
            </h4>
            <ul className="mt-1.5 flex flex-wrap gap-x-4 gap-y-1 text-xs">
              {dossier.officialLinks.map((link, idx) => (
                <li key={`${link.url}-${idx}`}>
                  <a
                    href={link.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="text-[var(--link)] underline"
                  >
                    {link.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        )}
      </div>
    </article>
  );
}
