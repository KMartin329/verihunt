import {
  GoogleGenAI,
  Type,
  createPartFromFunctionResponse,
  type Content,
  type Part,
  type Schema,
} from "@google/genai";
import {
  InvestigationDossierSchema,
  TOOL_NAMES,
  type AgentStreamEvent,
  type InvestigationDossier,
  type InvestigationInput,
  type ToolName,
} from "@/lib/types/investigation";
import { TOOL_DECLARATIONS, executeTool } from "@/lib/tools/registry";
import { buildModelChain, runWithModelFallback } from "./models";
import { INVESTIGATOR_SYSTEM_PROMPT, SYNTHESIS_PROMPT } from "./prompts";

const MAX_TURNS = 5;
const SOFT_DEADLINE_MS = 45_000;

const DOSSIER_RESPONSE_SCHEMA: Schema = {
  type: Type.OBJECT,
  properties: {
    verdict: {
      type: Type.STRING,
      enum: [
        "VERIFIED_LEGIT",
        "LIKELY_GHOST_JOB",
        "SUSPICIOUS",
        "HIGH_RISK_SCAM",
      ],
    },
    trustScore: { type: Type.INTEGER },
    listingCategory: {
      type: Type.STRING,
      enum: ["job_posting", "recruiter_outreach", "rental_listing"],
    },
    headline: { type: Type.STRING },
    subjectName: { type: Type.STRING },
    summary: { type: Type.STRING },
    ghostJobSignals: {
      type: Type.OBJECT,
      properties: {
        isGhostRisk: { type: Type.BOOLEAN },
        postingAgeDays: { type: Type.INTEGER, nullable: true },
        matchedOfficialAts: { type: Type.BOOLEAN, nullable: true },
        reason: { type: Type.STRING },
      },
      required: ["isGhostRisk", "postingAgeDays", "matchedOfficialAts", "reason"],
    },
    evidenceChecks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          id: { type: Type.STRING },
          category: {
            type: Type.STRING,
            enum: [
              "domain",
              "email",
              "ssl",
              "ats",
              "company",
              "address",
              "reputation",
              "content",
            ],
          },
          claim: { type: Type.STRING },
          toolUsed: { type: Type.STRING },
          observation: { type: Type.STRING },
          status: {
            type: Type.STRING,
            enum: ["pass", "warn", "fail", "info"],
          },
          sourceUrl: { type: Type.STRING, nullable: true },
        },
        required: [
          "id",
          "category",
          "claim",
          "toolUsed",
          "observation",
          "status",
        ],
      },
    },
    redFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
    greenFlags: { type: Type.ARRAY, items: { type: Type.STRING } },
    verificationQuestions: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          question: { type: Type.STRING },
          whyItWorks: { type: Type.STRING },
        },
        required: ["question", "whyItWorks"],
      },
    },
    draftReply: { type: Type.STRING },
    officialLinks: {
      type: Type.ARRAY,
      items: {
        type: Type.OBJECT,
        properties: {
          label: { type: Type.STRING },
          url: { type: Type.STRING },
        },
        required: ["label", "url"],
      },
    },
  },
  required: [
    "verdict",
    "trustScore",
    "listingCategory",
    "headline",
    "subjectName",
    "summary",
    "ghostJobSignals",
    "evidenceChecks",
    "redFlags",
    "greenFlags",
    "verificationQuestions",
    "draftReply",
    "officialLinks",
  ],
};

function isValidToolName(name: string): name is ToolName {
  return (TOOL_NAMES as readonly string[]).includes(name);
}

function parsePlanLine(text: string): {
  listingType: string;
  targets: string[];
  steps: string[];
} | null {
  const match = text.match(/PLAN:\s*([^|\n]+)\|?\s*TARGETS:\s*([^|\n]+)\|?\s*STEPS:\s*([^\n]+)/i);
  if (!match) return null;
  const listingType = match[1].trim();
  const targets = match[2]
    .split(",")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
  const steps = match[3]
    .split(";")
    .map((s) => s.trim())
    .filter(Boolean)
    .slice(0, 6);
  if (steps.length === 0) return null;
  return { listingType, targets, steps };
}

function extractTextFromParts(parts?: Part[]): string {
  if (!Array.isArray(parts)) return "";
  return parts
    .map((p) => (typeof p.text === "string" ? p.text : ""))
    .filter(Boolean)
    .join("\n")
    .trim();
}

function stripJsonFences(raw: string): string {
  const trimmed = raw.trim();
  const fenced = trimmed.match(/^```(?:json)?\s*([\s\S]*?)\s*```$/i);
  return fenced ? fenced[1].trim() : trimmed;
}

function buildInitialUserParts(input: InvestigationInput): Part[] {
  const hintLine =
    input.contextHint !== "auto"
      ? `User hint for listing type: ${input.contextHint}.`
      : "Listing type: auto-detect (job_posting, recruiter_outreach, or rental_listing).";

  if (input.mode === "url") {
    return [
      {
        text: `${hintLine}\nInvestigate this URL thoroughly for ghost-job or scam indicators:\n${input.content.trim()}\n\nStart by planning your investigation and invoking fetch_webpage + domain/SSL checks in parallel, then pivot to ATS/careers/reputation/address checks based on what you uncover.`,
      },
    ];
  }

  if (input.mode === "image" && input.imageBase64 && input.imageMimeType) {
    const cleanBase64 = input.imageBase64.replace(/^data:[^;]+;base64,/, "");
    return [
      {
        inlineData: {
          mimeType: input.imageMimeType,
          data: cleanBase64,
        },
      },
      {
        text: `${hintLine}\nThe user uploaded a screenshot of a job posting, recruiter message, or rental listing.${input.content.trim() ? `\nAdditional note from user: ${input.content.trim()}` : ""}\nExtract all companies, domains, emails, URLs, job titles, addresses, salaries/prices, and red flags visible in the image, state your PLAN, and invoke your verification tools in parallel.`,
      },
    ];
  }

  return [
    {
      text: `${hintLine}\nInvestigate the following listing / email / outreach message:\n---\n${input.content.trim()}\n---\nExtract every verifiable entity (company, domains, emails, URLs, job title, street address), state your PLAN, and run your forensic verification tools in parallel.`,
    },
  ];
}

function normalizeDossier(raw: unknown): InvestigationDossier {
  // Clean nullable optional URLs cleanly before Zod validation
  if (raw && typeof raw === "object") {
    const obj = raw as Record<string, unknown>;
    if (Array.isArray(obj.evidenceChecks)) {
      obj.evidenceChecks = obj.evidenceChecks.map((check) => {
        if (!check || typeof check !== "object") return check;
        const c = { ...(check as Record<string, unknown>) };
        if (typeof c.sourceUrl !== "string" || !c.sourceUrl.startsWith("http")) {
          delete c.sourceUrl;
        }
        return c;
      });
    }
    if (Array.isArray(obj.officialLinks)) {
      obj.officialLinks = obj.officialLinks.filter(
        (item) =>
          item &&
          typeof item === "object" &&
          typeof (item as { url?: unknown }).url === "string" &&
          ((item as { url: string }).url.startsWith("https://") ||
            (item as { url: string }).url.startsWith("http://"))
      );
    }
    if (typeof obj.trustScore === "number") {
      obj.trustScore = Math.max(0, Math.min(100, Math.round(obj.trustScore)));
    }
  }
  return InvestigationDossierSchema.parse(raw);
}

export interface RunAgentOptions {
  apiKey: string;
  model?: string;
  fallbackModels?: string[];
  input: InvestigationInput;
  emit: (event: AgentStreamEvent) => void;
  signal?: AbortSignal;
}

export async function runInvestigationAgent(
  opts: RunAgentOptions
): Promise<InvestigationDossier> {
  const { apiKey, model, fallbackModels, input, emit, signal } = opts;
  const ai = new GoogleGenAI({ apiKey });
  const startedAt = Date.now();
  let activeModelChain =
    fallbackModels && fallbackModels.length > 0
      ? buildModelChain(model, fallbackModels.join(","))
      : buildModelChain(model);
  let activeModel = activeModelChain[0];

  const contents: Content[] = [
    {
      role: "user",
      parts: buildInitialUserParts(input),
    },
  ];

  let turns = 0;
  let toolCallsCount = 0;
  let followUpPivots = 0;
  let planEmitted = false;

  emit({
    type: "status",
    message:
      input.mode === "image"
        ? `Inspecting screenshot with ${activeModel} and building investigation plan...`
        : `Analyzing submission with ${activeModel} and planning live checks...`,
    turn: 1,
    elapsedMs: 0,
  });

  for (let turn = 1; turn <= MAX_TURNS; turn++) {
    if (signal?.aborted) {
      throw new Error("Investigation cancelled by client.");
    }
    if (Date.now() - startedAt > SOFT_DEADLINE_MS) {
      emit({
        type: "status",
        message: "Time budget reached — synthesizing gathered evidence...",
        turn,
        elapsedMs: Date.now() - startedAt,
      });
      break;
    }

    turns = turn;

    const turnResult = await runWithModelFallback(
      activeModelChain,
      (candidateModel) =>
        ai.models.generateContent({
          model: candidateModel,
          contents,
          config: {
            systemInstruction: INVESTIGATOR_SYSTEM_PROMPT,
            tools: [{ functionDeclarations: TOOL_DECLARATIONS }],
            temperature: 0.2,
          },
        }),
      {
        signal,
        perModelTimeoutMs: 20_000,
        onFallback: (failedModel, nextModel) => {
          emit({
            type: "status",
            message: `${failedModel} busy/quota-limited — switching automatically to ${nextModel}...`,
            turn,
            elapsedMs: Date.now() - startedAt,
          });
        },
      }
    );

    const response = turnResult.value;
    activeModel = turnResult.modelUsed;
    activeModelChain = turnResult.remainingModels;

    const candidateContent = response.candidates?.[0]?.content;
    if (candidateContent) {
      contents.push(candidateContent);
    }

    const reasoningText = extractTextFromParts(candidateContent?.parts);
    if (reasoningText) {
      if (!planEmitted) {
        const parsedPlan = parsePlanLine(reasoningText);
        if (parsedPlan) {
          planEmitted = true;
          emit({
            type: "plan",
            listingType: parsedPlan.listingType,
            targets: parsedPlan.targets,
            steps: parsedPlan.steps,
            turn,
          });
        }
      }

      const cleanedThought = reasoningText
        .replace(/^PLAN:[^\n]*\n?/im, "")
        .trim();
      if (cleanedThought) {
        emit({
          type: "thought",
          text: cleanedThought,
          turn,
          isFollowUp: turn >= 2,
        });
      }
    }

    const calls = response.functionCalls ?? [];
    if (calls.length === 0) {
      // Agent concluded tool gathering
      break;
    }

    const isFollowUp = turn >= 2;
    if (isFollowUp) {
      followUpPivots += 1;
    }

    emit({
      type: "status",
      message: isFollowUp
        ? `Autonomous follow-up (Turn ${turn}): cross-checking ${calls.length} newly discovered lead(s)...`
        : `Running ${calls.length} forensic verification tool(s) in parallel...`,
      turn,
      elapsedMs: Date.now() - startedAt,
    });

    const toolEntries = calls.map((call, idx) => {
      const callId = call.id || `turn${turn}_call${idx}_${call.name ?? "tool"}`;
      const rawName = call.name ?? "";
      const args = (call.args ?? {}) as Record<string, unknown>;
      return { call, callId, rawName, args };
    });

    // Emit tool_start for every call before running in parallel
    for (const entry of toolEntries) {
      if (isValidToolName(entry.rawName)) {
        emit({
          type: "tool_start",
          callId: entry.callId,
          toolName: entry.rawName,
          args: entry.args,
          turn,
          isFollowUp,
        });
      }
    }

    // Execute all tool calls in parallel, streaming each result immediately on completion
    const responseParts: Part[] = await Promise.all(
      toolEntries.map(async (entry) => {
        toolCallsCount += 1;
        if (!isValidToolName(entry.rawName)) {
          return createPartFromFunctionResponse(entry.callId, entry.rawName, {
            ok: false,
            error: `Tool "${entry.rawName}" does not exist.`,
          });
        }

        const { result, durationMs } = await executeTool(
          entry.rawName,
          entry.args,
          { ai, model: activeModel }
        );

        emit({
          type: "tool_result",
          callId: entry.callId,
          toolName: entry.rawName,
          status: result.status,
          summary: result.summary,
          durationMs,
          data: result.data,
          sourceUrl: result.sourceUrl,
        });

        return createPartFromFunctionResponse(entry.callId, entry.rawName, {
          ok: result.ok,
          status: result.status,
          summary: result.summary,
          sourceUrl: result.sourceUrl ?? null,
          data: result.data,
        });
      })
    );

    contents.push({
      role: "user",
      parts: responseParts,
    });
  }

  // Final structured synthesis turn
  emit({
    type: "status",
    message: "Cross-examining all evidence and compiling Forensic Verdict Dossier...",
    turn: turns + 1,
    elapsedMs: Date.now() - startedAt,
  });

  contents.push({
    role: "user",
    parts: [{ text: SYNTHESIS_PROMPT }],
  });

  const finalTurn = await runWithModelFallback(
    activeModelChain,
    (candidateModel) =>
      ai.models.generateContent({
        model: candidateModel,
        contents,
        config: {
          systemInstruction: INVESTIGATOR_SYSTEM_PROMPT,
          responseMimeType: "application/json",
          responseSchema: DOSSIER_RESPONSE_SCHEMA,
          temperature: 0.1,
        },
      }),
    {
      signal,
      perModelTimeoutMs: 20_000,
      onFallback: (failedModel, nextModel) => {
        emit({
          type: "status",
          message: `${failedModel} unavailable during synthesis — falling back to ${nextModel}...`,
          turn: turns + 1,
          elapsedMs: Date.now() - startedAt,
        });
      },
    }
  );

  activeModel = finalTurn.modelUsed;
  const rawJsonText = stripJsonFences(finalTurn.value.text ?? "");
  if (!rawJsonText) {
    throw new Error("Gemini returned an empty final dossier response.");
  }

  let parsed: unknown;
  try {
    parsed = JSON.parse(rawJsonText);
  } catch (err) {
    throw new Error(
      `Failed to parse structured dossier JSON: ${err instanceof Error ? err.message : String(err)}`
    );
  }

  const dossier = normalizeDossier(parsed);

  emit({
    type: "verdict",
    dossier,
    stats: {
      turns,
      toolCallsCount,
      followUpPivots,
      elapsedMs: Date.now() - startedAt,
      model: activeModel,
    },
  });

  return dossier;
}
