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

test('scrubs nested JSON credentials without changing live responses or request matching', async () => {
  const file = join(process.cwd(), '.tmp-json-cassette.json');
  rmSync(file, { force: true });
  const request = (password) => fetch('https://example.com/auth', {
    method: 'POST', body: JSON.stringify({ password }),
  });
  const raw = '[{"access_token":"hidden-one","nested":{"apiKey":"hidden-two","token_count":4},"password":{"value":"hidden-three"}}]';
  const baseFetch = async () => new Response(raw, {
    headers: { 'content-type': 'application/example+json', 'content-length': String(raw.length) },
  });
  try {
    await withCassette({ cassettePath: file, mode: 'record', baseFetch }, async () => {
      assert.equal(await (await request('hidden-request')).text(), raw);
    });
    assert.doesNotMatch(readFileSync(file, 'utf8'), /hidden-/);
    await withCassette({ cassettePath: file, mode: 'replay' }, async () => {
      const response = await request('hidden-request');
      assert.equal(response.headers.has('content-length'), false);
      assert.deepEqual(await response.json(), [{
        access_token: '[REDACTED]', nested: { apiKey: '[REDACTED]', token_count: 4 }, password: '[REDACTED]',
      }]);
      await assert.rejects(request('other'), /no cassette match/);
    });
  } finally {
    rmSync(file, { force: true });
  }
});

test('preserves large IDs and plain text and handles malformed declared JSON', async () => {
  const file = join(process.cwd(), '.tmp-formats.json');
  rmSync(file, { force: true });
  const samples = [
    ['{"id":9007199254740993,"to\\u006ben":[{"a":"}"}]}', 'text/plain', '{"id":9007199254740993,"to\\u006ben":"[REDACTED]"}'],
    ['hello', 'text/plain', 'hello'],
    ['{"password":"hidden', 'application/json; charset=utf-8', '"[REDACTED]"'],
  ];
  try {
    const baseFetch = async (url) => {
      const [body, type] = samples[new URL(url).pathname.slice(1)];
      return new Response(body, { headers: { 'content-type': type } });
    };
    for (const mode of ['record', 'replay']) {
      await withCassette({ cassettePath: file, mode, baseFetch }, async () => {
        for (const [i, sample] of samples.entries()) {
          const result = await fetch('https://example.com/' + i);
          assert.equal(await result.text(), sample[mode === 'record' ? 0 : 2]);
        }
      });
    }
  } finally {
    rmSync(file, { force: true });
  }
});
