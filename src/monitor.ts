import type { OptaReachClient } from "./client.js";
import type { ReviewStore } from "./store.js";

export async function pollOnce(client: OptaReachClient, store: ReviewStore, searchId: string) {
  const page = await client.listTrackedSearchResults("stackoverflow", searchId);
  const result = await store.addResults(page.items);
  return { searchId, fetched: page.items.length, added: result.added, pending: result.items.filter((item) => item.state === "pending").length, items: result.items };
}
