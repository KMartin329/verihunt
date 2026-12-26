import { describe, expect, it, vi } from "vitest";
import {
  DEFAULT_MODEL_CHAIN,
  buildModelChain,
  isFallbackableModelError,
  runWithModelFallback,
} from "../models";

describe("model fallback chain", () => {
  it("puts preferred model first and deduplicates fallbacks", () => {
    const chain = buildModelChain(
      "gemini-3.5-flash-lite",
      "gemini-4-helium, gemini-3.5-flash"
    );
    expect(chain[0]).toBe("gemini-3.5-flash-lite");
    expect(chain[1]).toBe("gemini-4-helium");
    expect(chain[2]).toBe("gemini-3.5-flash");
    expect(new Set(chain).size).toBe(chain.length);
    expect(DEFAULT_MODEL_CHAIN[0]).toBe("gemini-3.5-flash-lite");
    expect(DEFAULT_MODEL_CHAIN[1]).toBe("gemini-3.5-flash");
  });

  it("identifies fallbackable errors vs auth errors", () => {
    expect(isFallbackableModelError(new Error("429 RESOURCE_EXHAUSTED"))).toBe(
      true
    );
    expect(isFallbackableModelError(new Error("503 UNAVAILABLE"))).toBe(true);
    expect(isFallbackableModelError(new Error("404 NOT_FOUND"))).toBe(true);
    expect(
      isFallbackableModelError(new Error("API_KEY_INVALID: API key not valid"))
    ).toBe(false);
  });

  it("falls back automatically on 429/503 and returns the healthy model", async () => {
    const onFallback = vi.fn();
    const res = await runWithModelFallback(
      ["gemini-3.5-flash", "gemini-4-helium", "gemini-3.5-flash-lite"],
      async (model) => {
        if (model === "gemini-3.5-flash") {
          throw new Error("429 RESOURCE_EXHAUSTED");
        }
        return `ok:${model}`;
      },
      { onFallback }
    );

    expect(res.value).toBe("ok:gemini-4-helium");
    expect(res.modelUsed).toBe("gemini-4-helium");
    expect(res.remainingModels).toEqual([
      "gemini-4-helium",
      "gemini-3.5-flash-lite",
    ]);
    expect(onFallback).toHaveBeenCalledTimes(1);
  });

  it("fails fast on invalid API key without trying fallback models", async () => {
    const fn = vi.fn(async () => {
      throw new Error("400 API_KEY_INVALID");
    });

    await expect(
      runWithModelFallback(["gemini-3.5-flash", "gemini-4-helium"], fn)
    ).rejects.toThrow(/API_KEY_INVALID/);

    expect(fn).toHaveBeenCalledTimes(1);
  });
});
