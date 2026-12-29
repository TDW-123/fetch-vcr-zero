# fetch-vcr-zero

[![CI](https://github.com/TDW-123/fetch-vcr-zero/actions/workflows/ci.yml/badge.svg)](https://github.com/TDW-123/fetch-vcr-zero/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/License-MIT-blue.svg)](LICENSE)
[![Dependencies](https://img.shields.io/badge/dependencies-0-brightgreen.svg)](package.json)

**Zero-dependency `globalThis.fetch` cassette recorder and deterministic offline replay engine for blazing-fast, free LLM and API unit tests.**

## Why This Exists

Calling live LLM APIs in CI is slow, flaky, and expensive. `fetch-vcr-zero` records HTTP calls once (automatically redacting auth headers) and replays them offline deterministically in microseconds.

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

### Match JSON independently of key order

Use the same matchers for recording and replay. Replace the default body matcher
with `bodyJsonSortMatcher` to ignore whitespace and object key order in JSON
string bodies, even inside arrays. Array order still matters.

```ts
import { bodyJsonSortMatcher, headerFilterMatcher, urlMethodMatcher, withCassette } from 'fetch-vcr-zero';

const matchers = [urlMethodMatcher, headerFilterMatcher, bodyJsonSortMatcher];
await withCassette({ cassettePath: './fixtures/chat.json', matchers }, async () => {
  await fetch('https://api.example.com/v1/chat', { method: 'POST', body: '{"prompt":"hi","stream":false}' });
});
```

The matcher uses JavaScript JSON parsing. Invalid JSON, non-finite numbers and
unsafe integers fall back to the original text. Only the hash input changes,
not the outgoing request. Without this opt-in, matching remains byte-for-byte.

## Contributing

See [CONTRIBUTING.md](CONTRIBUTING.md) to add a custom request matcher in `src/matchers/`.

## 15 Good First Issues

1. Add `query-ignore` matcher ignoring volatile query params like `timestamp`
2. [Match JSON independently of key order](#match-json-independently-of-key-order) (implemented)
3. Add `sse-stream` chunk timing replay option
4. Add `binary-base64` response encoding for images/audio
5. Add `gzip-cassette` compressed cassette storage mode
6. Add `expire-days` stale cassette warning
7. Add `passthrough` URL allowlist (e.g. `localhost`)
8. Add `body-secret-redactor` scrubbing tokens inside JSON payloads
9. Add `record-missing` mode (replay hits, record only misses)
10. Add `Vitest` / `Jest` setup helper docs
11. Add `CLI prune` removing unused cassette entries
12. Add `CLI diff` comparing two cassette snapshots
13. Add `multiple-responses` FIFO sequence matching for retries
14. Add custom `onMiss` hook for debugging unmatched requests
15. Add `HAR` export converter for browser DevTools inspection

## License

[MIT](LICENSE) © TDW-123
