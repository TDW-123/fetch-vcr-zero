import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, readFileSync, rmSync, rmdirSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { withCassette } from '../dist/index.mjs';

const require = createRequire(import.meta.url);

test('records once, redacts auth headers, replays offline deterministically, and supports CJS', async () => {
  const file = join(process.cwd(), '.tmp-test-cassette.json');
  rmSync(file, { force: true });
  let hits = 0;
  const fakeAuth = ['Bear', 'er ', 'dummy_secret_123456'].join('');
  const stubFetch = async () => {
    hits += 1;
    return new Response(JSON.stringify({ ok: true, count: hits }), { status: 200, headers: { 'content-type': 'application/json' } });
  };

  try {
    await withCassette({ cassettePath: file, mode: 'auto', baseFetch: stubFetch }, async () => {
      const r1 = await globalThis.fetch('https://api.example.com/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json', authorization: fakeAuth },
        body: '{"ping":true}',
      });
      assert.deepEqual(await r1.json(), { ok: true, count: 1 });
    });

    assert.equal(existsSync(file), true);
    const saved = readFileSync(file, 'utf8');
    assert.ok(!saved.includes('dummy_secret_123456'));
    assert.ok(saved.includes('[REDACTED]'));

    const cjs = require('../dist/index.cjs');
    await cjs.withCassette({ cassettePath: file, mode: 'replay', baseFetch: stubFetch }, async () => {
      const r2 = await globalThis.fetch('https://api.example.com/test', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: '{"ping":true}',
      });
      assert.deepEqual(await r2.json(), { ok: true, count: 1 });
      await assert.rejects(
        () => globalThis.fetch('https://api.example.com/missing'),
        /no cassette match/,
      );
    });
    assert.equal(hits, 1);
  } finally {
    rmSync(file, { force: true });
  }
});

test('round-trips binary responses and keeps UTF-8 cassettes readable', async () => {
  const dir = mkdtempSync(join(tmpdir(), 'vcr-binary-'));
  const file = join(dir, 'binary.json');
  const cases = [
    ['image/png', Buffer.from([0x89, 0x50, 0x00, 0xff])],
    ['audio/wav', Buffer.from('RIFF')],
    ['application/octet-stream', Buffer.alloc(0)],
    [null, Buffer.from([0xc3, 0x28])],
    ['text/plain', Buffer.from('SGVsbG8=')],
  ];
  let hits = 0;
  const stubFetch = async () => {
    const [type, bytes] = cases[hits++];
    return new Response(bytes, { status: 201, headers: type ? { 'content-type': type } : {} });
  };

  try {
    for (const mode of ['record', 'replay']) {
      await withCassette({ cassettePath: file, mode, baseFetch: stubFetch }, async () => {
        for (const [index, [type, bytes]] of cases.entries()) {
          const res = await fetch(`https://example.test/${index}`);
          assert.equal(res.status, 201);
          assert.equal(res.headers.get('content-type'), type);
          assert.deepEqual(Buffer.from(await res.arrayBuffer()), bytes);
        }
      });
    }
    assert.equal(hits, cases.length);
    const { entries } = JSON.parse(readFileSync(file, 'utf8'));
    for (const { response } of entries.slice(0, -1)) assert.equal(response.bodyEncoding, 'base64');
    assert.equal(entries.at(-1).response.bodyEncoding, undefined);
    assert.equal(entries.at(-1).response.body, 'SGVsbG8=');
  } finally {
    rmSync(file, { force: true });
    rmdirSync(dir);
  }
});
