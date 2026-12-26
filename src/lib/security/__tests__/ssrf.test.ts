import { describe, expect, it } from "vitest";
import {
  isBlockedHostname,
  isPrivateIp,
  validatePublicUrl,
} from "../ssrf";

describe("SSRF guard", () => {
  it("blocks private IPv4 and cloud metadata ranges", () => {
    expect(isPrivateIp("127.0.0.1")).toBe(true);
    expect(isPrivateIp("10.0.0.5")).toBe(true);
    expect(isPrivateIp("172.16.0.1")).toBe(true);
    expect(isPrivateIp("192.168.1.42")).toBe(true);
    expect(isPrivateIp("169.254.169.254")).toBe(true);
    expect(isPrivateIp("100.64.0.1")).toBe(true);
  });

  it("blocks IPv6 loopback, ULA, link-local, and IPv4-mapped loopback", () => {
    expect(isPrivateIp("::1")).toBe(true);
    expect(isPrivateIp("fe80::1")).toBe(true);
    expect(isPrivateIp("fc00::1234")).toBe(true);
    expect(isPrivateIp("::ffff:127.0.0.1")).toBe(true);
  });

  it("allows public IPv4 addresses", () => {
    expect(isPrivateIp("8.8.8.8")).toBe(false);
    expect(isPrivateIp("1.1.1.1")).toBe(false);
    expect(isPrivateIp("54.187.205.235")).toBe(false);
  });

  it("blocks internal hostnames", () => {
    expect(isBlockedHostname("localhost")).toBe(true);
    expect(isBlockedHostname("metadata.google.internal")).toBe(true);
    expect(isBlockedHostname("router.local")).toBe(true);
    expect(isBlockedHostname("127.0.0.1")).toBe(true);
    expect(isBlockedHostname("stripe.com")).toBe(false);
  });

  it("rejects non-HTTP protocols and embedded credentials", async () => {
    await expect(validatePublicUrl("file:///etc/passwd")).rejects.toThrow(
      /Blocked protocol|Invalid URL/i
    );
    await expect(validatePublicUrl("javascript:alert(1)")).rejects.toThrow();
    await expect(
      validatePublicUrl("https://user:pass@stripe.com")
    ).rejects.toThrow(/credentials/i);
    await expect(
      validatePublicUrl("http://169.254.169.254/latest/meta-data/")
    ).rejects.toThrow(/Blocked/i);
  });
});
