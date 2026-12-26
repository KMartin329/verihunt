import type { ToolExecutionResult } from "@/lib/types/investigation";

interface NominatimHit {
  place_id: number;
  display_name: string;
  class?: string;
  category?: string;
  type?: string;
  addresstype?: string;
  name?: string;
  lat: string;
  lon: string;
  osm_type?: string;
  osm_id?: number;
}

export async function verifyPhysicalAddressTool(
  address: string,
  expectedType: "office" | "residential" | "any" = "any"
): Promise<ToolExecutionResult> {
  const cleaned = address.trim();
  if (cleaned.length < 5) {
    return {
      ok: false,
      status: "error",
      summary: "Address is too short to geocode.",
      data: { address },
    };
  }

  const queryUrl = `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&limit=3&q=${encodeURIComponent(cleaned)}`;

  try {
    const res = await fetch(queryUrl, {
      signal: AbortSignal.timeout(5500),
      headers: {
        "User-Agent": "VeriHunt-Agent/1.0 (https://github.com/verihunt)",
        Accept: "application/json",
      },
    });

    if (!res.ok) {
      return {
        ok: false,
        status: "info",
        summary: `OpenStreetMap geocoder returned HTTP ${res.status}.`,
        data: { address: cleaned, httpStatus: res.status },
      };
    }

    const hits = (await res.json()) as NominatimHit[];
    if (!Array.isArray(hits) || hits.length === 0) {
      return {
        ok: true,
        status: "warn",
        summary: `Address "${cleaned}" could not be verified in OpenStreetMap — verify street number/spelling or treat as suspect.`,
        data: {
          address: cleaned,
          verified: false,
          matches: [],
        },
      };
    }

    const top = hits[0];
    const placeCategory = top.category ?? top.class ?? "unknown";
    const placeType = top.type ?? top.addresstype ?? "unknown";
    const osmUrl = `https://www.openstreetmap.org/?mlat=${top.lat}&mlon=${top.lon}#map=17/${top.lat}/${top.lon}`;

    let status: ToolExecutionResult["status"] = "pass";
    let mismatchNote = "";

    if (
      expectedType === "residential" &&
      ["office", "industrial", "commercial", "railway", "aeroway"].includes(
        placeCategory
      )
    ) {
      status = "warn";
      mismatchNote = ` Note: OSM classifies this location as "${placeCategory}/${placeType}", which may conflict with a residential rental claim.`;
    } else if (
      expectedType === "office" &&
      ["post_office", "parcel_locker"].includes(placeType)
    ) {
      status = "warn";
      mismatchNote = ` Note: OSM classifies this as a mail drop / post office (${placeType}), not a corporate HQ.`;
    }

    return {
      ok: true,
      status,
      summary: `Address resolved on OpenStreetMap: "${top.display_name}" (${placeCategory}/${placeType}).${mismatchNote}`,
      sourceUrl: osmUrl,
      data: {
        address: cleaned,
        verified: true,
        expectedType,
        topMatch: {
          name: top.name ?? null,
          displayName: top.display_name,
          category: placeCategory,
          type: placeType,
          lat: top.lat,
          lon: top.lon,
          osmUrl,
        },
        alternateMatchesCount: Math.max(0, hits.length - 1),
      },
    };
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      status: "info",
      summary: `Address geocoding timed out or failed: ${message}`,
      data: { address: cleaned, error: message },
    };
  }
}
