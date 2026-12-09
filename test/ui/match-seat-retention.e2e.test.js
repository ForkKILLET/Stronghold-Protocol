// A long network outage must not convert an active co-op seat into a spectator or a new identity.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import puppeteer from 'puppeteer-core';
import { startServer } from '../../server/index.js';
import { seedReleaseRead } from '../helpers/releaseNotes.js';

const OUT = process.env.SP_E2E_OUT || new URL('../e2e/out/match-seat-retention/', import.meta.url).pathname;
for (const [engine, executablePath] of [
  ['chrome', process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  ['firefox', process.env.FIREFOX_PATH || '/usr/bin/firefox'],
]) test(`${engine}: co-op seat can resume after fifteen minutes away`, {
  skip: process.env.SP_E2E !== '1' || !existsSync(executablePath), timeout: 180000,
}, async () => {
  const srv = await startServer({ host: '127.0.0.1', port: 0, quiet: true, workers: 0, matchWorkers: 0,
    roomWorkers: 0, userFile: ':memory:', store: null, clientBuild: process.env.SP_E2E_BUILD === '1',
    assetIndex: false, serverConfigFile: false, announcementsFile: null });
  let browser;
  const errors = [];
  mkdirSync(OUT, { recursive: true });
  try {
    browser = await puppeteer.launch({ browser: engine, executablePath, headless: true,
      args: engine === 'chrome' ? ['--no-sandbox', '--mute-audio', '--no-proxy-server'] : ['-remote-allow-system-access'],
      env: engine === 'firefox' ? { ...process.env, MOZ_REMOTE_ALLOW_SYSTEM_ACCESS: '1' } : process.env,
      extraPrefsFirefox: { 'media.volume_scale': '0.0', 'network.proxy.type': 0, 'dom.ipc.processCount': 2, 'fission.autostart': false, 'webgl.disabled': true } });
    await browser.newPage();
    const newPage = async () => {
      const page = await browser.newPage();
      await page.setViewport({ width: 1536, height: 960, deviceScaleFactor: 2 });
      page.on('pageerror', e => errors.push(e.message));
      await seedReleaseRead(page);
      await page.evaluateOnNewDocument(() => {
        if (window.top !== window || !/^https?:$/.test(location.protocol)) return;
        const prefs = JSON.parse(localStorage.getItem('sp.pref.settings') || '{}');
        localStorage.setItem('sp.pref.settings', JSON.stringify({ ...prefs, skipStartup: true }));
      });
      return page;
    };
    let page = await newPage();
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.title-login input');
    await page.type('.title-login input', '重连验证');
    await page.click('.title-login .btn--primary');
    await page.waitForSelector('.lobby-hub');
    await page.waitForFunction(() => globalThis.__SP__?.net.status === 'online');
    const request = (t, f = {}) => page.evaluate(async (type, fields) => globalThis.__SP__.net.request(type, fields), t, f);
    await request('room.create', { mode: 'coop', difficulty: 'NORMAL' });
    await page.waitForSelector('.room-screen');
    await request('room.addBot');
    await page.waitForFunction(() => {
      const s = globalThis.__SP__.store.get();
      const own = s.room?.seats.find(p => p?.playerId === s.me.playerId);
      return own && (own.content == null || own.content === 'ready');
    });
    await request('room.start');
    await page.waitForSelector('.brief', { timeout: 60000 });
    await page.waitForFunction(() => {
      const s = globalThis.__SP__.store.get();
      return s.match.public && s.match.private && s.room?.inMatch;
    });
    const state = () => page.evaluate(() => {
      const s = globalThis.__SP__.store.get();
      return { id: s.me.playerId, code: s.room.code, phase: s.match.public.phase, round: s.match.public.round,
        lp: s.match.private.lp, spectating: s.room.spectators.some(p => p.playerId === s.me.playerId) };
    });
    const before = await state();
    const session = srv.registry.byId(before.id);
    assert.ok(session);
    await page.screenshot({ path: `${OUT}/${engine}-before.png` });
    await page.close();
    for (let i = 0; session.connected && i < 100; i++) await new Promise(r => setTimeout(r, 20));
    assert.equal(session.connected, false);
    // Advance the real server's recorded disconnect age, without advancing the combat clock.
    session.disconnectedAt = Date.now() - 15 * 60_000;
    srv.network.sweep();
    assert.equal(srv.registry.byId(before.id), session);
    page = await newPage();
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.brief', { timeout: 60000 });
    await page.waitForFunction(() => {
      const s = globalThis.__SP__.store.get();
      return s.match.public && s.match.private && s.room?.inMatch && globalThis.__SP__.net.status === 'online';
    });
    assert.deepEqual(await state(), before);
    assert.equal(session.connected, true);
    await page.screenshot({ path: `${OUT}/${engine}-resumed.png` });
    await page.waitForFunction(() => {
      const s = globalThis.__SP__.store.get();
      const own = s.room?.seats.find(p => p?.playerId === s.me.playerId);
      const button = document.querySelector('.brief-go');
      return own && (own.content == null || own.content === 'ready') && button && !button.disabled;
    });
    await page.click('.brief-go');
    await page.waitForFunction(phase => globalThis.__SP__.store.get().match.public?.phase !== phase, {}, before.phase);
    assert.deepEqual(errors, []);
  } finally {
    await browser?.close();
    await srv.close();
  }
});
