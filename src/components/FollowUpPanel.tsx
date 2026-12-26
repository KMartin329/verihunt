"use client";

import { useState } from "react";
import type {
  FollowUpResponse,
  InvestigationDossier,
} from "@/lib/types/investigation";

interface FollowUpPanelProps {
  dossier: InvestigationDossier;
  customApiKey: string;
}

export function FollowUpPanel({ dossier, customApiKey }: FollowUpPanelProps) {
  const [message, setMessage] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<FollowUpResponse | null>(null);
  const [copied, setCopied] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (message.trim().length < 4) return;
    setLoading(true);
    setError(null);

    try {
      const headers: Record<string, string> = {
        "Content-Type": "application/json",
      };
      if (customApiKey.trim()) {
        headers["x-gemini-api-key"] = customApiKey.trim();
      }
      const res = await fetch("/api/followup", {
        method: "POST",
        headers,
        body: JSON.stringify({
          dossier,
          userMessage: message.trim(),
        }),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || "Follow-up check failed.");
      }
      setResult(json as FollowUpResponse);
    } catch (err) {
      setError(err instanceof Error ? err.message : String(err));
    } finally {
      setLoading(false);
    }
  };

  const handleCopySuggested = async () => {
    if (!result?.suggestedReply) return;
    await navigator.clipboard.writeText(result.suggestedReply);
    setCopied(true);
    setTimeout(() => setCopied(false), 2000);
  };

  return (
    <section
      aria-label="Follow-up reply checker"
      className="no-print rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-4 space-y-3"
    >
      <div>
        <h3 className="text-sm font-semibold text-[var(--text-main)]">
          Test their reply (or ask a follow-up)
        </h3>
        <p className="text-xs text-[var(--text-sub)]">
          If the recruiter or landlord replies, paste what they said here to see if it looks legit or like deflection.
        </p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2">
        <textarea
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder='Paste their reply here, e.g. "Our corporate email is down, message me on Telegram instead..."'
          className="w-full rounded border border-[var(--border-dark)] bg-[var(--bg-card)] p-2.5 text-xs text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--link)] focus:outline-none"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setMessage(
                "They replied: 'Our HR portal is undergoing upgrades today so we can't send an @stripe.com email. Please message our director on Telegram within 2 hours or we will move to the next candidate.'"
              )
            }
            className="text-xs text-[var(--link)] underline cursor-pointer"
          >
            Insert sample reply
          </button>

          <button
            type="submit"
            disabled={loading || message.trim().length < 4}
            className="rounded bg-[var(--btn-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--btn-text)] hover:bg-[var(--link-hover)] disabled:opacity-50 cursor-pointer"
          >
            {loading ? "Checking..." : "Check reply"}
          </button>
        </div>
      </form>

      {error && (
        <p
          role="alert"
          className="rounded border border-[var(--bad-border)] bg-[var(--bad-bg)] px-3 py-2 text-xs text-[var(--bad)]"
        >
          {error}
        </p>
      )}

      {result && (
        <div className="rounded border border-[var(--border)] bg-[var(--bg-muted)] p-3 text-xs space-y-2">
          <div className="flex items-center justify-between gap-2">
            <strong className="uppercase text-[var(--text-main)]">
              Risk change: {result.riskShift.replace("_", " ")} (
              {result.scoreDelta >= 0
                ? `+${result.scoreDelta}`
                : result.scoreDelta}{" "}
              pts)
            </strong>
          </div>

          <p className="text-[var(--text-main)]">{result.assessment}</p>

          {result.keyObservations.length > 0 && (
            <ul className="list-disc space-y-1 pl-4 text-[var(--text-sub)]">
              {result.keyObservations.map((obs, idx) => (
                <li key={idx}>{obs}</li>
              ))}
            </ul>
          )}

          <p className="text-[var(--text-main)]">
            <strong>Next step:</strong> {result.recommendedNextMove}
          </p>

          {result.suggestedReply && (
            <div className="border-t border-[var(--border)] pt-2 space-y-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--text-sub)]">
                  Suggested reply:
                </span>
                <button
                  type="button"
                  onClick={handleCopySuggested}
                  className="text-xs text-[var(--link)] underline cursor-pointer"
                >
                  {copied ? "Copied" : "Copy"}
                </button>
              </div>
              <p className="rounded border border-[var(--border)] bg-[var(--bg-card)] p-2 text-[var(--text-main)]">
                {result.suggestedReply}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
