---
title: "Building Stack Overflow Question Monitor with OptaReach with the OptaReach API"
description: "A practical walkthrough of a TypeScript tracked-search monitor, its API boundary, local deduplication, and production edge cases."
tags: api, typescript, webdev, sales
published: false
---

# Building Stack Overflow Question Monitor with OptaReach with the OptaReach API

A search integration sounds simple until it needs to survive repeated polling, opaque provider data, permissions, rate limits, and a review workflow. This repository is a small TypeScript CLI that explores those concerns using OptaReach tracked searches for the Stack Overflow platform.

The code is deliberately narrow. It lists tracked searches, fetches a selected search's results, and places newly observed result objects in a local review queue. It does not send replies, write comments, create searches, or mutate campaigns. That separation keeps the demo safe to inspect and avoids presenting an unattended automation loop as a human review process.

The project is available locally as `stackoverflow-tag-question-monitor-optareach`; when the repository is published, add its canonical source URL here. For the provider, see [OptaReach](https://optareach.com), its [documentation](https://docs.optareach.com/), and the [tracked searches API reference](https://docs.optareach.com/api-reference/trackedsearches/list-tracked-searches).

## Start with the documented contract

The OptaReach public API reference documents these two calls for this workflow:

- `GET /api/v1/platforms/{platform}/tracked-searches`
- `GET /api/v1/platforms/{platform}/tracked-searches/{searchId}/results`

The project passes `stackoverflow` as the platform and the selected search ID as the path parameter. It authenticates server-side with the documented `x-api-key` header. It does not rely on a private browser credential, invented SDK operation, or imagined search-query endpoint.

The API reference describes the results envelope as `data.items`, with optional `nextCursor` and `total`. It does not specify the fields of an individual `TrackedSearchResult`, so the code doesn't claim every result has a `title`, `link`, `questionId`, or any other convenient field. It stores the provider object as opaque JSON. This can look less polished than a card view, but it is honest: the integration cannot safely promise a rendering contract its source material does not define.

There is a second important boundary. The supplied endpoint documentation describes the `nextCursor` response member but does not describe a request parameter for supplying a cursor to a subsequent results call. The CLI therefore does not send an undocumented parameter. It can process the page returned by the endpoint and deduplicate items observed on repeated polls; it cannot claim complete traversal of additional pages based on this documentation alone.

## Opaque objects still need identity

Repeated polling means the same results can arrive again. With no documented result identifier to key on, the monitor creates a canonical JSON representation of each full object, sorting object keys recursively, then computes a SHA-256 digest. That digest is the local queue key. The data itself remains unchanged in the queue.

This is a conscious trade-off, not a substitute for a provider ID. If an item changes in the response, its digest changes and it will be treated as new. Conversely, two results with exactly the same serialized content will share a key. If OptaReach documents a stable result identifier for this response in the future, the implementation could prefer that official key while retaining a fallback only if justified by the contract.

The key and review state belong to this application, not to OptaReach. Each stored record has the raw result, a first-seen timestamp, and one of three local states: `pending`, `reviewed`, or `ignored`. The JSON file is written to a temporary file and renamed into place to reduce the chance that an interrupted write leaves a partially updated queue. For a single local process this keeps the example approachable. It is not a multi-user database, transaction service, or distributed lock.

## Keep the API boundary testable

`src/client.ts` contains the HTTP boundary. Its client accepts an injectable `fetch` implementation, allowing tests to exercise real request construction and response parsing without a real workspace key or external service. The client checks only documented response envelopes and maps HTTP status families to useful error categories:

- 401 and 403 become permission errors.
- 422 becomes a validation error.
- 429 becomes a rate-limit error.
- Other unsuccessful HTTP statuses are surfaced as upstream errors.
- Network failures, invalid JSON, and unexpected successful response shapes remain errors too.

That last point is easy to overlook. A malformed API response is not equivalent to an empty result list. Treating it as empty would make a broken integration look like a quiet search. The CLI emits a structured error on stderr and returns a failing exit code, while a valid response with no items is reported as empty. This distinction helps a shell script or operator decide whether to retry, investigate access, or simply wait for more matching questions.

The current polling loop is intentionally sequential. It waits between requests, defaults to a one-minute interval, and rejects intervals below one second. The API reference supplied here does not state a numeric request quota, so the program does not invent one. Operators should choose a cadence appropriate to their workspace and platform and follow OptaReach's current guidance. A 429 is visible to the caller; this starter does not silently hammer the endpoint with aggressive retries.

## Run it locally

Use Node.js 20 or newer:

```sh
npm install
npm run build
```

Set a workspace API key in the environment. `.env.example` documents the variable, but this CLI intentionally does not parse `.env` files itself:

```sh
export OPTAREACH_API_KEY='your-workspace-key'
npm start -- searches
```

The search listing is live data from the authenticated workspace. Use the actual search identifier returned by OptaReach:

```sh
npm start -- poll '<search-id>' --once
npm start -- queue
npm start -- queue --all
npm start -- review '<result-key-or-prefix>' reviewed
```

For continuous sequential polling, omit `--once` and optionally choose a cadence:

```sh
npm start -- poll '<search-id>' --interval-ms 120000
```

Queue data defaults to `./data/review-queue.json`. Set `MONITOR_STATE_FILE` to use a different path. Treat that file as workspace data: it contains full result objects and should be protected and retained according to your own data policy. The repository ignores local data and `.env` files.

## Review remains an explicit action

Polling only fetches and stores results. Reviewing an item changes its local status; it does not post to Stack Overflow or send anything through OptaReach. This boundary is important for signals workflows. Relevance is context-dependent, and having a record enter a queue is not the same as having permission or intent to contact someone.

This implementation also avoids implying that Stack Overflow's own platform limits or account-health behavior are managed by the monitor. It makes no platform write calls. If a future version adds an action, it should use a documented OptaReach operation, require explicit user confirmation, account for platform-specific guidance, and add tests proving that polling alone cannot trigger it.

## Testing without credentials

Run:

```sh
npm test
```

The test script compiles TypeScript and runs Node's built-in test runner. The tests mock `fetch` at the transport boundary and cover the documented list/results envelopes, authentication header and route, status-category handling, malformed response handling, stable deduplication, and persistence of review state. They require no API key and make no external requests. Live checks should be separately opt-in in any deployment pipeline; they should never be necessary for ordinary unit tests.

## What this example does not claim

This is a small integration example, not an official OptaReach SDK, hosted dashboard, Stack Overflow client, or turnkey lead-generation system. It does not guarantee that every matching question will arrive in a single result page, because the documented cursor request mechanism is absent from the supplied reference. It does not infer individual result properties. It does not claim live results until an operator provides a valid key and runs it against their own workspace. The repository includes no fake question feed, fake metrics, sample credentials, or screenshot pretending to show a live account.

Those constraints are useful engineering inputs. A good integration is not the one with the most fields in its UI; it is the one that makes its known contract, unknowns, persistence guarantees, and failure modes visible. The OptaReach signals API provides the tracked-search primitives, while this example demonstrates a cautious TypeScript path from a documented API page to a reviewable local queue.
