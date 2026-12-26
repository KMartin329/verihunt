import type { ToolExecutionResult } from "@/lib/types/investigation";
import { extractHostname, getRegistrableDomain } from "./domain-utils";

interface RdapEvent {
  eventAction?: string;
  eventDate?: string;
}

interface RdapEntity {
  roles?: string[];
  vcardArray?: [string, Array<[string, Record<string, unknown>, string, unknown]>];
}

interface RdapResponse {
  ldhName?: string;
  status?: string[];
  events?: RdapEvent[];
  entities?: RdapEntity[];
}

function extractRegistrar(entities?: RdapEntity[]): string | null {
  if (!Array.isArray(entities)) return null;
  for (const entity of entities) {
    if (!entity.roles?.includes("registrar")) continue;
    const vcard = entity.vcardArray?.[1];
    if (!Array.isArray(vcard)) continue;
    const fnEntry = vcard.find((entry) => entry[0] === "fn");
    if (fnEntry && typeof fnEntry[3] === "string") {
      return fnEntry[3];
    }
  }
  return null;
}

export async function inspectDomainRdapTool(
  domainInput: string
): Promise<ToolExecutionResult> {
  const host = extractHostname(domainInput);
  if (!host) {
    return {
      ok: false,
      status: "error",
      summary: `Invalid domain input: ${domainInput}`,
      data: { input: domainInput },
    };
  }

  const rootDomain = getRegistrableDomain(host);
  const rdapUrl = `https://rdap.org/domain/${encodeURIComponent(rootDomain)}`;

  try {
    const res = await fetch(rdapUrl, {
      redirect: "follow",
      signal: AbortSignal.timeout(6000),
      headers: {
        Accept: "application/rdap+json, application/json",
        "User-Agent": "VeriHunt-Agent/1.0",
      },
    });

    if (res.status === 404) {
      return {
        ok: true,
        status: "fail",
        summary: `Domain "${rootDomain}" is NOT registered in RDAP (404) — strong indicator of a fake or fabricated domain.`,
        sourceUrl: rdapUrl,
        data: {
          domain: rootDomain,
          registered: false,
          httpStatus: 404,
        },
      };
    }

    if (!res.ok) {
      return {
        ok: false,
        status: "info",
        summary: `RDAP registry for "${rootDomain}" returned HTTP ${res.status} (TLD may not publish public RDAP).`,
        sourceUrl: rdapUrl,
        data: {
          domain: rootDomain,
          httpStatus: res.status,
        },
      };
    }

    const json = (await res.json()) as RdapResponse;
    const regEvent = json.events?.find(
      (e) => e.eventAction?.toLowerCase() === "registration"
    );
    const expEvent = json.events?.find(
      (e) => e.eventAction?.toLowerCase() === "expiration"
    );
    const changedEvent = json.events?.find((e) =>
      ["last changed", "last update of rdap database"].includes(
        (e.eventAction ?? "").toLowerCase()
      )
    );

    const registeredAt = regEvent?.eventDate ?? null;
    const expiresAt = expEvent?.eventDate ?? null;
    const lastChangedAt = changedEvent?.eventDate ?? null;
    const registrar = extractRegistrar(json.entities);

    let domainAgeDays: number | null = null;
    if (registeredAt) {
      const regMs = Date.parse(registeredAt);
      if (!Number.isNaN(regMs)) {
        domainAgeDays = Math.max(
          0,
          Math.floor((Date.now() - regMs) / (1000 * 60 * 60 * 24))
        );
      }
    }

    let status: ToolExecutionResult["status"] = "info";
    let ageLabel = "unknown age";
    if (domainAgeDays !== null) {
      const years = (domainAgeDays / 365.25).toFixed(1);
      if (domainAgeDays < 30) {
        status = "fail";
        ageLabel = `${domainAgeDays} days old (CRITICAL: newly registered domain)`;
      } else if (domainAgeDays < 180) {
        status = "warn";
        ageLabel = `${domainAgeDays} days old (young domain, < 6 months)`;
      } else {
        status = "pass";
        ageLabel = `${years} years old (${domainAgeDays} days)`;
      }
    }

    return {
      ok: true,
      status,
      summary: `RDAP verified ${rootDomain}: ${ageLabel}${registrar ? ` via ${registrar}` : ""}.`,
      sourceUrl: rdapUrl,
      data: {
        domain: rootDomain,
        registered: true,
        registeredAt,
        expiresAt,
        lastChangedAt,
        domainAgeDays,
        registrar,
        rdapStatuses: json.status ?? [],
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      status: "info",
      summary: `RDAP lookup timed out or failed for ${rootDomain}: ${message}`,
      sourceUrl: rdapUrl,
      data: { domain: rootDomain, error: message },
    };
  }
}
