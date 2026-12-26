const MULTI_PART_TLDS = new Set([
  "co.uk",
  "org.uk",
  "ac.uk",
  "gov.uk",
  "co.in",
  "net.in",
  "org.in",
  "com.au",
  "net.au",
  "org.au",
  "com.br",
  "com.sg",
  "co.jp",
  "co.nz",
  "co.za",
  "com.mx",
  "com.hk",
  "com.tr",
]);

export const FREE_WEBMAIL_DOMAINS = new Set([
  "gmail.com",
  "googlemail.com",
  "outlook.com",
  "hotmail.com",
  "live.com",
  "msn.com",
  "yahoo.com",
  "yahoo.co.uk",
  "yahoo.co.in",
  "proton.me",
  "protonmail.com",
  "icloud.com",
  "me.com",
  "aol.com",
  "zoho.com",
  "yandex.com",
  "mail.com",
  "gmx.com",
  "rediffmail.com",
]);

export const DISPOSABLE_EMAIL_DOMAINS = new Set([
  "mailinator.com",
  "guerrillamail.com",
  "guerrillamail.info",
  "tempmail.com",
  "temp-mail.org",
  "10minutemail.com",
  "yopmail.com",
  "sharklasers.com",
  "throwawaymail.com",
  "trashmail.com",
  "getnada.com",
  "dispostable.com",
  "mintemail.com",
  "maildrop.cc",
]);

const RECRUITING_LURE_TOKENS = [
  "career",
  "careers",
  "hire",
  "hiring",
  "talent",
  "job",
  "jobs",
  "recruit",
  "recruiting",
  "recruitment",
  "hr",
  "onboarding",
  "team",
  "staffing",
  "apply",
  "portal",
  "work",
  "global",
  "corp",
  "usa",
  "us",
  "uk",
  "inc",
  "llc",
  "group",
];

export function extractHostname(input: string): string | null {
  const trimmed = input.trim().toLowerCase();
  if (!trimmed) return null;

  // Email address
  if (trimmed.includes("@") && !trimmed.includes("://")) {
    const domainPart = trimmed.split("@").pop()?.trim();
    if (!domainPart) return null;
    return domainPart.replace(/[>,.;:)]+$/, "");
  }

  // URL or bare domain
  try {
    const withProto = /^https?:\/\//i.test(trimmed)
      ? trimmed
      : `https://${trimmed}`;
    const url = new URL(withProto);
    return url.hostname.replace(/^www\./, "").replace(/\.$/, "") || null;
  } catch {
    return null;
  }
}

export function getRegistrableDomain(hostname: string): string {
  const clean = hostname.trim().toLowerCase().replace(/^www\./, "").replace(/\.$/, "");
  const parts = clean.split(".").filter(Boolean);
  if (parts.length <= 2) return clean;

  const lastTwo = `${parts[parts.length - 2]}.${parts[parts.length - 1]}`;
  if (MULTI_PART_TLDS.has(lastTwo) && parts.length >= 3) {
    return `${parts[parts.length - 3]}.${lastTwo}`;
  }
  return lastTwo;
}

export function levenshtein(a: string, b: string): number {
  const m = a.length;
  const n = b.length;
  if (m === 0) return n;
  if (n === 0) return m;

  const prev = new Array<number>(n + 1);
  const curr = new Array<number>(n + 1);

  for (let j = 0; j <= n; j++) prev[j] = j;

  for (let i = 1; i <= m; i++) {
    curr[0] = i;
    for (let j = 1; j <= n; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,
        curr[j - 1] + 1,
        prev[j - 1] + cost
      );
    }
    for (let j = 0; j <= n; j++) prev[j] = curr[j];
  }
  return prev[n];
}

export interface ImpersonationAnalysis {
  relation:
    | "exact_match"
    | "official_subdomain"
    | "brand_impersonation"
    | "typosquat"
    | "unrelated";
  suspiciousRoot: string;
  officialRoot: string;
  editDistance: number;
  reason: string;
}

export function analyzeBrandImpersonation(
  suspiciousHostOrDomain: string,
  officialHostOrDomain: string
): ImpersonationAnalysis {
  const suspHost = (extractHostname(suspiciousHostOrDomain) ?? suspiciousHostOrDomain).toLowerCase();
  const offHost = (extractHostname(officialHostOrDomain) ?? officialHostOrDomain).toLowerCase();

  const suspiciousRoot = getRegistrableDomain(suspHost);
  const officialRoot = getRegistrableDomain(offHost);

  if (suspHost === offHost || suspiciousRoot === officialRoot) {
    const isSub = suspHost !== officialRoot && suspHost.endsWith(`.${officialRoot}`);
    return {
      relation: isSub ? "official_subdomain" : "exact_match",
      suspiciousRoot,
      officialRoot,
      editDistance: 0,
      reason: isSub
        ? `${suspHost} is a legitimate subdomain of ${officialRoot}.`
        : `${suspiciousRoot} matches the official domain ${officialRoot}.`,
    };
  }

  const suspLabel = suspiciousRoot.split(".")[0] ?? "";
  const offLabel = officialRoot.split(".")[0] ?? "";
  const editDistance = levenshtein(suspLabel, offLabel);

  // Check brand-keyword piggybacking, e.g., stripe-talent-onboarding.com vs stripe.com
  const tokens = suspLabel.split(/[-_]/).filter(Boolean);
  const containsBrandStem =
    offLabel.length >= 3 &&
    (suspLabel.includes(offLabel) || tokens.includes(offLabel));
  const hasLureToken = tokens.some((t) => RECRUITING_LURE_TOKENS.includes(t));

  if (containsBrandStem) {
    return {
      relation: "brand_impersonation",
      suspiciousRoot,
      officialRoot,
      editDistance,
      reason: hasLureToken
        ? `${suspiciousRoot} combines the brand name "${offLabel}" with recruiting lure terms on a separate non-official domain (official: ${officialRoot}).`
        : `${suspiciousRoot} embeds the brand name "${offLabel}" on a different registrable domain than ${officialRoot}.`,
    };
  }

  // Check character-level typosquatting (e.g., str1pe.com, stipe.com, striipe.com)
  const normalizedSusp = suspLabel
    .replaceAll("0", "o")
    .replaceAll("1", "i")
    .replaceAll("3", "e")
    .replaceAll("5", "s")
    .replaceAll("rn", "m");
  const normalizedDistance = levenshtein(normalizedSusp, offLabel);

  if (
    offLabel.length >= 4 &&
    (editDistance <= 2 || normalizedDistance <= 1)
  ) {
    return {
      relation: "typosquat",
      suspiciousRoot,
      officialRoot,
      editDistance,
      reason: `${suspiciousRoot} is visually very similar to ${officialRoot} (edit distance ${editDistance}) — classic typosquatting pattern.`,
    };
  }

  return {
    relation: "unrelated",
    suspiciousRoot,
    officialRoot,
    editDistance,
    reason: `${suspiciousRoot} is a completely separate domain from ${officialRoot}.`,
  };
}
