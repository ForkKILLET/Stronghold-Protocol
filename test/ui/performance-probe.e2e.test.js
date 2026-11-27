// Isolated browser UI + actual main-thread stall. SP_E2E=1, SETTINGS_BROWSER=firefox for BiDi.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';

const firefox = process.env.SETTINGS_BROWSER === 'firefox';
const binary = firefox ? process.env.FIREFOX_PATH || '/run/current-system/sw/bin/firefox'
  : process.env.CHROME_PATH || '/run/current-system/sw/bin/google-chrome';
const out = process.env.PROBE_SHOTS || path.join(tmpdir(), 'sp-performance-probe');
const enabled = process.env.SP_E2E === '1' && existsSync(binary);

test('opt-in performance probe: persistent switch, continuous capture, JSON export and teardown', { skip: !enabled, timeout: 120000 }, async () => {
  const { startServer } = await import('../../server/index.js');
  const puppeteer = (await import('puppeteer-core')).default;
  const srv = await startServer({ host: '127.0.0.1', port: 0, quiet: true, workers: 0, roomWorkers: 0, matchWorkers: 0,
    assetIndex: false, userFile: ':memory:', announcementsFile: null, clientBuild: false });
  let browser, page, stage = 'launch';
  const errors = [], failed = [], checks = [];
  mkdirSync(out, { recursive: true });
  try {
    browser = await puppeteer.launch(firefox ? { browser: 'firefox', executablePath: binary, headless: true,
      extraPrefsFirefox: { 'dom.ipc.processCount': 2, 'dom.ipc.processPrelaunch.enabled': false, 'fission.autostart': false,
        'browser.download.folderList': 2, 'browser.download.dir': path.resolve(out), 'browser.download.useDownloadDir': true,
        'browser.download.alwaysOpenPanel': false, 'browser.helperApps.neverAsk.saveToDisk': 'application/json' } }
      : { executablePath: binary, headless: true, args: ['--no-sandbox', '--disable-dev-shm-usage'] });
    page = await browser.newPage();
    if (!firefox) await browser.defaultBrowserContext().setDownloadBehavior({ policy: 'allow', downloadPath: path.resolve(out) });
    page.on('pageerror', e => errors.push(e.message));
    page.on('console', m => { if (m.type() === 'error') errors.push(m.text()); });
    page.on('response', r => { if (r.status() >= 400) failed.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await page.evaluateOnNewDocument(() => { globalThis.__SP_ENTRY_FILM__ = 'off'; });
    await page.setRequestInterception(true);
    page.on('request', r => { if (new URL(r.url()).hostname === 'fonts.googleapis.com') void r.respond({ status: 200, contentType: 'text/css', body: '' }); else void r.continue(); });
    await page.setViewport({ width: 1440, height: 900 });
    const report = () => page.evaluate(async () => (await import('/js/performanceProbe.js')).performanceProbe.report());
    const open = async () => {
      stage = 'wait for title settings entry';
      await page.waitForSelector('[data-testid="settings-btn"]', { visible: true });
      await page.waitForFunction(() => !document.getElementById('boot') || document.getElementById('boot').classList.contains('is-done'));
      if (firefox) await page.evaluate(() => document.querySelector('[data-testid="settings-btn"]').click());
      else await page.locator('[data-testid="settings-btn"]').click();
      stage = 'open resources category';
      await page.waitForSelector('.settings-nav', { visible: true });
      await page.locator('[data-settings-tab="resources"]').click();
      stage = 'wait for settings layout';
      await page.waitForFunction(() => !document.querySelector('.settings-modal')?.getAnimations().some(a => a.playState === 'running'));
      await page.evaluate(() => document.fonts.ready);
    };
    const toggle = '[data-setting-id="performanceProbe"] [role="switch"]';
    await page.goto(srv.url + '/', { waitUntil: 'networkidle0' });
    await open();
    checks.push('settings opened');
    stage = 'check default and enable';
    assert.equal((await report()).enabled, false);
    assert.equal(await page.$eval('[data-testid="performance-export"]', e => e.disabled), true);
    await page.screenshot({ path: path.join(out, 'disabled-desktop.png') });
    await page.locator(toggle).click();
    assert.equal((await report()).enabled, true);
    const before = (await report()).samples.length;
    await page.keyboard.press('Escape');
    await page.waitForSelector('.settings-modal', { hidden: true });
    await page.waitForFunction(async n => (await import('/js/performanceProbe.js')).performanceProbe.report().samples.length > n, {}, before);
    await page.evaluate(() => new Promise(resolve => requestAnimationFrame(() => {
      const end = performance.now() + 180;
      while (performance.now() < end) { /* intentional isolated-page stall */ }
      requestAnimationFrame(() => resolve(null));
    })));
    const captured = await report();
    assert.ok(captured.events.some(e => e.kind === 'frame-gap' && e.durationMs >= 150), JSON.stringify(captured.events));
    assert.ok(captured.samples.some(s => s.context.phase === 'LOBBY'));
    checks.push('off by default; continues with settings closed; detects real 180ms stall');
    await open();
    stage = 'export and clear';
    await page.evaluate(() => {
      const original = URL.createObjectURL;
      URL.createObjectURL = function(blob) { globalThis.__probeExport = blob; return original.call(this, blob); };
    });
    await page.locator('[data-testid="performance-export"]').click();
    const exported = await page.evaluate(async () => JSON.parse(await globalThis.__probeExport.text()));
    assert.equal(exported.schema, 1);
    assert.match(exported.environment.userAgent, firefox ? /Firefox/ : /Chrome/);
    assert.ok(exported.events.some(e => e.kind === 'frame-gap' && e.durationMs >= 150));
    writeFileSync(path.join(out, 'export.json'), JSON.stringify(exported, null, 2));
    await page.screenshot({ path: path.join(out, 'enabled-desktop.png') });
    await page.locator('[data-testid="performance-clear"]').click();
    const cleared = await report();
    assert.ok(cleared.startedAt > captured.startedAt);
    assert.deepEqual(cleared.dropped, { samples: 0, events: 0 });
    await page.reload({ waitUntil: 'networkidle0' });
    await open();
    assert.equal(await page.$eval(toggle, e => e.getAttribute('aria-checked')), 'true');
    assert.equal((await report()).enabled, true);
    assert.ok((await report()).startedAt > cleared.startedAt);
    checks.push('real export blob; clear; switch survives reload and recording starts fresh');
    await page.type('[data-testid="settings-search"]', '性能探针');
    await page.waitForFunction(() => !!document.querySelector('[data-setting-id="performanceProbe"]')?.getClientRects().length);
    assert.deepEqual(await page.$$eval('.settings-entry', es => es.filter(e => e.getClientRects().length).map(e => e.dataset.settingId)), ['performanceProbe']);
    for (const [width, height] of [[640, 360], [390, 844]]) {
      await page.setViewport({ width, height });
      const fit = await page.$eval('.settings-content', e => e.scrollWidth - e.clientWidth);
      assert.ok(fit <= 1, `no horizontal overflow at ${width}: ${fit}`);
      await page.screenshot({ path: path.join(out, `enabled-${width}.png`) });
    }
    await page.locator(toggle).click();
    const off = await report();
    assert.equal(off.enabled, false); assert.deepEqual(off.samples, []); assert.deepEqual(off.events, []);
    await page.reload({ waitUntil: 'networkidle0' });
    await open();
    assert.equal((await report()).enabled, false);
    await page.screenshot({ path: path.join(out, 'disabled-mobile.png') });
    checks.push('search; narrow/portrait layout; disable clears capture and stays disabled after reload');
    assert.deepEqual(errors, []); assert.deepEqual(failed, []);
  } catch (error) {
    error.message = `${stage}: ${error.message}`;
    await page?.screenshot({ path: path.join(out, 'failure.png') }).catch(() => {});
    throw error;
  } finally {
    writeFileSync(path.join(out, 'receipt.json'), JSON.stringify({ browser: firefox ? 'firefox' : 'chrome', stage, url: page?.url(), checks, errors, failed }, null, 2));
    await browser?.close(); await srv.close();
  }
});
