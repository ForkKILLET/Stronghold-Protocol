// Verify the S.W.E.E.P. and enemy index in a real, isolated client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from '../../server/index.js';
import { seedReleaseRead } from '../helpers/releaseNotes.js';

const OUT = process.env.SP_E2E_OUT || fileURLToPath(new URL('../e2e/out/sweep-layout/', import.meta.url));
for (const [engine, executablePath] of [
  ['chrome', process.env.CHROME_PATH || '/run/current-system/sw/bin/google-chrome-stable'],
  ['firefox', process.env.FIREFOX_PATH || '/run/current-system/sw/bin/firefox'],
]) test(`${engine}: report and enemy index layout, selection and navigation`, {
  skip: process.env.SP_E2E !== '1' || !existsSync(executablePath), timeout: 180000,
}, async () => {
  const srv = await startServer({ host: '127.0.0.1', port: 0, quiet: true, workers: 0, clientBuild: false, userFile: ':memory:' });
  let browser, page;
  const problems = [];
  try {
    mkdirSync(OUT, { recursive: true });
    browser = await puppeteer.launch({ browser: engine, executablePath, headless: true,
      args: engine === 'chrome' ? ['--no-sandbox', '--no-proxy-server', '--mute-audio'] : ['-remote-allow-system-access'],
      extraPrefsFirefox: { 'media.volume_scale': '0.0', 'dom.ipc.processCount': 2, 'fission.autostart': false, 'network.proxy.type': 0 } });
    page = await browser.newPage();
    page.on('pageerror', e => problems.push(e.message));
    page.on('response', r => { if (r.status() >= 400 && new URL(r.url()).origin === srv.url) problems.push(`${r.status()} ${new URL(r.url()).pathname}`); });
    await seedReleaseRead(page);
    await page.evaluateOnNewDocument(() => {
      if (window.top !== window || !/^https?:$/.test(location.protocol)) return;
      localStorage.setItem('sp.name', '布局验证');
      sessionStorage.setItem('sp.entered', '1');
      localStorage.setItem('sp.pref.lobby.version', JSON.stringify('act3autochess@V3_1_1'));
      localStorage.setItem('sp.pref.settings', JSON.stringify({ muted: true }));
    });
    await page.setViewport({ width: 1600, height: 900 });
    await page.goto(srv.url, { waitUntil: 'domcontentloaded' });
    await page.waitForSelector('.lobby-hub');
    await page.waitForFunction(() => globalThis.__SP__?.store.get().connection.status === 'online');
    const shot = async name => {
      await page.mouse.move(2, 2);
      await page.evaluate(async () => {
        await document.fonts.ready;
        for (const a of document.getAnimations()) if (Number.isFinite(a.effect?.getComputedTiming().endTime)) a.finish();
        await new Promise(requestAnimationFrame);
      });
      await page.screenshot({ path: `${OUT}/${engine}-${name}.png` });
    };

    const bounds = sel => page.$eval(sel, e => {
      const r = e.getBoundingClientRect();
      return { x: r.x, y: r.y, right: r.right, bottom: r.bottom, w: r.width, h: r.height };
    });
    const square = selector => page.$$eval(selector, es => es.length > 0 && es.every(e => getComputedStyle(e).borderRadius === '0px'));
    const tabStyle = selector => page.$eval(selector, e => {
      const s = getComputedStyle(e);
      return Object.fromEntries(['fontSize', 'fontWeight', 'letterSpacing', 'lineHeight', 'color', 'backgroundColor',
        'borderBottomWidth', 'borderBottomColor', 'paddingTop', 'paddingRight', 'paddingBottom', 'paddingLeft'].map(k => [k, s[k]]));
    });
    const back = () => page.locator('.sweep-host .app-back').click();
    const waitTab = id => page.waitForFunction(id => document.querySelector('.sw-body')?.dataset.tab === id && document.querySelector('.sw-hero__name') && document.querySelector('.sw-tile'), {}, id);
    for (const [width, height] of [[1600, 900], [844, 390], [390, 844]]) {
      await page.setViewport({ width, height });
      await page.locator('.lobby-hub .stats-entry').click();
      await page.waitForSelector('.st .doctor-tabs .st-tab.is-on');
      await shot(`archive-${width}`);
      const selectedTab = await tabStyle('.st .doctor-tabs .st-tab.is-on');
      const idleTab = await tabStyle('.st .doctor-tabs .st-tab:not(.is-on)');
      await page.locator('.st .app-back').click();
      await page.waitForSelector('.st', { hidden: true });
      await page.locator('.hub-plate--sweep').click();
      await page.waitForSelector('.sweep-host .sw-tile');
      assert.equal(await page.$$('.sw-tab').then(es => es.length), 4);
      await shot(`initial-${width}`);
      assert.deepEqual(await tabStyle('.sw-tab.is-on'), selectedTab);
      assert.deepEqual(await tabStyle('.sw-tab:not(.is-on)'), idleTab);
      assert.equal(await page.$$('.sw-tab .icon').then(es => es.length), 0);
      for (const [idx, id] of ['bonds', 'bands', 'enemies', 'equip'].entries()) {
        await page.locator(`.sw-tab:nth-child(${idx + 1})`).click();
        await waitTab(id);
        assert.equal(await page.$eval('.sw-tab.is-on', e => e.getAttribute('aria-selected')), 'true');
        assert.ok(await square('.sw-tab,.sw-tile'));
        const a = await bounds('.sw-left'), b = await bounds('.sw-right'), h = await bounds('.sweep-host .app-header');
        assert.ok(a.y >= h.bottom && b.y >= h.bottom && a.h > 30 && b.h > 30 && a.right <= width + 1 && b.right <= width + 1 && a.bottom <= height + 1 && b.bottom <= height + 1, JSON.stringify({ width, id, a, b, h }));
        if (width > height) assert.ok(b.x >= a.right);
        else assert.ok(b.y >= a.bottom);
        const first = await page.$eval('.sw-hero__name', e => e.textContent);
        await page.locator('.sw-tile:not(.is-on)').setTimeout(15000).click();
        await page.waitForFunction(first => document.querySelector('.sw-hero__name')?.textContent !== first, {}, first);
        assert.ok(await page.$eval('.sw-tile.is-on', e => getComputedStyle(e).borderTopColor === getComputedStyle(e, '::after').backgroundColor));
        assert.ok(await page.$$eval('.sw-tile__cap', es => es.length > 0 && es.every(e => {
          const label = e.getBoundingClientRect(), art = e.previousElementSibling.getBoundingClientRect();
          return label.height > 0 && art.height > 0 && art.bottom <= label.top + 1;
        })), 'tile artwork and label do not overlap');
        await shot(`${id}-${width}`);
        if (id === 'bonds' && width === 1600) {
          const ops = await page.$$('.sw-op');
          assert.ok(ops.length > 0);
          await ops[0].click();
          await page.waitForSelector('.lo .lo-tab', { timeout: 60000 });
          await page.locator('.lo .app-back').click();
          await page.waitForSelector('.lo', { hidden: true });
          await waitTab('bonds');
        }
      }
      await page.locator('.sw-tab:nth-child(3)').click();
      await waitTab('enemies');
      const name = await page.$eval('.sw-hero__name', e => e.textContent);
      await page.locator('.sw-look').click();
      await page.waitForSelector('.sw-codex .sw-cd__name');
      await shot(`scoped-${width}`);
      await page.locator('.sw-scope').click();
      await page.waitForFunction(() => !document.querySelector('.sw-scope') && document.querySelectorAll('.sw-codex__list .sw-eth').length > 20);
      assert.ok(await square('.sw-eth--md,.sw-ranks button,.sw-search'));
      await page.locator('.sw-codex__list .sw-eth:not(.is-on)').click();
      const enemy = await page.$eval('.sw-codex__list .sw-eth.is-on', e => e.title);
      await page.locator('.sw-search input').fill(enemy);
      await page.waitForFunction(() => document.querySelectorAll('.sw-codex__list .sw-eth').length < 20 && document.querySelector('.sw-codex__list .sw-eth'));
      await shot(`search-${width}`);
      await page.locator('.sw-search input').click();
      await page.keyboard.down('Control'); await page.keyboard.press('a'); await page.keyboard.up('Control');
      await page.keyboard.press('Backspace');
      await page.waitForFunction(() => document.querySelectorAll('.sw-codex__list .sw-eth').length > 20);
      await page.locator('.sw-ranks button:not(.is-on):not(:disabled)').click();
      await page.waitForFunction(() => document.querySelector('.sw-ranks button.is-on') !== document.querySelector('.sw-ranks button'));
      await shot(`codex-${width}`);
      await back();
      await waitTab('enemies');
      assert.equal(await page.$eval('.sw-hero__name', e => e.textContent), name);
      await page.keyboard.press('Escape');
      await page.waitForSelector('.lobby-hub');
    }
    assert.deepEqual(problems, []);
  } catch (error) {
    await page?.screenshot({ path: `${OUT}/${engine}-failed.png` }).catch(() => {});
    throw error;
  } finally {
    if (browser) await browser.close();
    await srv.close();
  }
});
