// Verify the lobby and theme management views in a real, isolated client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from '../../server/index.js';
import { seedReleaseRead } from '../helpers/releaseNotes.js';

const OUT = process.env.SP_E2E_OUT || fileURLToPath(new URL('../e2e/out/lobby-theme-layout/', import.meta.url));
for (const [engine, executablePath] of [
  ['chrome', process.env.CHROME_PATH || '/run/current-system/sw/bin/google-chrome-stable'],
  ['firefox', process.env.FIREFOX_PATH || '/run/current-system/sw/bin/firefox'],
]) test(`${engine}: centered lobby emblem, right tips, shared theme navigation and square controls`, {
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
    const headerShape = root => page.$eval(root + ' .app-header', e => {
      const b = e.getBoundingClientRect(), h = e.querySelector('.app-header__heading').getBoundingClientRect();
      return { x: b.x, y: b.y, width: b.width, height: b.height, heading: h.x + h.width / 2,
        tools: [...e.querySelectorAll('.app-header__tools button:not([data-testid="pwa-install"])')].map(b => b.title) };
    });
    const box = sel => page.$eval(sel, e => { const b = e.getBoundingClientRect(); return { x: b.x, y: b.y, w: b.width, h: b.height, right: b.right, bottom: b.bottom }; });
    const assertSquare = async selector => {
      assert.ok(await page.$$eval(selector, es => es.length > 0 && es.every(e => {
        const s = getComputedStyle(e);
        return [s.borderTopLeftRadius, s.borderTopRightRadius, s.borderBottomLeftRadius, s.borderBottomRightRadius].every(v => v === '0px');
      })), selector);
    };
    const back = () => page.locator('[data-testid="theme-screen-back"]').click();
    for (const [width, height] of [[1600, 900], [844, 390], [390, 844]]) {
      await page.setViewport({ width, height });
      await page.evaluate(() => document.querySelector('.hub-stage').scrollTo(0, 0));
      await shot(`lobby-${width}`);
      const emblem = await box('.hub-center'), tips = await box('.hub-right .tips');
      assert.ok(Math.abs(emblem.x + emblem.w / 2 - width / 2) < 1.5, JSON.stringify({ width, emblem }));
      if (width > height) assert.ok(tips.x >= emblem.right - 1, 'tips are in the right rail');
      else assert.ok(tips.y >= (await box('.hub-side')).bottom - 1, 'tips follow the tools without overlap on a narrow screen');
      const icon = await box('.hub-center__mark .emblem__svg');
      if (icon.w > 0) assert.ok(Math.abs(icon.x + icon.w / 2 - width / 2) < 1.5, JSON.stringify({ width, icon }));
      assert.ok(await page.$('.hub-right .tips'));
      if (width === 1600) {
        const idx = await page.$eval('.tips__idx', e => e.textContent);
        await page.locator('.tips__nav:last-child').click();
        await page.waitForFunction(idx => document.querySelector('.tips__idx').textContent !== idx, {}, idx);
      }
      const shared = await headerShape('.lobby-hub');
      await page.locator('[data-testid="theme-screen-open"]').click();
      await page.waitForSelector('.tscr[data-view="browse"] .tscr__item');
      await shot(`browse-${width}`);
      assert.deepEqual(await headerShape('.tscr'), shared);
      assert.ok((await box('.tscr__body')).y >= shared.y + shared.height - 1);
      await assertSquare('.tscr__sort,.tscr__item,.tscr__import,.tscr__small,.tscr__apply');
      const iron = await page.$('.tscr__item[data-theme-id="ac_n_iron"]');
      if (iron) {
        await page.locator('.tscr__item[data-theme-id="ac_n_iron"]').click();
        await page.waitForFunction(() => document.querySelector('.tscr__name')?.textContent === '乌萨斯齐心团');
        await shot(`selected-${width}`);
        await page.locator('[data-testid="theme-effects"]').click();
        await page.waitForSelector('.tscr-fx__stage');
        assert.deepEqual(await headerShape('.tscr'), shared);
        await page.waitForSelector('.tscr-fx__btn');
        await page.locator('.tscr-fx__btn[data-effect="4"]').click();
        await page.waitForSelector('[data-testid="theme-effect-now"]');
        await assertSquare('.tscr-fx__btn,.tscr-fx__now');
        const stage = await box('.tscr-fx__stage'), map = await box('.tscr-fx__map');
        assert.ok(map.w > 0 && map.x >= stage.x - 1 && map.right <= stage.right + 1 && map.y >= stage.y - 1 && map.bottom <= stage.bottom + 1, JSON.stringify({ stage, map }));
        await shot(`effects-${width}`);
        await back();
        await page.locator('[data-testid="theme-voice"]').click();
        await page.waitForSelector('.tscr-vo__row');
        assert.deepEqual(await headerShape('.tscr'), shared);
        await assertSquare('.tscr-vo__row');
        assert.equal(await page.$eval('.tscr-vo__ico', e => getComputedStyle(e).visibility), 'visible');
        await shot(`voice-${width}`);
        await back();
        if (width === 1600) {
          await page.locator('[data-testid="theme-apply"]').click();
          await page.waitForFunction(() => document.querySelector('[data-testid="theme-apply"]')?.disabled && document.querySelector('[data-testid="theme-apply"]')?.textContent.trim() === '已设置');
          await page.locator('.tscr__item[data-theme-id="terminal"]').click();
          await page.locator('[data-testid="theme-apply"]').click();
          await page.waitForFunction(() => document.querySelector('[data-testid="theme-apply"]')?.textContent.trim() === '已设置');
          await page.locator('.tscr [data-testid="settings-btn"]').click();
          await page.waitForSelector('[data-settings-tab]');
          await page.keyboard.press('Escape');
          await page.waitForSelector('[data-settings-tab]', { hidden: true });
          assert.ok(await page.$('.tscr[data-view="browse"]'));
        }
      }
      await back();
      await page.waitForSelector('.tscr', { hidden: true });
    }
    assert.deepEqual(problems, []);
  } catch (error) {
    await page?.screenshot({ path: `${OUT}/${engine}-failed.png` }).catch(() => {});
    throw error;
  } finally {
    await browser?.close();
    await srv.close();
  }
});
