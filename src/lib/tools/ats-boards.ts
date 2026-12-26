import type { ToolExecutionResult } from "@/lib/types/investigation";

export interface AtsJobMatch {
  provider: "greenhouse" | "lever" | "ashby";
  slug: string;
  title: string;
  location: string;
  url: string;
  postedAt: string | null;
  ageDays: number | null;
  matchScore: number;
}

const STOP_WORDS = new Set([
  "the",
  "and",
  "for",
  "with",
  "at",
  "in",
  "of",
  "to",
  "a",
  "an",
  "remote",
  "hybrid",
  "onsite",
  "full",
  "time",
  "fulltime",
  "part",
]);

function tokenizeTitle(title: string): string[] {
  return title
    .toLowerCase()
    .replace(/[^a-z0-9+#]+/g, " ")
    .split(/\s+/)
    .filter((t) => t.length >= 2 && !STOP_WORDS.has(t));
}

export function scoreJobTitleMatch(targetTitle: string, candidateTitle: string): number {
  const targetTokens = tokenizeTitle(targetTitle);
  const candidateTokens = new Set(tokenizeTitle(candidateTitle));
  if (targetTokens.length === 0 || candidateTokens.size === 0) return 0;

  let overlap = 0;
  for (const t of targetTokens) {
    if (candidateTokens.has(t)) {
      overlap += 1;
    } else if (
      t.length >= 4 &&
      Array.from(candidateTokens).some((c) => c.includes(t) || t.includes(c))
    ) {
      overlap += 0.65;
    }
  }

  const recall = overlap / targetTokens.length;
  const precision = overlap / candidateTokens.size;
  if (recall + precision === 0) return 0;
  return Number(((2 * recall * precision) / (recall + precision)).toFixed(2));
}

export function classifyGhostJobAge(ageDays: number | null): {
  staleRisk: "high" | "moderate" | "fresh" | "unknown";
  note: string;
} {
  if (ageDays === null) {
    return { staleRisk: "unknown", note: "Posting date not exposed by ATS." };
  }
  if (ageDays >= 180) {
    return {
      staleRisk: "high",
      note: `Open for ${ageDays} days (~${Math.round(ageDays / 30)} months) — strong evergreen / ghost-job signal.`,
    };
  }
  if (ageDays >= 90) {
    return {
      staleRisk: "moderate",
      note: `Open for ${ageDays} days (3–6 months) — may be an evergreen pipeline or slow-fill role.`,
    };
  }
  return {
    staleRisk: "fresh",
    note: `Recently posted/updated (${ageDays} days ago).`,
  };
}

function calcAgeDays(isoOrEpoch: string | number | null | undefined): {
  postedAt: string | null;
  ageDays: number | null;
} {
  if (isoOrEpoch === null || isoOrEpoch === undefined) {
    return { postedAt: null, ageDays: null };
  }
  const ms =
    typeof isoOrEpoch === "number" ? isoOrEpoch : Date.parse(String(isoOrEpoch));
  if (Number.isNaN(ms)) return { postedAt: null, ageDays: null };
  const ageDays = Math.max(0, Math.floor((Date.now() - ms) / (1000 * 60 * 60 * 24)));
  return { postedAt: new Date(ms).toISOString(), ageDays };
}

interface RawAtsBoard {
  provider: "greenhouse" | "lever" | "ashby";
  slug: string;
  boardUrl: string;
  jobs: Array<{
    title: string;
    location: string;
    url: string;
    postedAt: string | null;
    ageDays: number | null;
  }>;
}

async function probeGreenhouse(slug: string): Promise<RawAtsBoard | null> {
  try {
    const res = await fetch(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(slug)}/jobs`,
      { signal: AbortSignal.timeout(5000), headers: { Accept: "application/json" } }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      jobs?: Array<{
        title?: string;
        absolute_url?: string;
        location?: { name?: string };
        updated_at?: string;
        first_published?: string;
      }>;
    };
    if (!Array.isArray(json.jobs)) return null;
    return {
      provider: "greenhouse",
      slug,
      boardUrl: `https://boards.greenhouse.io/${slug}`,
      jobs: json.jobs.map((j) => {
        const { postedAt, ageDays } = calcAgeDays(j.first_published ?? j.updated_at);
        return {
          title: j.title ?? "Untitled role",
          location: j.location?.name ?? "Unspecified",
          url: j.absolute_url ?? `https://boards.greenhouse.io/${slug}`,
          postedAt,
          ageDays,
        };
      }),
    };
  } catch {
    return null;
  }
}

async function probeLever(slug: string): Promise<RawAtsBoard | null> {
  try {
    const res = await fetch(
      `https://api.lever.co/v0/postings/${encodeURIComponent(slug)}?mode=json`,
      { signal: AbortSignal.timeout(5000), headers: { Accept: "application/json" } }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as unknown;
    if (!Array.isArray(json)) return null;
    return {
      provider: "lever",
      slug,
      boardUrl: `https://jobs.lever.co/${slug}`,
      jobs: (
        json as Array<{
          text?: string;
          hostedUrl?: string;
          categories?: { location?: string };
          createdAt?: number;
        }>
      ).map((j) => {
        const { postedAt, ageDays } = calcAgeDays(j.createdAt);
        return {
          title: j.text ?? "Untitled role",
          location: j.categories?.location ?? "Unspecified",
          url: j.hostedUrl ?? `https://jobs.lever.co/${slug}`,
          postedAt,
          ageDays,
        };
      }),
    };
  } catch {
    return null;
  }
}

async function probeAshby(slug: string): Promise<RawAtsBoard | null> {
  try {
    const res = await fetch(
      `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(slug)}`,
      { signal: AbortSignal.timeout(5000), headers: { Accept: "application/json" } }
    );
    if (!res.ok) return null;
    const json = (await res.json()) as {
      jobs?: Array<{
        title?: string;
        jobUrl?: string;
        location?: string;
        publishedAt?: string;
      }>;
    };
    if (!Array.isArray(json.jobs)) return null;
    return {
      provider: "ashby",
      slug,
      boardUrl: `https://jobs.ashbyhq.com/${slug}`,
      jobs: json.jobs.map((j) => {
        const { postedAt, ageDays } = calcAgeDays(j.publishedAt);
        return {
          title: j.title ?? "Untitled role",
          location: j.location ?? "Unspecified",
          url: j.jobUrl ?? `https://jobs.ashbyhq.com/${slug}`,
          postedAt,
          ageDays,
        };
      }),
    };
  } catch {
    return null;
  }
}

export async function checkOfficialAtsBoardsTool(
  companySlugs: string[],
  jobTitle?: string
): Promise<ToolExecutionResult> {
  const sanitized = Array.from(
    new Set(
      companySlugs
        .map((s) => s.toLowerCase().trim().replace(/[^a-z0-9_-]/g, ""))
        .filter((s) => s.length >= 2)
    )
  ).slice(0, 3);

  if (sanitized.length === 0) {
    return {
      ok: false,
      status: "error",
      summary: "No valid company slug provided for ATS board lookup.",
      data: { companySlugs },
    };
  }

  const probes = sanitized.flatMap((slug) => [
    probeGreenhouse(slug),
    probeLever(slug),
    probeAshby(slug),
  ]);

  const boards = (await Promise.all(probes)).filter(
    (b): b is RawAtsBoard => b !== null && b.jobs.length > 0
  );

  if (boards.length === 0) {
    return {
      ok: true,
      status: "info",
      summary: `No public Greenhouse, Lever, or Ashby job board found for slugs [${sanitized.join(", ")}] (company may use Workday, a custom ATS, or have no open roles).`,
      data: {
        probedSlugs: sanitized,
        boardsFound: [],
        matches: [],
      },
    };
  }

  const primaryBoard = boards.sort((a, b) => b.jobs.length - a.jobs.length)[0];

  if (!jobTitle || !jobTitle.trim()) {
    return {
      ok: true,
      status: "pass",
      summary: `Found official ${primaryBoard.provider} board for "${primaryBoard.slug}" with ${primaryBoard.jobs.length} active openings.`,
      sourceUrl: primaryBoard.boardUrl,
      data: {
        probedSlugs: sanitized,
        boardsFound: boards.map((b) => ({
          provider: b.provider,
          slug: b.slug,
          boardUrl: b.boardUrl,
          totalOpenJobs: b.jobs.length,
        })),
        sampleTitles: primaryBoard.jobs.slice(0, 6).map((j) => j.title),
      },
    };
  }

  const scored: AtsJobMatch[] = [];
  for (const board of boards) {
    for (const job of board.jobs) {
      const score = scoreJobTitleMatch(jobTitle, job.title);
      if (score >= 0.35) {
        scored.push({
          provider: board.provider,
          slug: board.slug,
          title: job.title,
          location: job.location,
          url: job.url,
          postedAt: job.postedAt,
          ageDays: job.ageDays,
          matchScore: score,
        });
      }
    }
  }

  scored.sort((a, b) => b.matchScore - a.matchScore);
  const topMatches = scored.slice(0, 5);
  const bestMatch = topMatches[0] ?? null;

  if (!bestMatch) {
    return {
      ok: true,
      status: "warn",
      summary: `Official ${primaryBoard.provider} board "${primaryBoard.slug}" is active (${primaryBoard.jobs.length} open jobs), but NO live posting matches "${jobTitle}" — possible ghost job or unauthorized listing.`,
      sourceUrl: primaryBoard.boardUrl,
      data: {
        probedSlugs: sanitized,
        boardsFound: boards.map((b) => ({
          provider: b.provider,
          slug: b.slug,
          boardUrl: b.boardUrl,
          totalOpenJobs: b.jobs.length,
        })),
        queriedJobTitle: jobTitle,
        matchedOfficialRole: false,
        topMatches: [],
        sampleOpenTitles: primaryBoard.jobs.slice(0, 6).map((j) => j.title),
      },
    };
  }

  const ageAssessment = classifyGhostJobAge(bestMatch.ageDays);
  const status: ToolExecutionResult["status"] =
    ageAssessment.staleRisk === "high"
      ? "warn"
      : bestMatch.matchScore >= 0.55
        ? "pass"
        : "info";

  return {
    ok: true,
    status,
    summary: `Matched "${bestMatch.title}" on official ${bestMatch.provider}/${bestMatch.slug} (${Math.round(bestMatch.matchScore * 100)}% match, ${primaryBoard.jobs.length} total jobs). ${ageAssessment.note}`,
    sourceUrl: bestMatch.url,
    data: {
      probedSlugs: sanitized,
      boardsFound: boards.map((b) => ({
        provider: b.provider,
        slug: b.slug,
        boardUrl: b.boardUrl,
        totalOpenJobs: b.jobs.length,
      })),
      queriedJobTitle: jobTitle,
      matchedOfficialRole: true,
      bestMatch,
      ageAssessment,
      topMatches,
    },
  };
}
