import dns from "node:dns/promises";
import net from "node:net";

const BLOCKED_HOSTNAMES = new Set([
  "localhost",
  "localhost.localdomain",
  "metadata.google.internal",
  "metadata",
  "instance-data",
]);

const BLOCKED_SUFFIXES = [
  ".local",
  ".internal",
  ".localhost",
  ".home.arpa",
  ".lan",
];

function ipv4ToInt(ip: string): number {
  const parts = ip.split(".").map(Number);
  return (
    ((parts[0] << 24) | (parts[1] << 16) | (parts[2] << 8) | parts[3]) >>> 0
  );
}

function inCidr4(ipInt: number, base: string, maskBits: number): boolean {
  const mask = maskBits === 0 ? 0 : (~0 << (32 - maskBits)) >>> 0;
  return (ipInt & mask) === (ipv4ToInt(base) & mask);
}

export function isPrivateIp(rawIp: string): boolean {
  const ip = rawIp.trim().toLowerCase();

  // Handle IPv4-mapped IPv6 like ::ffff:127.0.0.1
  if (ip.startsWith("::ffff:")) {
    const mapped = ip.slice(7);
    if (net.isIPv4(mapped)) {
      return isPrivateIp(mapped);
    }
  }

  if (net.isIPv4(ip)) {
    const n = ipv4ToInt(ip);
    return (
      inCidr4(n, "0.0.0.0", 8) || // Current network
      inCidr4(n, "10.0.0.0", 8) || // RFC 1918
      inCidr4(n, "100.64.0.0", 10) || // CGNAT
      inCidr4(n, "127.0.0.0", 8) || // Loopback
      inCidr4(n, "169.254.0.0", 16) || // Link-local / Cloud metadata
      inCidr4(n, "172.16.0.0", 12) || // RFC 1918
      inCidr4(n, "192.0.0.0", 24) || // IETF protocol
      inCidr4(n, "192.0.2.0", 24) || // TEST-NET-1
      inCidr4(n, "192.168.0.0", 16) || // RFC 1918
      inCidr4(n, "198.18.0.0", 15) || // Benchmarking
      inCidr4(n, "224.0.0.0", 4) || // Multicast
      inCidr4(n, "240.0.0.0", 4) // Reserved
    );
  }

  if (net.isIPv6(ip)) {
    return (
      ip === "::" ||
      ip === "::1" ||
      ip.startsWith("fc") ||
      ip.startsWith("fd") ||
      ip.startsWith("fe8") ||
      ip.startsWith("fe9") ||
      ip.startsWith("fea") ||
      ip.startsWith("feb") ||
      ip.startsWith("ff")
    );
  }

  // Anything unparseable as a valid IP is treated as unsafe
  return true;
}

export function isBlockedHostname(hostname: string): boolean {
  const host = hostname.trim().toLowerCase().replace(/\.$/, "");
  if (!host) return true;
  if (BLOCKED_HOSTNAMES.has(host)) return true;
  if (BLOCKED_SUFFIXES.some((suffix) => host.endsWith(suffix))) return true;
  if (net.isIP(host) !== 0) {
    return isPrivateIp(host);
  }
  return false;
}

export async function validatePublicUrl(rawUrl: string): Promise<URL> {
  const trimmed = rawUrl.trim();
  const hasExplicitScheme = /^[a-zA-Z][a-zA-Z0-9+.-]*:/.test(trimmed);
  const normalized = hasExplicitScheme ? trimmed : `https://${trimmed}`;

  let parsed: URL;
  try {
    parsed = new URL(normalized);
  } catch {
    throw new Error(`Invalid URL: ${rawUrl}`);
  }

  if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
    throw new Error(`Blocked protocol: ${parsed.protocol}`);
  }

  if (parsed.username || parsed.password) {
    throw new Error("URLs with embedded credentials are not permitted.");
  }

  const hostname = parsed.hostname.toLowerCase();
  if (isBlockedHostname(hostname)) {
    throw new Error(`Blocked private or internal host: ${hostname}`);
  }

  // Resolve DNS to prevent DNS rebinding to internal IPs
  if (net.isIP(hostname) === 0) {
    try {
      const addresses = await dns.lookup(hostname, { all: true });
      if (!addresses.length) {
        throw new Error(`DNS lookup returned no addresses for ${hostname}`);
      }
      for (const addr of addresses) {
        if (isPrivateIp(addr.address)) {
          throw new Error(
            `Blocked host ${hostname} resolving to private IP ${addr.address}`
          );
        }
      }
    } catch (err) {
      if (err instanceof Error && err.message.startsWith("Blocked host")) {
        throw err;
      }
      // Allow ENOTFOUND / NXDOMAIN to bubble as clean network error so tools can report unregistered domain
      throw err;
    }
  }

  return parsed;
}

export interface SafeFetchResult {
  finalUrl: string;
  redirectChain: string[];
  status: number;
  contentType: string;
  text: string;
  truncated: boolean;
}

export async function safeFetch(
  rawUrl: string,
  options?: {
    timeoutMs?: number;
    maxBytes?: number;
    maxRedirects?: number;
    headers?: Record<string, string>;
  }
): Promise<SafeFetchResult> {
  const timeoutMs = options?.timeoutMs ?? 6000;
  const maxBytes = options?.maxBytes ?? 512 * 1024;
  const maxRedirects = options?.maxRedirects ?? 5;

  let currentUrl = (await validatePublicUrl(rawUrl)).toString();
  const redirectChain: string[] = [currentUrl];

  for (let hop = 0; hop <= maxRedirects; hop++) {
    const response = await fetch(currentUrl, {
      method: "GET",
      redirect: "manual",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "User-Agent":
          "Mozilla/5.0 (compatible; VeriHunt-Agent/1.0; +https://github.com/verihunt)",
        Accept:
          "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.8",
        "Accept-Language": "en-US,en;q=0.9",
        ...options?.headers,
      },
    });

    if (
      response.status >= 300 &&
      response.status < 400 &&
      response.headers.get("location")
    ) {
      if (hop === maxRedirects) {
        throw new Error("Too many redirects while fetching target URL.");
      }
      const nextRaw = new URL(
        response.headers.get("location")!,
        currentUrl
      ).toString();
      const validatedNext = await validatePublicUrl(nextRaw);
      currentUrl = validatedNext.toString();
      redirectChain.push(currentUrl);
      continue;
    }

    const contentType = response.headers.get("content-type") ?? "";
    const reader = response.body?.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;
    let truncated = false;

    if (reader) {
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (!value) continue;
        if (totalBytes + value.byteLength > maxBytes) {
          chunks.push(value.subarray(0, maxBytes - totalBytes));
          truncated = true;
          await reader.cancel().catch(() => {});
          break;
        }
        chunks.push(value);
        totalBytes += value.byteLength;
      }
    }

    const combined = new Uint8Array(
      chunks.reduce((acc, c) => acc + c.byteLength, 0)
    );
    let offset = 0;
    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const text = new TextDecoder("utf-8", { fatal: false }).decode(combined);

    return {
      finalUrl: currentUrl,
      redirectChain,
      status: response.status,
      contentType,
      text,
      truncated,
    };
  }

  throw new Error("Redirect limit exceeded.");
}
