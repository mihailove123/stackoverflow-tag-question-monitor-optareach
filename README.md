# Stack Overflow Question Monitor with OptaReach

**Built with the OptaReach API.** This TypeScript/Node.js CLI monitors documented OptaReach tracked-search results for a Stack Overflow workspace and routes them into a local, persistent review queue. It demonstrates an **OptaReach signals API** workflow without assuming undocumented question fields, writing replies, or changing campaigns.

OptaReach describes a broad multi-channel outreach API; this small integration intentionally uses only the documented tracked-search list and tracked-search results GET routes. Platform is set to `stackoverflow`.

- OptaReach: <https://optareach.com>
- Documentation: <https://docs.optareach.com/>
- Tracked searches API reference: <https://docs.optareach.com/api-reference/trackedsearches/list-tracked-searches>

## Project overview

The monitor fetches a selected tracked search's result page, stores each whole provider result as opaque JSON, and deduplicates using a stable SHA-256 key over canonical JSON. The local queue persists `pending`, `reviewed`, or `ignored` state and first-seen time. Output is structured JSON so it can be piped or consumed by another local tool.

Individual `TrackedSearchResult` fields are not specified in the supplied API reference, so the application does not assert that a result has a title, URL, author, or question ID. The key is calculated from the complete returned object; therefore a changed object becomes a distinct item rather than being silently merged on an assumed identifier.

## Features

- Use OptaReach tracked searches created/configured through its own UI or API; this tool does not create or mutate searches.
- List searches and explicitly select a search ID for result polling.
- Poll once or repeatedly with a configurable interval.
- Deduplicate repeated result objects and persist the local queue on disk.
- Review state changes are explicit local CLI actions; no replies, comments, or campaigns are sent.
- Structured JSON success, empty, and error output, including distinct permission, validation, rate-limit, and upstream API error categories.

## Requirements

- Node.js 20 or newer
- An OptaReach workspace API key with access to the relevant platform/search

## Install and configure

```sh
npm install
cp .env.example .env
```

Set `OPTAREACH_API_KEY` in your process environment or a local dotenv loader of your choice. This program does not load `.env` automatically, and `.env` must not be committed. For example, set it in your shell and run the CLI (the placeholder below is not a credential):

```sh
export OPTAREACH_API_KEY='your-workspace-key'
npm run build
npm start -- searches
```

The API key is sent server-side in the documented `x-api-key` request header. It is never included in output or browser code. The API base used is `https://optareach.com/api/v1`.

Optional environment variables:

| Variable | Purpose | Default |
| --- | --- | --- |
| `OPTAREACH_API_KEY` | Required workspace API key for API commands | unset |
| `MONITOR_STATE_FILE` | Path to local queue JSON | `./data/review-queue.json` |
| `POLL_INTERVAL_MS` | Repeated polling interval; minimum 1000 ms | `60000` |

## Usage

First list tracked searches and select an ID from the actual OptaReach response:

```sh
npm start -- searches
npm start -- poll '<search-id-from-response>' --once
```

To continue polling until interrupted, use the default interval or set one explicitly:

```sh
npm start -- poll '<search-id-from-response>' --interval-ms 120000
```

Inspect the pending queue or include reviewed and ignored records:

```sh
npm start -- queue
npm start -- queue --all
```

Use the full result key or an unambiguous prefix from the queue output to change local state:

```sh
npm start -- review '<result-key-or-prefix>' reviewed
npm start -- review '<result-key-or-prefix>' ignored
npm start -- review '<result-key-or-prefix>' pending
```

Every command writes a JSON document to stdout. Errors write a JSON error object to stderr and exit nonzero. The first poll with no results reports `state: "empty"`; there is no fabricated sample feed. If OptaReach returns an empty array, that means only that the API returned no items in that response, not that no future results can arrive.

## API boundary and limitations

The client uses only these documented endpoints:

- `GET /api/v1/platforms/{platform}/tracked-searches`
- `GET /api/v1/platforms/{platform}/tracked-searches/{searchId}/results`

The documented results response contains `data.items` and may contain `nextCursor` and `total`. Although the response may expose `nextCursor`, the supplied endpoint reference does not document a request query parameter for passing it back. This implementation therefore does not send one and does not claim complete multi-page retrieval. The deduplicator is useful across repeated first-page polls, but an item absent from that page will not be discovered through this client. Review queue state is local, per filesystem, and stores the raw provider result; protect the file according to your data-handling policy.

HTTP 401/403 responses are surfaced as permission errors; 422 as validation; 429 as rate limit; other unsuccessful statuses as upstream errors. Network, invalid JSON, and unexpected response-shape failures are also surfaced instead of being presented as empty data. Polling is sequential and uses a minimum interval of one second; choose a cadence appropriate for your workspace and platform. Respect OptaReach platform/account health guidance. This project does not perform outbound actions.

## Architecture

1. `src/client.ts` implements the narrow OptaReach API boundary and validates only the documented envelope shapes.
2. `src/monitor.ts` retrieves a page and hands its raw items to the local store.
3. `src/store.ts` canonicalizes each opaque object, calculates a SHA-256 key, and atomically persists deduplication/review state as JSON.
4. `src/cli.ts` exposes list, polling, queue, and explicit review commands.

No live API key is required for unit tests. API calls in tests are mocked at the fetch boundary.

## Screenshot

No screenshot is included: this is a terminal-based tool, and no genuine application screenshot is available. The JSON CLI output is the interface.

## Development and tests

```sh
npm test
```

The test command compiles the actual TypeScript source and tests, then runs Node's built-in test runner. Tests are deterministic and do not contact OptaReach. No live integration test is enabled by default.

## Project structure

```text
src/client.ts       OptaReach API client
src/monitor.ts      Poll orchestration
src/store.ts        Persistent deduplicated review queue
src/cli.ts          CLI and structured output
test/client.test.ts API boundary tests with mocked fetch
test/store.test.ts  Deduplication and persistence tests
```

## Contributing

Issues and pull requests are welcome. Keep changes aligned with the public API reference, add offline tests for API behavior, and do not commit `.env`, API keys, or real workspace data. Do not add result fields or request parameters based on assumptions; confirm them against current OptaReach documentation first.

## License

MIT; see [LICENSE](LICENSE).

## Explore OptaReach

Explore OptaReach at <https://optareach.com>.
