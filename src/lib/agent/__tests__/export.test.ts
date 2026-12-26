import { describe, expect, it } from "vitest";
import { InvestigationDossierSchema } from "@/lib/types/investigation";
import { formatDossierAsMarkdown } from "../export";

describe("dossier schema & Markdown export", () => {
  it("validates a complete dossier and exports clean Markdown", () => {
    const sample = InvestigationDossierSchema.parse({
      verdict: "HIGH_RISK_SCAM",
      trustScore: 8,
      listingCategory: "recruiter_outreach",
      headline: "Impersonation scam spoofing Stripe recruiting",
      subjectName: "Stripe — Staff AI Systems Engineer (Fake Outreach)",
      summary:
        "The outreach uses an unregistered lookalike domain and pushes candidates to Telegram with a fake equipment check.",
      ghostJobSignals: {
        isGhostRisk: true,
        postingAgeDays: null,
        matchedOfficialAts: false,
        reason: "No matching Staff AI Systems Engineer role exists on Stripe's live Greenhouse board.",
      },
      evidenceChecks: [
        {
          id: "rdap-1",
          category: "domain",
          claim: "Recruiter domain registration",
          toolUsed: "inspect_domain_rdap",
          observation: "stripe-talent-onboarding.com returned HTTP 404 (not registered).",
          status: "fail",
          sourceUrl: "https://rdap.org/domain/stripe-talent-onboarding.com",
        },
      ],
      redFlags: [
        "Spoofed brand domain (stripe-talent-onboarding.com vs stripe.com)",
        "Requests Telegram screening and fake check equipment purchase",
      ],
      greenFlags: [],
      verificationQuestions: [
        {
          question: "Please send the official Greenhouse link from an @stripe.com address.",
          whyItWorks: "Impersonators cannot send DKIM/SPF-verified email from stripe.com.",
        },
      ],
      draftReply: "Hi Marcus, could you confirm this requisition from your official @stripe.com email?",
      officialLinks: [
        { label: "Official Stripe Greenhouse Board", url: "https://boards.greenhouse.io/stripe" },
      ],
    });

    const md = formatDossierAsMarkdown(sample, {
      turns: 2,
      toolCallsCount: 5,
      followUpPivots: 1,
      elapsedMs: 9400,
      model: "gemini-2.5-flash",
    });

    expect(md).toContain("# VeriHunt Forensic Dossier");
    expect(md).toContain("HIGH-RISK SCAM DETECTED");
    expect(md).toContain("8/100");
    expect(md).toContain("inspect_domain_rdap");
    expect(md).toContain("https://boards.greenhouse.io/stripe");
  });
});
