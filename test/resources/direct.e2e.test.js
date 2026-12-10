// Exercise the real module worker in an isolated browser and two independent
// resource origins. Changing discovery must not change the CacheStorage key.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import http from 'node:http';
import { existsSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { startServer } from '../../server/index.js';

async function listen(t, handler) {
  const server = http.createServer(handler);
  await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
  t.after(() => { server.closeAllConnections(); return new Promise(resolve => server.close(resolve)); });
  return `http://127.0.0.1:${server.address().port}`;
}
for (const [browser, executablePath] of [
  ['chrome', process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  ['firefox', process.env.FIREFOX_PATH || '/Applications/Firefox.app/Contents/MacOS/firefox'],
]) {
  test(`${browser}: direct resource origin changes without cache invalidation`, {
    skip: process.env.SP_E2E !== '1' || !existsSync(executablePath), timeout: 60000,
  }, async (t) => {
    const requests = [];
    let failed = false;
    const serve = (id) => (req, res) => {
      requests.push({ id, path: req.url, cookie: req.headers.cookie, authorization: req.headers.authorization });
      res.setHeader('Access-Control-Allow-Origin', '*');
      res.setHeader('Access-Control-Expose-Headers', 'Content-Range');
      if (id === 'old' && failed) { res.writeHead(503); res.end(); return; }
      if (req.url.endsWith('.svg')) {
        res.setHeader('Content-Type', 'image/svg+xml');
        res.end('<svg xmlns="http://www.w3.org/2000/svg" width="12" height="8"><rect width="12" height="8" fill="green"/></svg>');
      } else {
        res.setHeader('Content-Type', 'application/octet-stream');
        if (req.headers.range) { res.writeHead(206, { 'Content-Range': 'bytes 0-2/5' }); res.end('abc'); }
        else res.end(id);
      }
    };
    const old = await listen(t, serve('old')), next = await listen(t, serve('next'));
    let current = old, discoveries = 0;
    const discovery = await listen(t, (req, res) => {
      discoveries++;
      res.writeHead(200, { 'Content-Type': 'application/json', 'Access-Control-Allow-Origin': '*', 'Cache-Control': 'no-store' });
      res.end(JSON.stringify({ version: 1, baseUrl: current }));
    });
    const game = await startServer({ host: '127.0.0.1', port: 0, workers: 0, quiet: true, clientBuild: false,
      userFile: ':memory:', announcementsFile: null, resourceDiscoveryUrl: discovery + '/current.json' });
    let instance;
    try {
      instance = await puppeteer.launch({ browser, executablePath, headless: true,
        args: browser === 'chrome' ? ['--no-sandbox', '--no-proxy-server', '--mute-audio'] : [],
        ...(browser === 'firefox' ? { extraPrefsFirefox: { 'media.volume_scale': '0.0' } } : {}) });
      const page = await instance.newPage();
      await page.goto(game.url + '/healthz');
      await page.evaluate(async () => {
        await navigator.serviceWorker.register('/resource-sw.js', { type: 'module', scope: '/', updateViaCache: 'none' });
        await navigator.serviceWorker.ready;
      });
      await page.waitForFunction(() => navigator.serviceWorker.controller?.state === 'activated');
      const first = await page.evaluate(async () => {
        const r = await fetch('/assets/direct-test/first.bin', { headers: { Authorization: 'private' } });
        return r.text();
      });
      assert.equal(first, 'old');
      await page.waitForFunction(async () => !!await caches.match('/assets/direct-test/first.bin'));
      failed = true;
      current = next;
      const result = await page.evaluate(async () => {
        const range = await fetch('/assets/direct-test/range.bin', { headers: { Range: 'bytes=0-2' } });
        const img = new Image();
        img.src = '/assets/direct-test/image.svg';
        await img.decode();
        return { old: await (await fetch('/assets/direct-test/first.bin')).text(),
          range: await range.text(), status: range.status, header: range.headers.get('Content-Range'), width: img.naturalWidth };
      });
      assert.deepEqual(result, { old: 'old', range: 'abc', status: 206, header: 'bytes 0-2/5', width: 12 });
      assert.equal(discoveries, 2);
      assert.deepEqual(requests.map(r => [r.id, r.path]), [
        ['old', '/assets/direct-test/first.bin'], ['old', '/assets/direct-test/range.bin'],
        ['next', '/assets/direct-test/range.bin'], ['next', '/assets/direct-test/image.svg'],
      ]);
      assert.ok(requests.every(r => !r.cookie && !r.authorization));
      assert.equal((await page.evaluate(async () => (await fetch('/healthz')).json())).ok, true);
    } finally {
      await instance?.close();
      await game.close();
    }
  });
}
