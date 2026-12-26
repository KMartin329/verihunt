import { safeFetch } from "@/lib/security/ssrf";
import type { ToolExecutionResult } from "@/lib/types/investigation";
import { extractHostname, getRegistrableDomain } from "./domain-utils";
import { parseHtmlEvidence } from "./fetch-webpage";

export async function probeCompanyCareersTool(
  companyDomain: string
): Promise<ToolExecutionResult> {
  const host = extractHostname(companyDomain);
  if (!host) {
    return {
      ok: false,
      status: "error",
      summary: `Invalid company domain: ${companyDomain}`,
      data: { input: companyDomain },
    };
  }

  const root = getRegistrableDomain(host);
  const candidateUrls = [
    `https://${root}`,
    `https://${root}/careers`,
    `https://${root}/jobs`,
  ];

  const probes = await Promise.all(
    candidateUrls.map(async (url) => {
      try {
        const res = await safeFetch(url, { timeoutMs: 4500, maxBytes: 250_000 });
        if (res.status >= 400) {
          return { url, ok: false, status: res.status };
        }
        const parsed = parseHtmlEvidence(res.text, res.finalUrl);
        return {
          url,
          finalUrl: res.finalUrl,
          ok: true,
          status: res.status,
          title: parsed.title,
          detectedAts: parsed.detectedAts,
          emails: parsed.emails,
          applyLinks: parsed.applyLinks.slice(0, 5),
        };
      } catch (err) {
        return {
          url,
          ok: false,
          error: err instanceof Error ? err.message : String(err),
        };
      }
    })
  );

  const reachable = probes.filter((p) => p.ok);
  const discoveredAts = Array.from(
    new Map(
      reachable
        .flatMap((p) => ("detectedAts" in p && p.detectedAts ? p.detectedAts : []))
        .map((a) => [`${a.provider}:${a.slug}`, a])
    ).values()
  );

  if (reachable.length === 0) {
    return {
      ok: false,
      status: "fail",
      summary: `Company domain "${root}" did not respond on homepage, /careers, or /jobs.`,
      data: { domain: root, probes },
    };
  }

  const careersHit = reachable.find(
    (p) => p.url.endsWith("/careers") || p.url.endsWith("/jobs")
  );
  const homeHit = reachable[0];

  const atsSummary =
    discoveredAts.length > 0
      ? ` Discovered official ATS link(s): ${discoveredAts.map((a) => `${a.provider}/${a.slug}`).join(", ")}.`
      : "";

  return {
    ok: true,
    status: "pass",
    summary: `Official site ${root} is live ("${"title" in homeHit ? homeHit.title || root : root}")${careersHit ? ` with active careers endpoint (${careersHit.finalUrl})` : ""}.${atsSummary}`,
    sourceUrl: careersHit?.finalUrl ?? homeHit.finalUrl ?? `https://${root}`,
    data: {
      domain: root,
      reachableEndpoints: reachable,
      discoveredAts,
    },
  };
}
