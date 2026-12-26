import {
  Type,
  type FunctionDeclaration,
  type GoogleGenAI,
} from "@google/genai";
import type {
  ToolExecutionResult,
  ToolName,
} from "@/lib/types/investigation";
import { verifyPhysicalAddressTool } from "./address-verify";
import { checkOfficialAtsBoardsTool } from "./ats-boards";
import { probeCompanyCareersTool } from "./careers-probe";
import { checkEmailAndDnsTool } from "./dns-email";
import { fetchWebpageTool } from "./fetch-webpage";
import { inspectDomainRdapTool } from "./rdap";
import { searchWebReputationTool } from "./reputation-search";
import { inspectSslCertificateTool } from "./ssl-cert";

export interface ToolRuntimeContext {
  ai: GoogleGenAI;
  model: string;
}

export const TOOL_DECLARATIONS: FunctionDeclaration[] = [
  {
    name: "fetch_webpage",
    description:
      "Fetches a public URL, traces redirects, extracts visible page text, contact emails, apply links, risky off-platform chat/form links (WhatsApp/Telegram/Google Forms), and detects ATS links (Greenhouse/Lever/Ashby/Workday).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        url: {
          type: Type.STRING,
          description: "The full http(s) URL to fetch and inspect.",
        },
      },
      required: ["url"],
    },
  },
  {
    name: "inspect_domain_rdap",
    description:
      "Queries the live RDAP registry (modern WHOIS) to check if a domain is actually registered, its exact registration date, age in days, and registrar. Crucial for catching newly registered scam domains (< 90 days) or fabricated domains.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        domain: {
          type: Type.STRING,
          description:
            "Domain name, email address, or URL (e.g., 'stripe-talent-onboarding.com' or 'stripe.com').",
        },
      },
      required: ["domain"],
    },
  },
  {
    name: "check_email_and_dns",
    description:
      "Checks live DNS MX, SPF, DMARC, and A records for a recruiter/landlord email or domain, detects disposable or free webmail providers, and runs brand-impersonation / typosquatting detection if officialCompanyDomain is supplied.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        emailOrDomain: {
          type: Type.STRING,
          description: "Email address or domain to verify in DNS.",
        },
        officialCompanyDomain: {
          type: Type.STRING,
          description:
            "Optional official domain of the claimed company (e.g., 'stripe.com') to test for impersonation or typosquatting.",
        },
      },
      required: ["emailOrDomain"],
    },
  },
  {
    name: "inspect_ssl_certificate",
    description:
      "Connects over TLS to port 443 of a domain to verify SSL certificate validity, issuer, certificate age in days, and SAN domains.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        domainOrUrl: {
          type: Type.STRING,
          description: "Hostname or URL to inspect TLS certificate for.",
        },
      },
      required: ["domainOrUrl"],
    },
  },
  {
    name: "check_official_ats_boards",
    description:
      "Queries live public Greenhouse, Lever, and Ashby ATS job board APIs for candidate company slugs to verify whether a claimed job actually exists on the company's real hiring board and how many days it has been open (detecting ghost jobs and impersonation scams).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        companySlugs: {
          type: Type.ARRAY,
          items: { type: Type.STRING },
          description:
            "Up to 3 lowercase ATS board slug guesses for the company (e.g., ['stripe'], ['linear', 'linearapp']).",
        },
        jobTitle: {
          type: Type.STRING,
          description: "The claimed job title to match against live openings.",
        },
      },
      required: ["companySlugs"],
    },
  },
  {
    name: "probe_company_careers",
    description:
      "Probes a company's official domain homepage, /careers, and /jobs pages to verify it is live and discover official ATS links (Greenhouse/Lever/Ashby slugs).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        companyDomain: {
          type: Type.STRING,
          description: "The company's official domain (e.g., 'stripe.com').",
        },
      },
      required: ["companyDomain"],
    },
  },
  {
    name: "verify_physical_address",
    description:
      "Geocodes a claimed office or rental street address via OpenStreetMap Nominatim to verify whether the address exists and whether its building type matches the claim (office vs residential vs post office/non-existent).",
    parameters: {
      type: Type.OBJECT,
      properties: {
        address: {
          type: Type.STRING,
          description: "Full street address and city/country to verify.",
        },
        expectedType: {
          type: Type.STRING,
          description: "Expected location type: 'office', 'residential', or 'any'.",
        },
      },
      required: ["address"],
    },
  },
  {
    name: "search_web_reputation",
    description:
      "Searches live web sources (Google Search grounding with public API fallback) to verify company legitimacy, find official domains, or uncover recruiter impersonation scams, rental scam patterns, or recent layoffs.",
    parameters: {
      type: Type.OBJECT,
      properties: {
        query: {
          type: Type.STRING,
          description:
            "Targeted search query (e.g., '\"stripe-talent-onboarding.com\" scam OR official Stripe careers email').",
        },
      },
      required: ["query"],
    },
  },
];

export async function executeTool(
  name: ToolName,
  args: Record<string, unknown>,
  ctx: ToolRuntimeContext
): Promise<{ result: ToolExecutionResult; durationMs: number }> {
  const started = Date.now();
  let result: ToolExecutionResult;

  try {
    switch (name) {
      case "fetch_webpage":
        result = await fetchWebpageTool(String(args.url ?? ""));
        break;
      case "inspect_domain_rdap":
        result = await inspectDomainRdapTool(String(args.domain ?? ""));
        break;
      case "check_email_and_dns":
        result = await checkEmailAndDnsTool(
          String(args.emailOrDomain ?? ""),
          typeof args.officialCompanyDomain === "string"
            ? args.officialCompanyDomain
            : undefined
        );
        break;
      case "inspect_ssl_certificate":
        result = await inspectSslCertificateTool(
          String(args.domainOrUrl ?? "")
        );
        break;
      case "check_official_ats_boards": {
        const rawSlugs = Array.isArray(args.companySlugs)
          ? args.companySlugs.map(String)
          : typeof args.companySlugs === "string"
            ? [args.companySlugs]
            : [];
        result = await checkOfficialAtsBoardsTool(
          rawSlugs,
          typeof args.jobTitle === "string" ? args.jobTitle : undefined
        );
        break;
      }
      case "probe_company_careers":
        result = await probeCompanyCareersTool(
          String(args.companyDomain ?? "")
        );
        break;
      case "verify_physical_address": {
        const expected =
          args.expectedType === "office" || args.expectedType === "residential"
            ? args.expectedType
            : "any";
        result = await verifyPhysicalAddressTool(
          String(args.address ?? ""),
          expected
        );
        break;
      }
      case "search_web_reputation":
        result = await searchWebReputationTool(String(args.query ?? ""), ctx);
        break;
      default:
        result = {
          ok: false,
          status: "error",
          summary: `Unknown tool requested: ${String(name)}`,
          data: { name, args },
        };
    }
  } catch (err) {
    result = {
      ok: false,
      status: "error",
      summary: `Unexpected tool error in ${name}: ${err instanceof Error ? err.message : String(err)}`,
      data: { error: String(err) },
    };
  }

  return { result, durationMs: Date.now() - started };
}
