export type JsonObject = Record<string, unknown>;

export class OptaReachApiError extends Error {
  constructor(
    message: string,
    readonly status: number,
    readonly category: "permission" | "validation" | "rate_limit" | "upstream" | "protocol",
    readonly responseBody?: unknown,
  ) {
    super(message);
    this.name = "OptaReachApiError";
  }
}

export class OptaReachClient {
  constructor(
    private readonly apiKey: string,
    private readonly fetchImpl: typeof fetch = fetch,
    private readonly baseUrl = "https://optareach.com/api/v1",
  ) {}

  async listTrackedSearches(platform = "stackoverflow"): Promise<unknown[]> {
    const payload = await this.get(`/platforms/${encodeURIComponent(platform)}/tracked-searches`);
    if (!isObject(payload) || !Array.isArray(payload.data)) {
      throw new OptaReachApiError("OptaReach returned an unexpected tracked-search list shape.", 200, "protocol", payload);
    }
    return payload.data;
  }

  async listTrackedSearchResults(platform: string, searchId: string): Promise<{ items: unknown[]; nextCursor?: unknown; total?: number }> {
    const path = `/platforms/${encodeURIComponent(platform)}/tracked-searches/${encodeURIComponent(searchId)}/results`;
    const payload = await this.get(path);
    if (!isObject(payload) || !isObject(payload.data) || !Array.isArray(payload.data.items)) {
      throw new OptaReachApiError("OptaReach returned an unexpected tracked-search results shape.", 200, "protocol", payload);
    }
    const page = payload.data;
    const result: { items: unknown[]; nextCursor?: unknown; total?: number } = { items: page.items as unknown[] };
    if ("nextCursor" in page) result.nextCursor = page.nextCursor;
    if (typeof page.total === "number") result.total = page.total;
    return result;
  }

  private async get(path: string): Promise<unknown> {
    let response: Response;
    try {
      // This is the sole HTTP boundary: only documented GET routes and x-api-key auth are used.
      response = await this.fetchImpl(`${this.baseUrl}${path}`, {
        method: "GET",
        headers: { "x-api-key": this.apiKey, accept: "application/json" },
        signal: AbortSignal.timeout(30_000),
      });
    } catch (error) {
      throw new Error(`Could not reach OptaReach: ${error instanceof Error ? error.message : "network failure"}`);
    }

    let body: unknown;
    try {
      body = await response.json();
    } catch {
      body = undefined;
    }
    if (!response.ok) {
      const category = response.status === 401 || response.status === 403
        ? "permission"
        : response.status === 422
          ? "validation"
          : response.status === 429
            ? "rate_limit"
            : "upstream";
      const message = isObject(body) && isObject(body.error) && typeof body.error.message === "string"
        ? body.error.message
        : `OptaReach request failed with HTTP ${response.status}.`;
      throw new OptaReachApiError(message, response.status, category, body);
    }
    if (body === undefined) {
      throw new OptaReachApiError("OptaReach response was not valid JSON.", response.status, "protocol");
    }
    return body;
  }
}

function isObject(value: unknown): value is JsonObject {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}
