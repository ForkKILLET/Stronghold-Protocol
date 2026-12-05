// Regulation briefing: a loaded thumbnail must not squeeze the metadata in the intel column.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdir } from 'node:fs/promises';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { startServer } from '../../server/index.js';

const stage = 'act3autochess_m02';
const out = process.env.SP_E2E_OUT || '/tmp/stronghold-briefing-map-layout';
const picture = '<svg xmlns="http://www.w3.org/2000/svg" width="640" height="360"><rect width="640" height="360" fill="#786549"/><path d="M0 180h640M320 0v360" stroke="#ddddbb" stroke-width="4"/></svg>';
for (const [engine, executablePath] of [
  ['chrome', process.env.CHROME_PATH || '/run/current-system/sw/bin/google-chrome-stable'],
  ['firefox', process.env.FIREFOX_PATH || '/run/current-system/sw/bin/firefox'],
]) {
  test(`${engine}: regulation map preview stays below its metadata and opens the larger map`, {
    skip: process.env.SP_E2E !== '1', timeout: 90000,
  }, async () => {
    await mkdir(out, { recursive: true });
    const server = await startServer({
      host: '127.0.0.1', port: 0, quiet: true, workers: 0, roomWorkers: 0, matchWorkers: 0,
      userFile: ':memory:', assetIndex: false, announcementsFile: null, serverConfigFile: false,
    });
    let browser;
    try {
      const firefox = engine === 'firefox';
      browser = await puppeteer.launch({
        browser: engine, executablePath, headless: true,
        args: firefox ? ['-remote-allow-system-access'] : ['--no-sandbox', '--no-proxy-server', '--mute-audio'],
        extraPrefsFirefox: {
          'media.volume_scale': '0.0', 'dom.ipc.processCount': 2,
          'fission.autostart': false, 'network.proxy.type': 0,
        },
      });
      const page = await browser.newPage();
      const errors = [];
      page.on('pageerror', error => errors.push(error.message));
      await page.goto(`${server.url}/dev/game-mock.html?phase=INFO_CHECK&version=regulation&stage=${stage}&shot=1&render=fallback`, { waitUntil: 'domcontentloaded' });
      await page.waitForSelector('.brief');
      await page.evaluate(async (id, svg) => {
        const { store } = await import('/js/store.js');
        const { data } = await import('/js/data.js');
        data.get('assets').ui[`stagePreview/${id}`] = 'data:image/svg+xml,' + encodeURIComponent(svg);
        store.patch('match', { public: { ...store.get().match.public, bondDraw: 'regulation' } });
      }, stage, picture);
      const chatClose = await page.$('.echat__close');
      if (chatClose) await chatClose.click();
      await page.waitForSelector('.brief--map-preview .brief-stage .reg-map--pic img');
      await page.$eval('.brief-stage', node => node.scrollIntoView({ block: 'center' }));
      await page.waitForFunction(() => document.querySelector('.reg-map--pic img')?.naturalWidth === 640);
      for (const [width, height, text] of [[1440, 900, 'sm'], [844, 390, 'sm'], [640, 360, 'xl']]) {
        await page.setViewport({ width, height });
        await page.evaluate(async textSize => {
          const { settingsStore } = await import('/js/ui/settingsStore.js');
          settingsStore.set({ textSize });
        }, text);
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await page.$eval('.brief-stage', node => node.scrollIntoView({ block: 'center' }));
        const geometry = await page.$eval('.brief-stage', stage => {
          const rect = node => {
            const { left, right, top, bottom, width, height } = node.getBoundingClientRect();
            return { left, right, top, bottom, width, height };
          };
          return {
            card: rect(stage), labels: rect(stage.querySelector('.brief-stage__k')),
            title: rect(stage.querySelector('.brief-stage__name')),
            preview: rect(stage.querySelector('.reg-preview')), zoom: rect(stage.querySelector('.reg-preview__zoom')),
            labelParts: [...stage.querySelector('.brief-stage__k').children].map(rect),
          };
        });
        await page.screenshot({ path: path.join(out, `${engine}-${width}.png`) });
        const { card, labels, title, preview, zoom, labelParts } = geometry;
        assert.ok(labels.bottom <= title.top + 1 && title.bottom <= preview.top + 1, JSON.stringify(geometry));
        for (const bounds of [labels, title, preview]) {
          assert.ok(bounds.left >= card.left && bounds.right <= card.right + 1 && bounds.width > 0, JSON.stringify(geometry));
        }
        for (const part of labelParts) assert.ok(part.left >= labels.left - 1 && part.right <= labels.right + 1);
        assert.ok(zoom.right <= preview.right + 1 && zoom.bottom <= preview.bottom + 1);
        await page.$eval('.reg-preview__zoom', button => button.scrollIntoView({ block: 'center' }));
        assert.equal(await page.$eval('.reg-preview__zoom', e => e.contains(document.elementFromPoint(
          e.getBoundingClientRect().x + e.getBoundingClientRect().width / 2,
          e.getBoundingClientRect().y + e.getBoundingClientRect().height / 2))), true);
        await page.locator('.reg-preview__zoom').click();
        await page.waitForSelector('.reg-mapdlg .reg-map__img');
        await page.locator('.reg-mapdlg .modal__x').click();
        await page.waitForSelector('.reg-mapdlg', { hidden: true });
      }
      assert.deepEqual(errors, []);
    } finally {
      await browser?.close();
      await server.close();
    }
  });
}
