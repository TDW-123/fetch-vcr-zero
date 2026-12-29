import assert from 'node:assert/strict';
import { existsSync, readFileSync, rmSync } from 'node:fs';
import { join } from 'node:path';
import { createRequire } from 'node:module';
import test from 'node:test';
import { bodyJsonSortMatcher, createDefaultMatchers, headerFilterMatcher, urlMethodMatcher, withCassette } from '../dist/index.mjs';

const require = createRequire(import.meta.url);

test('JSON normalization preserves array order, special keys and non-JSON bodies', () => {
  const { normalizeBody } = bodyJsonSortMatcher;
  assert.equal(normalizeBody('[{"z":0,"__proto__":1},false,null]'), '[{"__proto__":1,"z":0},false,null]');
  for (const raw of ['', 'not JSON ', '{broken', '{"id":9007199254740993}', '{"n":1e400}']) {
    assert.equal(normalizeBody(raw), raw);
  }
});

test('the JSON matcher replays reordered nested objects without changing the request or the default matcher', async () => {
  const file = join(process.cwd(), '.tmp-json-cassette.json');
  rmSync(file, { force: true });
  const original = '{"items":[{"z":1,"a":2},3],"q":"synthetic text"}';
  const reordered = '{ "q": "synthetic text", "items": [ { "a": 2, "z": 1 }, 3 ] }';
  const request = (body) => fetch('https://example.test/items', { method: 'POST', body });
  let hits = 0;
  const baseFetch = async (_, init) => {
    hits++;
    assert.equal(init.body, original);
    return new Response('recorded');
  };
  const matchers = [urlMethodMatcher, headerFilterMatcher, bodyJsonSortMatcher];
  const options = { cassettePath: file, matchers, baseFetch };
  try {
    await withCassette({ ...options, mode: 'record' }, () => request(original));
    assert.ok(!readFileSync(file, 'utf8').includes('synthetic text'));
    await withCassette({ ...options, mode: 'replay' }, async () => {
      assert.equal(await (await request(reordered)).text(), 'recorded');
      await assert.rejects(request('{"items":[3,{"a":2,"z":1}],"q":"synthetic text"}'), /no cassette match/);
      await assert.rejects(request(original.replace('"z":1', '"z":4')), /no cassette match/);
    });
    await withCassette({ ...options, mode: 'replay', matchers: createDefaultMatchers() }, async () => {
      await assert.rejects(request(reordered), /no cassette match/);
    });
    assert.equal(hits, 1);
  } finally {
    rmSync(file, { force: true });
  }
});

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
