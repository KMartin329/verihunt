import { GoogleGenAI, Type, type Schema } from "@google/genai";
import { NextRequest } from "next/server";
import { FOLLOWUP_SYSTEM_PROMPT } from "@/lib/agent/prompts";
import { checkRateLimit } from "@/lib/security/rate-limit";
import {
  FollowUpRequestSchema,
  FollowUpResponseSchema,
} from "@/lib/types/investigation";

export const maxDuration = 30;
export const dynamic = "force-dynamic";

const FOLLOWUP_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    assessment: { type: Type.STRING },
    riskShift: {
      type: Type.STRING,
      enum: ["safer", "unchanged", "riskier", "confirmed_scam"],
    },
    scoreDelta: { type: Type.INTEGER },
    keyObservations: { type: Type.ARRAY, items: { type: Type.STRING } },
    recommendedNextMove: { type: Type.STRING },
    suggestedReply: { type: Type.STRING },
  },
  required: [
    "assessment",
    "riskShift",
    "scoreDelta",
    "keyObservations",
    "recommendedNextMove",
    "suggestedReply",
  ],
};

export async function POST(req: NextRequest) {
  const forwarded = req.headers.get("x-forwarded-for");
  const ip = forwarded
    ? forwarded.split(",")[0].trim()
    : (req.headers.get("x-real-ip") ?? "local");

  const rate = checkRateLimit(`followup:${ip}`, 25, 15 * 60 * 1000);
  if (!rate.allowed) {
    return Response.json(
      { error: `Rate limit reached. Retry in ${rate.retryAfterSeconds}s.` },
      { status: 429 }
    );
  }

  let body: unknown;
  try {
    body = await req.json();
  } catch {
    return Response.json({ error: "Invalid JSON body." }, { status: 400 });
  }

  const parsed = FollowUpRequestSchema.safeParse(body);
  if (!parsed.success) {
    return Response.json(
      { error: parsed.error.issues[0]?.message ?? "Invalid follow-up request." },
      { status: 400 }
    );
  }

  const headerKey = req.headers.get("x-gemini-api-key")?.trim();
  const apiKey = headerKey || process.env.GEMINI_API_KEY?.trim() || "";
  if (!apiKey) {
    return Response.json(
      { error: "No GEMINI_API_KEY configured on server or provided in Settings." },
      { status: 503 }
    );
  }

  const model = process.env.GEMINI_MODEL?.trim() || "gemini-3.5-flash-lite";

  try {
    const ai = new GoogleGenAI({ apiKey });
    const callModel = () =>
      ai.models.generateContent({
        model,
        contents: `EXISTING FORENSIC DOSSIER:\n${JSON.stringify(parsed.data.dossier, null, 2)}\n\nNEW USER QUESTION OR RECRUITER/LANDLORD REPLY:\n${parsed.data.userMessage}`,
        config: {
          systemInstruction: FOLLOWUP_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseSchema: FOLLOWUP_SCHEMA,
          temperature: 0.2,
        },
      });

    let response;
    try {
      response = await callModel();
    } catch (firstErr) {
      const m = firstErr instanceof Error ? firstErr.message : String(firstErr);
      if (!/429|RESOURCE_EXHAUSTED|503|UNAVAILABLE/i.test(m)) throw firstErr;
      await new Promise((r) => setTimeout(r, 2200));
      response = await callModel();
    }

    const rawText = (response.text ?? "").trim();
    const cleaned = rawText
      .replace(/^```(?:json)?\s*/i, "")
      .replace(/\s*```$/i, "");
    const rawObj = JSON.parse(cleaned) as Record<string, unknown>;
    if (typeof rawObj.scoreDelta === "number") {
      rawObj.scoreDelta = Math.max(-50, Math.min(30, Math.round(rawObj.scoreDelta)));
    }
    const validated = FollowUpResponseSchema.parse(rawObj);

    return Response.json(validated);
  } catch (err) {
    const msg = err instanceof Error ? err.message : String(err);
    return Response.json(
      { error: `Follow-up evaluation failed: ${msg}` },
      { status: 500 }
    );
  }
}
