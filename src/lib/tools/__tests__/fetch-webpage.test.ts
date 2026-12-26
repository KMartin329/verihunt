import { describe, expect, it } from "vitest";
import { parseHtmlEvidence } from "../fetch-webpage";

describe("parseHtmlEvidence", () => {
  it("extracts emails, ATS links, risky chat links, and cleans script tags", () => {
    const sampleHtml = `
      <!doctype html>
      <html>
        <head>
          <title>Acme Careers — Staff Engineer</title>
          <meta name="description" content="Join Acme engineering." />
          <link rel="canonical" href="https://acme.example/jobs/staff" />
        </head>
        <body>
          <script>const hidden = "ignore@script.com";</script>
          <h1>Staff Engineer</h1>
          <p>Contact hiring@acme.example or apply via our portal.</p>
          <a href="https://boards.greenhouse.io/acme/jobs/12345">Apply Now</a>
          <a href="https://t.me/acme_fake_hr">Quick Telegram Screening</a>
          <a href="mailto:talent@acme.example">Email Talent</a>
        </body>
      </html>
    `;

    const parsed = parseHtmlEvidence(sampleHtml, "https://acme.example/jobs/staff");

    expect(parsed.title).toBe("Acme Careers — Staff Engineer");
    expect(parsed.canonicalUrl).toBe("https://acme.example/jobs/staff");
    expect(parsed.emails).toContain("hiring@acme.example");
    expect(parsed.emails).toContain("talent@acme.example");
    expect(parsed.emails).not.toContain("ignore@script.com");
    expect(parsed.detectedAts).toEqual([
      {
        provider: "greenhouse",
        slug: "acme",
        url: "https://boards.greenhouse.io/acme/jobs/12345",
      },
    ]);
    expect(parsed.riskyLinks).toContain("https://t.me/acme_fake_hr");
  });
});
