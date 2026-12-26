import { z } from "zod";

export const TOOL_NAMES = [
  "fetch_webpage",
  "inspect_domain_rdap",
  "check_email_and_dns",
  "inspect_ssl_certificate",
  "check_official_ats_boards",
  "probe_company_careers",
  "verify_physical_address",
  "search_web_reputation",
] as const;

export type ToolName = (typeof TOOL_NAMES)[number];

export type ToolStatus = "pass" | "warn" | "fail" | "info" | "error";

export interface ToolExecutionResult {
  ok: boolean;
  status: ToolStatus;
  summary: string;
  data: Record<string, unknown>;
  sourceUrl?: string;
}

export const InvestigationInputSchema = z
  .object({
    mode: z.enum(["url", "text", "image"]),
    content: z.string().max(15000, "Input text is too long (max 15,000 characters).").default(""),
    imageBase64: z.string().max(5_800_000, "Image exceeds 4 MB limit.").optional(),
    imageMimeType: z
      .enum(["image/png", "image/jpeg", "image/webp"])
      .optional(),
    contextHint: z
      .enum(["auto", "job", "recruiter", "rental"])
      .default("auto"),
  })
  .superRefine((val, ctx) => {
    if (val.mode === "url" && val.content.trim().length < 4) {
      ctx.addIssue({
        code: "custom",
        message: "Please enter a valid listing or company URL.",
        path: ["content"],
      });
    }
    if (val.mode === "text" && val.content.trim().length < 15) {
      ctx.addIssue({
        code: "custom",
        message: "Please paste at least 15 characters of the listing, email, or message.",
        path: ["content"],
      });
    }
    if (val.mode === "image" && (!val.imageBase64 || !val.imageMimeType)) {
      ctx.addIssue({
        code: "custom",
        message: "Please upload a PNG, JPEG, or WebP screenshot to investigate.",
        path: ["imageBase64"],
      });
    }
  });

export type InvestigationInput = z.infer<typeof InvestigationInputSchema>;

export const EvidenceCheckSchema = z.object({
  id: z.string(),
  category: z.enum([
    "domain",
    "email",
    "ssl",
    "ats",
    "company",
    "address",
    "reputation",
    "content",
  ]),
  claim: z.string(),
  toolUsed: z.string(),
  observation: z.string(),
  status: z.enum(["pass", "warn", "fail", "info"]),
  sourceUrl: z.string().optional(),
});

export type EvidenceCheck = z.infer<typeof EvidenceCheckSchema>;

export const GhostJobSignalsSchema = z.object({
  isGhostRisk: z.boolean(),
  postingAgeDays: z.number().nullable(),
  matchedOfficialAts: z.boolean().nullable(),
  reason: z.string(),
});

export const VerificationQuestionSchema = z.object({
  question: z.string(),
  whyItWorks: z.string(),
});

export const OfficialLinkSchema = z.object({
  label: z.string(),
  url: z.string(),
});

export const VerdictLevelSchema = z.enum([
  "VERIFIED_LEGIT",
  "LIKELY_GHOST_JOB",
  "SUSPICIOUS",
  "HIGH_RISK_SCAM",
]);

export type VerdictLevel = z.infer<typeof VerdictLevelSchema>;

export const ListingCategorySchema = z.enum([
  "job_posting",
  "recruiter_outreach",
  "rental_listing",
]);

export type ListingCategory = z.infer<typeof ListingCategorySchema>;

export const InvestigationDossierSchema = z.object({
  verdict: VerdictLevelSchema,
  trustScore: z.number().min(0).max(100),
  listingCategory: ListingCategorySchema,
  headline: z.string(),
  subjectName: z.string(),
  summary: z.string(),
  ghostJobSignals: GhostJobSignalsSchema,
  evidenceChecks: z.array(EvidenceCheckSchema),
  redFlags: z.array(z.string()),
  greenFlags: z.array(z.string()),
  verificationQuestions: z.array(VerificationQuestionSchema),
  draftReply: z.string(),
  officialLinks: z.array(OfficialLinkSchema),
});

export type InvestigationDossier = z.infer<typeof InvestigationDossierSchema>;

export interface RunStats {
  turns: number;
  toolCallsCount: number;
  followUpPivots: number;
  elapsedMs: number;
  model: string;
}

export interface ToolTraceItem {
  callId: string;
  toolName: ToolName;
  args: Record<string, unknown>;
  turn: number;
  isFollowUp: boolean;
  state: "running" | "done";
  status?: ToolStatus;
  summary?: string;
  durationMs?: number;
  data?: Record<string, unknown>;
  sourceUrl?: string;
}

export type AgentStreamEvent =
  | { type: "status"; message: string; turn: number; elapsedMs: number }
  | {
      type: "plan";
      listingType: string;
      targets: string[];
      steps: string[];
      turn: number;
    }
  | { type: "thought"; text: string; turn: number; isFollowUp: boolean }
  | {
      type: "tool_start";
      callId: string;
      toolName: ToolName;
      args: Record<string, unknown>;
      turn: number;
      isFollowUp: boolean;
    }
  | {
      type: "tool_result";
      callId: string;
      toolName: ToolName;
      status: ToolStatus;
      summary: string;
      durationMs: number;
      data: Record<string, unknown>;
      sourceUrl?: string;
    }
  | {
      type: "verdict";
      dossier: InvestigationDossier;
      stats: RunStats;
    }
  | {
      type: "error";
      message: string;
      recoverable?: boolean;
    };

export const FollowUpRequestSchema = z.object({
  dossier: InvestigationDossierSchema,
  userMessage: z.string().min(4).max(5000),
});

export const FollowUpResponseSchema = z.object({
  assessment: z.string(),
  riskShift: z.enum(["safer", "unchanged", "riskier", "confirmed_scam"]),
  scoreDelta: z.number().min(-50).max(30),
  keyObservations: z.array(z.string()),
  recommendedNextMove: z.string(),
  suggestedReply: z.string(),
});

export type FollowUpResponse = z.infer<typeof FollowUpResponseSchema>;

export interface SavedInvestigation {
  id: string;
  createdAt: string;
  inputPreview: string;
  inputMode: "url" | "text" | "image";
  dossier: InvestigationDossier;
  stats: RunStats;
  trace: ToolTraceItem[];
}
