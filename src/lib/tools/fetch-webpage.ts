import * as cheerio from "cheerio";
import { safeFetch } from "@/lib/security/ssrf";
import type { ToolExecutionResult } from "@/lib/types/investigation";
import { extractHostname, getRegistrableDomain } from "./domain-utils";

const EMAIL_REGEX = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;

const ATS_PATTERNS: Array<{
  provider: "greenhouse" | "lever" | "ashby" | "workday" | "smartrecruiters";
  regex: RegExp;
}> = [
  {
    provider: "greenhouse",
    regex: /(?:boards|job-boards)\.greenhouse\.io\/([a-z0-9_-]+)/i,
  },
  {
    provider: "lever",
    regex: /jobs\.lever\.co\/([a-z0-9_-]+)/i,
  },
  {
    provider: "ashby",
    regex: /jobs\.ashbyhq\.com\/([a-z0-9_-]+)/i,
  },
  {
    provider: "workday",
    regex: /([a-z0-9-]+)\.wd\d+\.myworkdayjobs\.com/i,
  },
  {
    provider: "smartrecruiters",
    regex: /jobs\.smartrecruiters\.com\/([a-z0-9_-]+)/i,
  },
];

const RISKY_APPLY_HOSTS = [
  "forms.gle",
  "docs.google.com",
  "wa.me",
  "whatsapp.com",
  "t.me",
  "telegram.me",
  "bit.ly",
  "tinyurl.com",
  "jotform.com",
];

export interface ParsedWebpageEvidence {
  title: string;
  metaDescription: string;
  canonicalUrl: string | null;
  emails: string[];
  applyLinks: string[];
  riskyLinks: string[];
  detectedAts: Array<{ provider: string; slug: string; url: string }>;
  textExcerpt: string;
}

export function parseHtmlEvidence(
  html: string,
  baseUrl: string
): ParsedWebpageEvidence {
  const $ = cheerio.load(html);

  const title = $("title").first().text().trim().replace(/\s+/g, " ");
  const metaDescription =
    $('meta[name="description"]').attr("content")?.trim() ??
    $('meta[property="og:description"]').attr("content")?.trim() ??
    "";
  const canonicalUrl = $('link[rel="canonical"]').attr("href")?.trim() ?? null;

  const emails = new Set<string>();
  const applyLinks = new Set<string>();
  const riskyLinks = new Set<string>();
  const detectedAtsMap = new Map<
    string,
    { provider: string; slug: string; url: string }
  >();

  const inspectUrlForAtsAndRisk = (href: string) => {
    try {
      const resolved = new URL(href, baseUrl).toString();
      const host = extractHostname(resolved) ?? "";

      if (RISKY_APPLY_HOSTS.some((h) => host === h || host.endsWith(`.${h}`))) {
        riskyLinks.add(resolved);
      }

      for (const { provider, regex } of ATS_PATTERNS) {
        const match = resolved.match(regex);
        if (match?.[1]) {
          const key = `${provider}:${match[1].toLowerCase()}`;
          if (!detectedAtsMap.has(key)) {
            detectedAtsMap.set(key, {
              provider,
              slug: match[1].toLowerCase(),
              url: resolved,
            });
          }
        }
      }
      return resolved;
    } catch {
      return null;
    }
  };

  inspectUrlForAtsAndRisk(baseUrl);

  $("a[href]").each((_, el) => {
    const href = $(el).attr("href")?.trim();
    if (!href) return;

    if (href.toLowerCase().startsWith("mailto:")) {
      const addr = href.slice(7).split("?")[0].trim().toLowerCase();
      if (addr.includes("@")) emails.add(addr);
      return;
    }

    const resolved = inspectUrlForAtsAndRisk(href);
    if (!resolved) return;

    const anchorText = $(el).text().trim().toLowerCase();
    if (
      /apply|career|jobs|submit|application|greenhouse|lever|ashby|workday/i.test(
        `${anchorText} ${resolved}`
      )
    ) {
      if (applyLinks.size < 12) applyLinks.add(resolved);
    }
  });

  // Remove non-visible content before extracting body text
  $("script, style, noscript, svg, iframe").remove();
  const visibleText = $("body").text().replace(/\s+/g, " ").trim();

  const textEmails = visibleText.match(EMAIL_REGEX) ?? [];
  for (const e of textEmails) {
    const lower = e.toLowerCase();
    if (!lower.endsWith(".png") && !lower.endsWith(".jpg")) {
      emails.add(lower);
    }
  }

  return {
    title,
    metaDescription,
    canonicalUrl,
    emails: Array.from(emails).slice(0, 10),
    applyLinks: Array.from(applyLinks).slice(0, 10),
    riskyLinks: Array.from(riskyLinks).slice(0, 6),
    detectedAts: Array.from(detectedAtsMap.values()),
    textExcerpt: visibleText.slice(0, 3500),
  };
}

export async function fetchWebpageTool(
  rawUrl: string
): Promise<ToolExecutionResult> {
  try {
    const res = await safeFetch(rawUrl, { timeoutMs: 6500, maxBytes: 400_000 });
    const startHost = extractHostname(res.redirectChain[0] ?? rawUrl) ?? "";
    const finalHost = extractHostname(res.finalUrl) ?? "";
    const redirectedDomain =
      startHost &&
      finalHost &&
      getRegistrableDomain(startHost) !== getRegistrableDomain(finalHost);

    const lowerBody = res.text.toLowerCase();
    const isBotWall =
      res.status === 401 ||
      res.status === 403 ||
      res.status === 429 ||
      res.status === 999 ||
      (res.text.length < 4000 &&
        /cloudflare|just a moment|enable javascript|captcha|authwall|sign in to linkedin/i.test(
          lowerBody
        ));

    if (isBotWall) {
      return {
        ok: true,
        status: "info",
        summary: `Page at ${finalHost || rawUrl} returned HTTP ${res.status} / anti-bot wall; pivot to domain, ATS, and reputation tools.`,
        sourceUrl: res.finalUrl,
        data: {
          blockedBySite: true,
          statusCode: res.status,
          finalUrl: res.finalUrl,
          redirectChain: res.redirectChain,
          redirectedToDifferentDomain: redirectedDomain,
        },
      };
    }

    const parsed = parseHtmlEvidence(res.text, res.finalUrl);

    const hasRiskyLinks = parsed.riskyLinks.length > 0;
    const status =
      res.status >= 400
        ? "warn"
        : hasRiskyLinks
          ? "warn"
          : "info";

    const summaryParts = [
      `Fetched "${parsed.title || finalHost}" (HTTP ${res.status})`,
    ];
    if (redirectedDomain) {
      summaryParts.push(`redirected from ${startHost} -> ${finalHost}`);
    }
    if (parsed.detectedAts.length > 0) {
      summaryParts.push(
        `detected ATS: ${parsed.detectedAts.map((a) => `${a.provider}/${a.slug}`).join(", ")}`
      );
    }
    if (hasRiskyLinks) {
      summaryParts.push(
        `flagged off-platform apply/chat links (${parsed.riskyLinks.length})`
      );
    }

    return {
      ok: true,
      status,
      summary: summaryParts.join("; "),
      sourceUrl: res.finalUrl,
      data: {
        statusCode: res.status,
        finalUrl: res.finalUrl,
        redirectChain: res.redirectChain,
        redirectedToDifferentDomain: redirectedDomain,
        ...parsed,
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isDnsFail = /ENOTFOUND|EAI_AGAIN/i.test(message);
    return {
      ok: false,
      status: isDnsFail ? "fail" : "warn",
      summary: isDnsFail
        ? `Could not resolve host for ${rawUrl} (domain may not exist).`
        : `Failed to fetch ${rawUrl}: ${message}`,
      data: {
        url: rawUrl,
        error: message,
        dnsResolutionFailed: isDnsFail,
      },
    };
  }
}
