import tls from "node:tls";
import { validatePublicUrl } from "@/lib/security/ssrf";
import type { ToolExecutionResult } from "@/lib/types/investigation";
import { extractHostname } from "./domain-utils";

export async function inspectSslCertificateTool(
  domainOrUrl: string
): Promise<ToolExecutionResult> {
  const host = extractHostname(domainOrUrl);
  if (!host) {
    return {
      ok: false,
      status: "error",
      summary: `Invalid domain for SSL check: ${domainOrUrl}`,
      data: { input: domainOrUrl },
    };
  }

  // Enforce SSRF & private IP checks before opening TLS socket
  try {
    await validatePublicUrl(`https://${host}`);
  } catch (err) {
    const message = err instanceof Error ? err.message : String(err);
    const isDnsFail = /ENOTFOUND|EAI_AGAIN/i.test(message);
    return {
      ok: false,
      status: isDnsFail ? "fail" : "warn",
      summary: isDnsFail
        ? `SSL check failed: ${host} does not resolve in DNS.`
        : `SSL check blocked/failed for ${host}: ${message}`,
      data: { host, error: message },
    };
  }

  return new Promise<ToolExecutionResult>((resolve) => {
    let settled = false;
    const finish = (result: ToolExecutionResult) => {
      if (settled) return;
      settled = true;
      socket.destroy();
      resolve(result);
    };

    const socket = tls.connect({
      host,
      port: 443,
      servername: host,
      rejectUnauthorized: false,
      timeout: 4000,
    });

    const timer = setTimeout(() => {
      finish({
        ok: false,
        status: "warn",
        summary: `TLS handshake timed out on port 443 for ${host}.`,
        data: { host, timeout: true },
      });
    }, 4200);

    socket.once("secureConnect", () => {
      clearTimeout(timer);
      const cert = socket.getPeerCertificate();
      if (!cert || Object.keys(cert).length === 0) {
        finish({
          ok: false,
          status: "fail",
          summary: `${host} did not present an SSL/TLS certificate.`,
          data: { host, hasCertificate: false },
        });
        return;
      }

      const validFromMs = cert.valid_from ? Date.parse(cert.valid_from) : NaN;
      const validToMs = cert.valid_to ? Date.parse(cert.valid_to) : NaN;
      const now = Date.now();
      const certAgeDays = Number.isNaN(validFromMs)
        ? null
        : Math.max(0, Math.floor((now - validFromMs) / (1000 * 60 * 60 * 24)));
      const daysUntilExpiry = Number.isNaN(validToMs)
        ? null
        : Math.floor((validToMs - now) / (1000 * 60 * 60 * 24));

      const issuer =
        [cert.issuer?.O, cert.issuer?.CN].filter(Boolean).join(" / ") ||
        "Unknown Issuer";
      const subjectCn = cert.subject?.CN ?? host;
      const sanList = (cert.subjectaltname ?? "")
        .split(",")
        .map((s) => s.trim().replace(/^DNS:/, ""))
        .filter(Boolean)
        .slice(0, 10);

      const authorized = socket.authorized;
      const expired = daysUntilExpiry !== null && daysUntilExpiry < 0;

      let status: ToolExecutionResult["status"] = "pass";
      if (!authorized || expired) {
        status = "fail";
      } else if (certAgeDays !== null && certAgeDays < 7) {
        status = "info";
      }

      finish({
        ok: true,
        status,
        summary: `SSL ${authorized ? "valid" : "UNTRUSTED"} for ${host} (issuer: ${issuer}, issued ${certAgeDays ?? "?"}d ago, expires in ${daysUntilExpiry ?? "?"}d).`,
        sourceUrl: `https://${host}`,
        data: {
          host,
          authorized,
          authorizationError: socket.authorizationError ?? null,
          subjectCn,
          issuer,
          validFrom: cert.valid_from ?? null,
          validTo: cert.valid_to ?? null,
          certAgeDays,
          daysUntilExpiry,
          sanList,
        },
      });
    });

    socket.once("error", (err) => {
      clearTimeout(timer);
      finish({
        ok: false,
        status: "warn",
        summary: `Could not establish HTTPS/TLS connection to ${host}: ${err.message}`,
        data: { host, error: err.message },
      });
    });
  });
}
