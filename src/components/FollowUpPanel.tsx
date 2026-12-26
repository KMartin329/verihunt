"use client";

import { useState } from "react";
import { Check, Copy, Loader2, MessageSquare, Send } from "lucide-react";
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
      className="no-print card p-4 sm:p-5 space-y-3"
    >
      <div className="flex items-start gap-2.5">
        <MessageSquare
          className="mt-0.5 h-4 w-4 shrink-0 text-[var(--link)]"
          aria-hidden="true"
        />
        <div>
          <h3 className="text-sm font-semibold text-[var(--text-main)]">
            Test their reply (or ask a follow-up)
          </h3>
          <p className="text-xs text-[var(--text-sub)]">
            If the recruiter or landlord replies to your verification questions, paste what they wrote to re-score the risk live.
          </p>
        </div>
      </div>

      <form onSubmit={handleSubmit} className="space-y-2.5">
        <textarea
          rows={3}
          value={message}
          onChange={(e) => setMessage(e.target.value)}
          placeholder='Paste their reply here, e.g. "Our corporate email is down, message me on Telegram instead..."'
          className="w-full rounded-lg border border-[var(--border-dark)] bg-[var(--bg-card)] p-3 text-xs leading-relaxed text-[var(--text-main)] placeholder:text-[var(--text-muted)] focus:border-[var(--link)] focus:outline-none focus:ring-2 focus:ring-[var(--info-border)]"
        />

        <div className="flex flex-wrap items-center justify-between gap-2">
          <button
            type="button"
            onClick={() =>
              setMessage(
                "They replied: 'Our HR portal is undergoing upgrades today so we can't send an @stripe.com email. Please message our director on Telegram within 2 hours or we will move to the next candidate.'"
              )
            }
            className="text-xs font-medium text-[var(--link)] hover:underline cursor-pointer"
          >
            Insert sample reply
          </button>

          <button
            type="submit"
            disabled={loading || message.trim().length < 4}
            className="inline-flex items-center gap-1.5 rounded-md bg-[var(--btn-bg)] px-3.5 py-1.5 text-xs font-medium text-[var(--btn-text)] hover:bg-[var(--link-hover)] disabled:opacity-50 cursor-pointer"
          >
            {loading ? (
              <>
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
                <span>Checking...</span>
              </>
            ) : (
              <>
                <Send className="h-3.5 w-3.5" />
                <span>Check reply</span>
              </>
            )}
          </button>
        </div>
      </form>

      {error && (
        <p
          role="alert"
          className="rounded-md border border-[var(--bad-border)] bg-[var(--bad-bg)] px-3 py-2 text-xs text-[var(--bad)]"
        >
          {error}
        </p>
      )}

      {result && (
        <div className="rounded-lg border border-[var(--border)] bg-[var(--bg-muted)]/60 p-3.5 text-xs space-y-2.5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span
              className={`mono rounded border px-2 py-0.5 text-[11px] font-semibold uppercase ${
                result.riskShift === "safer"
                  ? "border-[var(--ok-border)] bg-[var(--ok-bg)] text-[var(--ok)]"
                  : result.riskShift === "unchanged"
                    ? "border-[var(--info-border)] bg-[var(--info-bg)] text-[var(--info)]"
                    : "border-[var(--bad-border)] bg-[var(--bad-bg)] text-[var(--bad)]"
              }`}
            >
              Risk change: {result.riskShift.replace("_", " ")} (
              {result.scoreDelta >= 0
                ? `+${result.scoreDelta}`
                : result.scoreDelta}{" "}
              pts)
            </span>
          </div>

          <p className="leading-relaxed text-[var(--text-main)]">
            {result.assessment}
          </p>

          {result.keyObservations.length > 0 && (
            <ul className="list-disc space-y-1 pl-4 text-[var(--text-sub)]">
              {result.keyObservations.map((obs, idx) => (
                <li key={idx}>{obs}</li>
              ))}
            </ul>
          )}

          <div className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-2.5 text-[var(--text-main)]">
            <strong>Next step:</strong> {result.recommendedNextMove}
          </div>

          {result.suggestedReply && (
            <div className="space-y-1.5 pt-1">
              <div className="flex items-center justify-between">
                <span className="font-medium text-[var(--text-sub)]">
                  Suggested reply
                </span>
                <button
                  type="button"
                  onClick={handleCopySuggested}
                  className="inline-flex items-center gap-1 text-xs text-[var(--link)] hover:underline cursor-pointer"
                >
                  {copied ? (
                    <Check className="h-3 w-3 text-[var(--ok)]" />
                  ) : (
                    <Copy className="h-3 w-3" />
                  )}
                  <span>{copied ? "Copied" : "Copy"}</span>
                </button>
              </div>
              <p className="rounded-md border border-[var(--border)] bg-[var(--bg-card)] p-2.5 leading-relaxed text-[var(--text-main)]">
                {result.suggestedReply}
              </p>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
