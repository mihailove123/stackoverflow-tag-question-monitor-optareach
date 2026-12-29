#!/usr/bin/env node
import { OptaReachApiError, OptaReachClient } from "./client.js";
import { pollOnce } from "./monitor.js";
import { ReviewStore, type ReviewState } from "./store.js";

const usage = `Stack Overflow Question Monitor with OptaReach

Usage:
  npm start -- searches
  npm start -- poll <searchId> [--once] [--interval-ms <milliseconds>]
  npm start -- queue [--all]
  npm start -- review <result-key-or-prefix> <pending|reviewed|ignored>

Set OPTAREACH_API_KEY before using commands that contact OptaReach.
`;

async function main(): Promise<void> {
  const [command, ...args] = process.argv.slice(2);
  if (!command || command === "help" || command === "--help") {
    process.stdout.write(usage);
    return;
  }
  const store = new ReviewStore(process.env.MONITOR_STATE_FILE ?? "./data/review-queue.json");
  if (command === "queue") {
    const all = args.includes("--all");
    const allItems = await store.list();
    const items = all ? allItems : allItems.filter((item) => item.state === "pending");
    output({ state: items.length === 0 ? "empty" : "ready", count: items.length, total: allItems.length, items });
    return;
  }
  if (command === "review") {
    const [key, state] = args;
    if (!key || !isReviewState(state)) throw new Error("review requires an item key and pending, reviewed, or ignored state.");
    output({ state: "updated", item: await store.setState(key, state) });
    return;
  }

  const apiKey = process.env.OPTAREACH_API_KEY;
  if (!apiKey) throw new Error("OPTAREACH_API_KEY is not set. Copy .env.example values into your environment; do not commit credentials.");
  const client = new OptaReachClient(apiKey);
  if (command === "searches") {
    output({ state: "ready", trackedSearches: await client.listTrackedSearches("stackoverflow") });
    return;
  }
  if (command === "poll") {
    const searchId = args[0];
    if (!searchId || searchId.startsWith("--")) throw new Error("poll requires the tracked search ID returned by OptaReach.");
    const once = args.includes("--once");
    const interval = readInterval(args);
    do {
      const report = await pollOnce(client, store, searchId);
      output({ state: report.fetched === 0 ? "empty" : "polled", ...report });
      if (once) break;
      await sleep(interval);
    } while (true);
    return;
  }
  throw new Error(`Unknown command '${command}'.\n\n${usage}`);
}

function readInterval(args: string[]): number {
  const index = args.indexOf("--interval-ms");
  const raw = index >= 0 ? args[index + 1] : process.env.POLL_INTERVAL_MS ?? "60000";
  const value = Number(raw);
  if (!Number.isSafeInteger(value) || value < 1000) throw new Error("Polling interval must be an integer of at least 1000 milliseconds.");
  return value;
}

function isReviewState(value: string | undefined): value is ReviewState {
  return value === "pending" || value === "reviewed" || value === "ignored";
}
function sleep(ms: number): Promise<void> { return new Promise((resolve) => setTimeout(resolve, ms)); }
function output(value: unknown): void { process.stdout.write(`${JSON.stringify(value, null, 2)}\n`); }

main().catch((error: unknown) => {
  const message = error instanceof OptaReachApiError
    ? `${error.category} error (${error.status}): ${error.message}`
    : error instanceof Error ? error.message : "Unexpected failure.";
  process.stderr.write(`${JSON.stringify({ state: "error", message })}\n`);
  process.exitCode = 1;
});
