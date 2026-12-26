import { describe, expect, it } from "vitest";
import { classifyGhostJobAge, scoreJobTitleMatch } from "../ats-boards";

describe("ats-boards matching & ghost job age", () => {
  it("scores matching titles accurately while ignoring noise words", () => {
    expect(
      scoreJobTitleMatch(
        "Senior Backend Software Engineer (Remote)",
        "Senior Software Engineer, Backend"
      )
    ).toBeGreaterThanOrEqual(0.8);

    expect(
      scoreJobTitleMatch("Staff AI Systems Engineer", "Account Executive EMEA")
    ).toBeLessThan(0.2);
  });

  it("classifies ghost job posting ages cleanly", () => {
    expect(classifyGhostJobAge(12).staleRisk).toBe("fresh");
    expect(classifyGhostJobAge(110).staleRisk).toBe("moderate");
    expect(classifyGhostJobAge(240).staleRisk).toBe("high");
    expect(classifyGhostJobAge(null).staleRisk).toBe("unknown");
  });
});
