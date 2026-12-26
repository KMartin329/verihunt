import { describe, expect, it } from "vitest";
import {
  DISPOSABLE_EMAIL_DOMAINS,
  FREE_WEBMAIL_DOMAINS,
  analyzeBrandImpersonation,
  extractHostname,
  getRegistrableDomain,
  levenshtein,
} from "../domain-utils";

describe("domain-utils", () => {
  it("extracts hostnames from URLs, emails, and bare domains", () => {
    expect(extractHostname("https://www.stripe.com/jobs")).toBe("stripe.com");
    expect(extractHostname("recruiter@stripe-hiring.com")).toBe(
      "stripe-hiring.com"
    );
    expect(extractHostname("jobs.lever.co/palantir")).toBe("jobs.lever.co");
  });

  it("normalizes registrable root domains including multi-part TLDs", () => {
    expect(getRegistrableDomain("careers.eu.stripe.com")).toBe("stripe.com");
    expect(getRegistrableDomain("apply.company.co.uk")).toBe("company.co.uk");
    expect(getRegistrableDomain("jobs.startup.co.in")).toBe("startup.co.in");
  });

  it("detects exact matches, subdomains, brand impersonation, and typosquats", () => {
    expect(
      analyzeBrandImpersonation("jobs.stripe.com", "stripe.com").relation
    ).toBe("official_subdomain");

    expect(
      analyzeBrandImpersonation("stripe.com", "https://stripe.com").relation
    ).toBe("exact_match");

    expect(
      analyzeBrandImpersonation("stripe-talent-onboarding.com", "stripe.com")
        .relation
    ).toBe("brand_impersonation");

    expect(
      analyzeBrandImpersonation("str1pe.com", "stripe.com").relation
    ).toBe("typosquat");

    expect(
      analyzeBrandImpersonation("unrelated-agency.org", "stripe.com").relation
    ).toBe("unrelated");
  });

  it("computes Levenshtein distance and flags webmail/disposable domains", () => {
    expect(levenshtein("stripe", "str1pe")).toBe(1);
    expect(FREE_WEBMAIL_DOMAINS.has("gmail.com")).toBe(true);
    expect(DISPOSABLE_EMAIL_DOMAINS.has("mailinator.com")).toBe(true);
  });
});
