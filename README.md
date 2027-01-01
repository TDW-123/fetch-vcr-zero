# fetch-vcr-zero

[![CI](https://github.com/TDW-123/fetch-vcr-zero/actions/workflows/ci.yml/badge.svg)](https://github.com/TDW-123/fetch-vcr-zero/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**Zero-dependency `globalThis.fetch` cassette recorder and deterministic offline replay engine for blazing-fast, free LLM and API unit tests.**

## Why This Exists

Calling live LLM APIs in CI is slow, flaky, and expensive. `fetch-vcr-zero` records HTTP calls once (automatically redacting auth headers and common JSON credentials) and replays them offline deterministically in microseconds.

## Benchmark

Measured on Node.js (`npm run bench`):

| Workload | Total Time | Throughput |
| --- | ---: | --- |
| 5,000 offline cassette replays | 100.28 ms | **49,863 replays/sec** |

## Quick Start

```ts
import { withCassette } from 'fetch-vcr-zero';

await withCassette({ cassettePath: './fixtures/chat.json', mode: 'auto' }, async () => {
  const res = await fetch('https://api.example.com/v1/chat', { method: 'POST', body: JSON.stringify({ prompt: 'hi' }) });
  console.log(await res.json());
});
```

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to add a custom request matcher in `src/matchers/`.

## 15 Good First Issues

1. Add `query-ignore` matcher ignoring volatile query params like `timestamp`
2. Add `body-json-sort` matcher canonicalizing JSON request bodies before hashing
3. Add `sse-stream` chunk timing replay option
4. Add `binary-base64` response encoding for images/audio
5. Add `gzip-cassette` compressed cassette storage mode
6. Add `expire-days` stale cassette warning
7. Add `passthrough` URL allowlist (e.g. `localhost`)
8. Scrub JSON credential fields (implemented)
9. Add `record-missing` mode (replay hits, record only misses)
10. Add `Vitest` / `Jest` setup helper docs
11. Add `CLI prune` removing unused cassette entries
12. Add `CLI diff` comparing two cassette snapshots
13. Add `multiple-responses` FIFO sequence matching for retries
14. Add custom `onMiss` hook for debugging unmatched requests
15. Add `HAR` export converter for browser DevTools inspection

## License

[MIT](LICENSE) © TDW-123

### Cassette privacy

String request bodies are matched by hash. Their plaintext is never saved, and changing credentials changes the match. Hashes do not protect weak secrets against guessing.

New recordings replace common JSON credential fields such as password, access_token, refreshToken, api-key and client_secret with [REDACTED], including inside arrays. Replay returns the masked copy. Live responses stay unchanged. Malformed nonempty responses declared as JSON are masked in full.

Review cassettes before sharing. URLs, free text, custom field names and existing recordings may still contain secrets.
