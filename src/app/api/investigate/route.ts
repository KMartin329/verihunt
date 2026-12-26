import { NextRequest } from "next/server";
import { runInvestigationAgent } from "@/lib/agent/orchestrator";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  InvestigationInputSchema,
  type AgentStreamEvent,
} from "@/lib/types/investigation";

export const maxDuration = 60;
export const dynamic = "force-dynamic";

function getClientIp(req: NextRequest): string {
  const forwarded = req.headers.get("x-forwarded-for");
  if (forwarded) return forwarded.split(",")[0].trim();
  return req.headers.get("x-real-ip") ?? "local";
}

function formatFriendlyError(err: unknown): string {
  const msg = err instanceof Error ? err.message : String(err);
  if (/API_KEY_INVALID|API key not valid/i.test(msg)) {
    return "Your Gemini API key appears invalid. Verify GEMINI_API_KEY in .env.local / Vercel settings or update your key in the top-right Settings drawer.";
  }
  if (/429|RESOURCE_EXHAUSTED|quota/i.test(msg)) {
    return "Gemini free-tier rate limit reached. Wait ~30 seconds and retry, or enter your own free Gemini API key in Settings.";
  }
  return msg;
}

export async function POST(req: NextRequest) {
  const ip = getClientIp(req);
  const rate = checkRateLimit(`investigate:${ip}`, 15, 15 * 60 * 1000);
  if (!rate.allowed) {
    return Response.json(
      {
        error: `Rate limit reached. Please retry in ${rate.retryAfterSeconds}s.`,
      },
      {
        status: 429,
        headers: { "Retry-After": String(rate.retryAfterSeconds) },
      }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json(
      { error: "Invalid JSON request body." },
      { status: 400 }
    );
  }

  const parsed = InvestigationInputSchema.safeParse(body);
  if (!parsed.success) {
    const firstIssue = parsed.error.issues[0]?.message ?? "Invalid input.";
    return Response.json({ error: firstIssue }, { status: 400 });
  }

  const headerKey = req.headers.get("x-gemini-api-key")?.trim();
  const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim() || "";
  if (!apiKey) {
    return Response.json(
      {
        error:
          "No GEMINI_API_KEY configured. Add GEMINI_API_KEY to .env.local (or Vercel Environment Variables), or paste a free Google AI Studio key via the API Key button in the header.",
      },
      { status: 503 }
    );
  }

  const model = process.env.GEMINI_MODEL?.trim() || undefined;
  const fallbackModels = process.env.GEMINI_FALLBACK_MODELS?.split(",")
    .map((s) => s.trim())
    .filter(Boolean);
  const encoder = new TextEncoder();

  const stream = new ReadableStream({
    async start(controller) {
      let closed = false;
      const send = (event: AgentStreamEvent) => {
        if (closed) return;
        try {
          controller.enqueue(
            encoder.encode(`data: ${JSON.stringify(event)}\n\n`)
          );
        } catch {
          closed = true;
        }
      };

      try {
        await runInvestigationAgent({
          apiKey,
          model,
          fallbackModels,
          input: parsed.data,
          emit: send,
          signal: req.signal,
        });
      } catch (err) {
        if (!req.signal.aborted) {
          send({
            type: "error",
            message: formatFriendlyError(err),
          });
        }
      } finally {
        if (!closed) {
          closed = true;
          try {
            controller.close();
          } catch {
            // Stream already closed
          }
        }
      }
    },
  });

  return new Response(stream, {
    headers: {
      "Content-Type": "text/event-stream; charset=utf-8",
      "Cache-Control": "no-cache, no-transform",
      Connection: "keep-alive",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
