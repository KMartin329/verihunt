import type { GoogleGenAI } from "@google/genai";
import type { ToolExecutionResult } from "@/lib/types/investigation";

interface GroundingChunk {
  web?: {
    uri?: string;
    title?: string;
  };
}

interface SearchContext {
  ai: GoogleGenAI;
  model: string;
}

async function fallbackPublicSearch(query: string): Promise<ToolExecutionResult> {
  const [hnRes, wikiRes] = await Promise.all([
    fetch(
      `https://hn.algolia.com/api/v1/search?query=${encodeURIComponent(query)}&hitsPerPage=4`,
      { signal: AbortSignal.timeout(4500) }
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
    fetch(
      `https://en.wikipedia.org/w/api.php?action=opensearch&search=${encodeURIComponent(query)}&limit=3&format=json`,
      { signal: AbortSignal.timeout(4500) }
    )
      .then((r) => (r.ok ? r.json() : null))
      .catch(() => null),
  ]);

  const hnHits = Array.isArray(hnRes?.hits)
    ? (
        hnRes.hits as Array<{
          title?: string;
          url?: string;
          objectID?: string;
          created_at?: string;
        }>
      )
        .filter((h) => h.title)
        .map((h) => ({
          title: h.title!,
          url: h.url || `https://news.ycombinator.com/item?id=${h.objectID}`,
          date: h.created_at ?? null,
        }))
    : [];

  const wikiTitles: string[] = Array.isArray(wikiRes?.[1]) ? wikiRes[1] : [];
  const wikiUrls: string[] = Array.isArray(wikiRes?.[3]) ? wikiRes[3] : [];
  const wikiHits = wikiTitles.map((title, idx) => ({
    title,
    url: wikiUrls[idx] ?? "",
  }));

  const total = hnHits.length + wikiHits.length;
  return {
    ok: true,
    status: "info",
    summary:
      total > 0
        ? `Fallback public search (Hacker News + Wikipedia) returned ${total} result(s) for "${query}".`
        : `Fallback public search found no Hacker News or Wikipedia entries for "${query}".`,
    sourceUrl: hnHits[0]?.url ?? wikiHits[0]?.url,
    data: {
      query,
      engine: "fallback_hn_wikipedia",
      hackerNewsHits: hnHits,
      wikipediaHits: wikiHits,
    },
  };
}

export async function searchWebReputationTool(
  query: string,
  ctx: SearchContext
): Promise<ToolExecutionResult> {
  const cleanQuery = query.trim();
  if (cleanQuery.length < 3) {
    return {
      ok: false,
      status: "error",
      summary: "Search query is too short.",
      data: { query },
    };
  }

  try {
    const response = await ctx.ai.models.generateContent({
      model: ctx.model,
      contents: `Conduct a concise factual web check for this fraud/reputation investigation query: "${cleanQuery}".
Return ONLY a crisp, factual 3-5 bullet summary of what live web sources say (official domain, verified company existence, scam/phishing warnings, recent layoffs or hiring freezes, or complaints). Do not invent facts if search results are sparse.`,
      config: {
        tools: [{ googleSearch: {} }],
        temperature: 0.1,
      },
    });

    const text = response.text?.trim() ?? "";
    const candidate = response.candidates?.[0];
    const grounding = candidate?.groundingMetadata as
      | {
          webSearchQueries?: string[];
          groundingChunks?: GroundingChunk[];
        }
      | undefined;

    const sources = (grounding?.groundingChunks ?? [])
      .map((c) => ({
        title: c.web?.title ?? "Web Source",
        url: c.web?.uri ?? "",
      }))
      .filter((s) => s.url.startsWith("http"))
      .slice(0, 6);

    const hasScamMention =
      /scam|fraud|phish|impersonat|fake recruiter|warning|beware/i.test(text);

    return {
      ok: true,
      status: hasScamMention ? "warn" : "info",
      summary:
        sources.length > 0
          ? `Google Search grounded ${sources.length} source(s) for "${cleanQuery}".`
          : `Google Search completed for "${cleanQuery}".`,
      sourceUrl: sources[0]?.url,
      data: {
        query: cleanQuery,
        engine: "gemini_google_search",
        webSearchQueries: grounding?.webSearchQueries ?? [cleanQuery],
        findings: text.slice(0, 1800),
        sources,
      },
    };
  } catch (err) {
    // Gracefully fall back to zero-key public APIs if Gemini Search grounding hits quota or is unavailable on the key
    const fallback = await fallbackPublicSearch(cleanQuery);
    return {
      ...fallback,
      data: {
        ...fallback.data,
        googleSearchNote:
          err instanceof Error
            ? `Google Search grounding unavailable (${err.message.slice(0, 120)}); used public API fallback.`
            : "Google Search grounding unavailable; used public API fallback.",
      },
    };
  }
}
