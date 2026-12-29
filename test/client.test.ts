import test from "node:test";
import assert from "node:assert/strict";
import { OptaReachApiError, OptaReachClient } from "../src/client.js";

function response(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

test("lists tracked searches through the documented route and API-key header", async () => {
  let requestedUrl = "";
  let sentKey: string | null = null;
  const client = new OptaReachClient("test-key", async (input, init) => {
    requestedUrl = String(input);
    sentKey = new Headers(init?.headers).get("x-api-key");
    return response(200, { data: [{ name: "tag search" }] });
  });
  assert.deepEqual(await client.listTrackedSearches("stackoverflow"), [{ name: "tag search" }]);
  assert.equal(requestedUrl, "https://optareach.com/api/v1/platforms/stackoverflow/tracked-searches");
  assert.equal(sentKey, "test-key");
});

test("reads result items while treating result objects as opaque", async () => {
  const page = { items: [{ question: "opaque provider object" }], nextCursor: { token: "opaque" }, total: 1 };
  const client = new OptaReachClient("key", async () => response(200, { data: page }));
  assert.deepEqual(await client.listTrackedSearchResults("stackoverflow", "search/one"), page);
});

test("classifies permission, validation, rate-limit, and upstream failures", async (t) => {
  for (const [status, category] of [[403, "permission"], [422, "validation"], [429, "rate_limit"], [503, "upstream"]] as const) {
    await t.test(String(status), async () => {
      const client = new OptaReachClient("key", async () => response(status, { error: { code: "documented-envelope", message: "Request denied" } }));
      await assert.rejects(client.listTrackedSearches(), (error: unknown) => {
        assert.ok(error instanceof OptaReachApiError);
        assert.equal(error.category, category);
        assert.equal(error.message, "Request denied");
        return true;
      });
    });
  }
});

test("rejects malformed successful response shapes", async () => {
  const client = new OptaReachClient("key", async () => response(200, { data: { unexpected: [] } }));
  await assert.rejects(client.listTrackedSearches(), (error: unknown) => error instanceof OptaReachApiError && error.category === "protocol");
});
