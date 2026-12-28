import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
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

test('opt-in localhost passthrough bypasses cassettes without allowing external hosts', async () => {
  const file = join(process.cwd(), '.tmp-localhost-cassette.json');
  rmSync(file, { force: true });
  const calls = [];
  const stubFetch = async (input, init) => {
    calls.push([input, init]);
    return new Response('local');
  };

  try {
    for (const mode of ['record', 'replay', 'auto']) {
      await withCassette({ cassettePath: file, mode, baseFetch: stubFetch, passthroughLocalhost: true }, async () => {
        const inputs = ['http://localhost:3000/path', new URL('http://127.0.0.1:4000/path'), new Request('http://[::1]:5000/path')];
        for (const input of inputs) {
          const init = { headers: { 'x-test': 'local' } };
          const response = await globalThis.fetch(input, init);
          assert.equal(await response.text(), 'local');
          assert.deepEqual(calls.at(-1), [input, init]);
        }
      });
      assert.equal(existsSync(file), false);
    }

    await withCassette({ cassettePath: file, mode: 'replay', baseFetch: stubFetch, passthroughLocalhost: true }, async () => {
      for (const url of ['https://localhost.example.com', 'https://localhost@example.com', 'https://example.com/localhost']) {
        await assert.rejects(() => globalThis.fetch(url), /no cassette match/);
      }
    });

    await withCassette({ cassettePath: file, mode: 'replay', baseFetch: stubFetch }, async () => {
      await assert.rejects(() => globalThis.fetch('http://localhost:3000'), /no cassette match/);
    });
    assert.equal(calls.length, 9);
  } finally {
    rmSync(file, { force: true });
  }
});
