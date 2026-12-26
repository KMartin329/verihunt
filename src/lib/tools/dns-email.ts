import dns from "node:dns/promises";
import type { ToolExecutionResult } from "@/lib/types/investigation";
import {
  DISPOSABLE_EMAIL_DOMAINS,
  FREE_WEBMAIL_DOMAINS,
  analyzeBrandImpersonation,
  extractHostname,
  getRegistrableDomain,
} from "./domain-utils";

async function safeDns<T>(fn: () => Promise<T>): Promise<{
  ok: boolean;
  value: T | null;
  code?: string;
}> {
  try {
    return { ok: true, value: await fn() };
  } catch (err) {
    const code =
      typeof err === "object" && err !== null && "code" in err
        ? String((err as { code?: unknown }).code)
        : "ERROR";
    return { ok: false, value: null, code };
  }
}

export async function checkEmailAndDnsTool(
  emailOrDomain: string,
  officialCompanyDomain?: string
): Promise<ToolExecutionResult> {
  const host = extractHostname(emailOrDomain);
  if (!host) {
    return {
      ok: false,
      status: "error",
      summary: `Could not extract domain from "${emailOrDomain}".`,
      data: { input: emailOrDomain },
    };
  }

  const rootDomain = getRegistrableDomain(host);
  const isFreeWebmail = FREE_WEBMAIL_DOMAINS.has(rootDomain);
  const isDisposable = DISPOSABLE_EMAIL_DOMAINS.has(rootDomain);

  const [mxRes, txtRes, dmarcRes, aRes] = await Promise.all([
    safeDns(() => dns.resolveMx(host)),
    safeDns(() => dns.resolveTxt(host)),
    safeDns(() => dns.resolveTxt(`_dmarc.${rootDomain}`)),
    safeDns(() => dns.resolve4(host)),
  ]);

  const mxRecords = (mxRes.value ?? [])
    .sort((a, b) => a.priority - b.priority)
    .map((r) => `${r.exchange} (prio ${r.priority})`);
  const txtStrings = (txtRes.value ?? []).map((chunks) => chunks.join(""));
  const spfRecord = txtStrings.find((t) =>
    t.toLowerCase().startsWith("v=spf1")
  );
  const dmarcStrings = (dmarcRes.value ?? []).map((chunks) => chunks.join(""));
  const dmarcRecord = dmarcStrings.find((t) =>
    t.toLowerCase().startsWith("v=dmarc1")
  );
  const aRecords = aRes.value ?? [];

  const impersonation = officialCompanyDomain
    ? analyzeBrandImpersonation(host, officialCompanyDomain)
    : null;

  const hasMx = mxRecords.length > 0;
  const domainNotFound =
    mxRes.code === "ENOTFOUND" && aRes.code === "ENOTFOUND";

  let status: ToolExecutionResult["status"] = "pass";
  const notes: string[] = [];

  if (domainNotFound) {
    status = "fail";
    notes.push(`Domain "${host}" has no DNS records (ENOTFOUND)`);
    if (
      impersonation &&
      (impersonation.relation === "brand_impersonation" ||
        impersonation.relation === "typosquat")
    ) {
      notes.push(impersonation.reason);
    }
  } else if (isDisposable) {
    status = "fail";
    notes.push(`Uses disposable/throwaway email domain (${rootDomain})`);
  } else if (
    impersonation &&
    (impersonation.relation === "brand_impersonation" ||
      impersonation.relation === "typosquat")
  ) {
    status = "fail";
    notes.push(impersonation.reason);
  } else if (!hasMx) {
    status = "fail";
    notes.push(`No MX mail records configured for ${host}`);
  } else if (isFreeWebmail) {
    status = "warn";
    notes.push(`Uses free consumer webmail (${rootDomain}), not a corporate domain`);
  } else if (!spfRecord && !dmarcRecord) {
    status = "warn";
    notes.push(`MX exists, but both SPF and DMARC email auth records are missing`);
  } else {
    notes.push(
      `Active mail domain (${mxRecords.length} MX, SPF: ${spfRecord ? "yes" : "no"}, DMARC: ${dmarcRecord ? "yes" : "no"})`
    );
  }

  if (
    impersonation &&
    impersonation.relation !== "brand_impersonation" &&
    impersonation.relation !== "typosquat"
  ) {
    notes.push(impersonation.reason);
  }

  return {
    ok: true,
    status,
    summary: notes.join(" • "),
    data: {
      input: emailOrDomain,
      hostname: host,
      rootDomain,
      domainExistsInDns: !domainNotFound,
      isFreeWebmail,
      isDisposable,
      hasMx,
      mxRecords: mxRecords.slice(0, 5),
      hasSpf: Boolean(spfRecord),
      spfRecord: spfRecord ?? null,
      hasDmarc: Boolean(dmarcRecord),
      dmarcRecord: dmarcRecord ?? null,
      aRecords: aRecords.slice(0, 4),
      impersonation,
    },
  };
}
