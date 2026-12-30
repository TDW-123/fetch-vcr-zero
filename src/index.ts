import { Buffer, isUtf8 } from 'node:buffer';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname } from 'node:path';
import { createDefaultMatchers, hashBody, redactHeaders } from './matchers/registry.js';
import type { CassetteEntry, CassetteFile, RecordedRequest, RecordedResponse, RequestMatcher } from './matchers/types.js';

export type VcrMode = 'record' | 'replay' | 'auto';

export interface VcrOptions {
  readonly cassettePath: string;
  readonly mode?: VcrMode | undefined;
  readonly matchers?: readonly RequestMatcher[] | undefined;
  readonly baseFetch?: typeof globalThis.fetch | undefined;
}

export interface VcrSession {
  readonly fetch: typeof globalThis.fetch;
  readonly cassette: CassetteFile;
  save(): void;
  restore(): void;
}

function normalizeHeaders(headers?: HeadersInit): Record<string, string> {
  const out: Record<string, string> = {};
  if (!headers) return out;
  const h = new Headers(headers);
  h.forEach((value, key) => { out[key.toLowerCase()] = value; });
  return out;
}

function buildKey(req: RecordedRequest, matchers: readonly RequestMatcher[]): string {
  return matchers.map((m) => m.keyPart(req)).join(' | ');
}

function encodeBody(bytes: Buffer, contentType: string | null): Pick<RecordedResponse, 'body' | 'bodyEncoding'> {
  const binary = /^(?:image\/|audio\/|video\/|application\/octet-stream(?:\s*;|$))/i.test(contentType ?? '');
  if (binary || !isUtf8(bytes)) return { body: bytes.toString('base64'), bodyEncoding: 'base64' };
  return { body: bytes.toString('utf8') };
}

function readCassette(path: string): CassetteFile {
  if (!existsSync(path)) return { version: 1, entries: [] };
  return JSON.parse(readFileSync(path, 'utf8')) as CassetteFile;
}

export function createVcr(options: VcrOptions): VcrSession {
  const mode: VcrMode = options.mode ?? 'auto';
  const matchers = options.matchers ?? createDefaultMatchers();
  const originalFetch = options.baseFetch ?? globalThis.fetch;
  const cassette = readCassette(options.cassettePath);

  const index = new Map<string, CassetteEntry>();
  for (const entry of cassette.entries) index.set(entry.key, entry);

  const save = (): void => {
    mkdirSync(dirname(options.cassettePath), { recursive: true });
    writeFileSync(options.cassettePath, `${JSON.stringify(cassette, null, 2)}\n`, 'utf8');
  };

  const vcrFetch: typeof globalThis.fetch = async (input, init) => {
    const url = typeof input === 'string' ? input : input instanceof URL ? input.toString() : input.url;
    const method = (init?.method ?? (input instanceof Request ? input.method : 'GET')).toUpperCase();
    const rawHeaders = normalizeHeaders(init?.headers ?? (input instanceof Request ? input.headers : undefined));
    const bodyText = typeof init?.body === 'string' ? init.body : '';
    const req: RecordedRequest = { method, url, headers: redactHeaders(rawHeaders), bodyHash: hashBody(bodyText) };
    const key = buildKey(req, matchers);

    if (mode === 'replay' || mode === 'auto') {
      const hit = index.get(key);
      if (hit) {
        const body = hit.response.bodyEncoding === 'base64'
          ? Buffer.from(hit.response.body, 'base64')
          : hit.response.body;
        return new Response(body, {
          status: hit.response.status,
          statusText: hit.response.statusText,
          headers: hit.response.headers,
        });
      }
      if (mode === 'replay') {
        throw new Error(`fetch-vcr-zero: no cassette match for "${key}" in ${options.cassettePath}`);
      }
    }

    const res = await originalFetch(input, init);
    const cloned = res.clone();
    const body = encodeBody(Buffer.from(await cloned.arrayBuffer()), cloned.headers.get('content-type'));
    const resHeaders = redactHeaders(normalizeHeaders(cloned.headers));
    const entry: CassetteEntry = {
      key,
      request: req,
      response: { status: cloned.status, statusText: cloned.statusText, headers: resHeaders, ...body },
      recordedAt: new Date().toISOString(),
    };
    cassette.entries.push(entry);
    index.set(key, entry);
    save();
    return res;
  };

  globalThis.fetch = vcrFetch;

  return {
    fetch: vcrFetch,
    cassette,
    save,
    restore: () => { globalThis.fetch = originalFetch; },
  };
}

export async function withCassette<T>(options: VcrOptions, fn: () => Promise<T>): Promise<T> {
  const session = createVcr(options);
  try {
    return await fn();
  } finally {
    session.restore();
  }
}

export { bodyHashMatcher, createDefaultMatchers, hashBody, headerFilterMatcher, redactHeaders, urlMethodMatcher } from './matchers/registry.js';
export type { CassetteEntry, CassetteFile, RecordedRequest, RecordedResponse, RequestMatcher } from './matchers/types.js';
