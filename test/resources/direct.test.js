import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createResourceDirect } from '../../public/js/resources/direct.js';
import { fetchTransportPack } from '../../public/js/resources/transport.js';

const origin = 'https://game.example';
const discoveryUrl = 'https://control.example/current.json';
const old = 'https://one.example:7999', next = 'https://two.example:7999';
const file = origin + '/assets/ui/test.png';
const doc = (baseUrl) => Response.json({ version: 1, baseUrl });

test('parallel requests discover once, refresh on WAN change and never forward game credentials', async () => {
  let current = old, discoveries = 0;
  const calls = [];
  const direct = createResourceDirect({ origin, discoveryUrl, fetcher: async (url) => {
    assert.equal(url, discoveryUrl);
    discoveries++;
    return doc(current);
  } });
  await Promise.all([direct.discover(), direct.discover()]);
  assert.equal(discoveries, 1);
  current = next;
  const request = new Request(file, { headers: { Authorization: 'game-secret', Range: 'bytes=0-2' } });
  const fetcher = async (url, opts) => {
    calls.push(url);
    assert.equal(opts.credentials, 'omit');
    assert.equal(opts.redirect, 'error');
    assert.equal(opts.headers.get('Authorization'), null);
    assert.equal(opts.headers.get('Range'), 'bytes=0-2');
    if (url.startsWith(old)) throw new TypeError('address offline');
    return new Response('abc', { status: 206, headers: { 'Content-Range': 'bytes 0-2/9' } });
  };
  const responses = await Promise.all([direct.fetchResource(request, fetcher), direct.fetchResource(request, fetcher)]);
  assert.equal(discoveries, 2);
  assert.deepEqual(calls.sort(), [old, old, next, next].map(url => url + '/assets/ui/test.png').sort());
  for (const res of responses) {
    assert.equal(res.status, 206);
    assert.equal(res.headers.get('Content-Range'), 'bytes 0-2/9');
    assert.equal(await res.text(), 'abc');
  }
});

test('unchanged failed address falls back once and refreshes again after a short cooldown', async () => {
  let time = 0, discoveries = 0;
  const direct = createResourceDirect({ origin, discoveryUrl, now: () => time, fetcher: async () => {
    discoveries++;
    return doc(old);
  } });
  const request = new Request(file);
  const calls = [];
  const fetcher = async (url) => {
    calls.push(typeof url === 'string' ? url : url.url);
    return new Response('fallback', { status: typeof url === 'string' ? 404 : 200 });
  };
  await direct.fetchResource(request, fetcher);
  time += 1000;
  await direct.fetchResource(request, fetcher);
  assert.equal(discoveries, 2);
  time += 5000;
  await direct.fetchResource(request, fetcher);
  assert.equal(discoveries, 4);
  assert.deepEqual(calls, [old + '/assets/ui/test.png', file, file, old + '/assets/ui/test.png', file]);
});

test('discovery never routes APIs, game code, plugin files or third-party URLs', async () => {
  const direct = createResourceDirect({ origin, discoveryUrl, fetcher: async () => doc(old) });
  for (const path of ['/api/user/combat', '/build/assets/app.js', '/p/plugin/assets/a.png', 'https://other.example/assets/a.png']) {
    assert.equal(direct.route(path, old), '');
    const request = new Request(new URL(path, origin));
    await direct.fetchResource(request, async (value) => {
      assert.equal(value, request);
      return new Response('original');
    });
  }
  const unsafe = createResourceDirect({ origin, discoveryUrl, fetcher: async () => doc('http://bad.example') });
  assert.equal(await unsafe.discover(), '');
});

test('ZIP body failure refreshes address before ordinary mirrors and keeps cancellation semantics', async () => {
  let current = old;
  const direct = createResourceDirect({ origin, discoveryUrl, fetcher: async () => doc(current) });
  const pack = { url: '/resource-packs/ui-01.zip', urls: ['https://mirror.example/ui-01.zip'], size: 3, sha1: 'a'.repeat(40), files: [] };
  const calls = [];
  await assert.rejects(fetchTransportPack(pack, { direct, fetcher: async (url) => {
    calls.push(url);
    if (url.startsWith(old)) {
      current = next;
      return new Response(new ReadableStream({ start(c) { c.error(new Error('WAN switched')); } }));
    }
    return new Response(null, { status: 503 });
  } }), /HTTP 503/);
  assert.deepEqual(calls, [old + pack.url, next + pack.url, ...pack.urls, pack.url]);
  const cancelled = new AbortController();
  await assert.rejects(fetchTransportPack(pack, { direct, signal: cancelled.signal, fetcher: async () => {
    cancelled.abort(new Error('paused'));
    throw cancelled.signal.reason;
  } }), /paused/);
});
