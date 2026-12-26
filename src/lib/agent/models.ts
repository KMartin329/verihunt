export const DEFAULT_MODEL_CHAIN = [
  "gemini-3.5-flash-lite",
  "gemini-3.5-flash",
  "gemini-3.1-flash-lite",
  "gemini-4-helium",
  "gemini-3.6-flash",
] as const;

export function buildModelChain(
  preferredModel?: string,
  extraFallbacksCsv?: string
): string[] {
  const raw: string[] = [];

  if (preferredModel?.trim()) {
    raw.push(preferredModel.trim());
  }

  if (extraFallbacksCsv?.trim()) {
    for (const item of extraFallbacksCsv.split(",")) {
      const cleaned = item.trim();
      if (cleaned) raw.push(cleaned);
    }
  }

  for (const fallback of DEFAULT_MODEL_CHAIN) {
    raw.push(fallback);
  }

  return Array.from(new Set(raw));
}

export function isFallbackableModelError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);

  // Never waste fallback calls on broken auth / invalid API key
  if (/API_KEY_INVALID|API key not valid|PERMISSION_DENIED|\b401\b/i.test(msg)) {
    return false;
  }

  return /429|RESOURCE_EXHAUSTED|quota|503|UNAVAILABLE|overloaded|high demand|500|INTERNAL|404|NOT_FOUND|DEADLINE_EXCEEDED|timed out|timeout/i.test(
    msg
  );
}

function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  modelName: string
): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = setTimeout(() => {
      reject(new Error(`Model ${modelName} timed out after ${timeoutMs}ms`));
    }, timeoutMs);

    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        clearTimeout(timer);
        reject(err);
      }
    );
  });
}

export async function runWithModelFallback<T>(
  models: string[],
  task: (model: string) => Promise<T>,
  options?: {
    signal?: AbortSignal;
    perModelTimeoutMs?: number;
    onFallback?: (failedModel: string, nextModel: string, reason: string) => void;
  }
): Promise<{ value: T; modelUsed: string; remainingModels: string[] }> {
  const chain = models.length > 0 ? models : [...DEFAULT_MODEL_CHAIN];
  const timeoutMs = options?.perModelTimeoutMs ?? 22_000;
  let lastError: unknown;

  for (let i = 0; i < chain.length; i++) {
    if (options?.signal?.aborted) {
      throw new Error("Investigation cancelled by client.");
    }

    const currentModel = chain[i];
    try {
      const value = await withTimeout(task(currentModel), timeoutMs, currentModel);
      return {
        value,
        modelUsed: currentModel,
        remainingModels: chain.slice(i),
      };
    } catch (err) {
      lastError = err;
      const canFallback =
        i < chain.length - 1 && isFallbackableModelError(err);

      if (!canFallback) {
        throw err;
      }

      const nextModel = chain[i + 1];
      const shortReason =
        err instanceof Error ? err.message.slice(0, 100) : String(err).slice(0, 100);
      options?.onFallback?.(currentModel, nextModel, shortReason);
    }
  }

  throw lastError instanceof Error
    ? lastError
    : new Error("All configured Gemini models failed.");
}
