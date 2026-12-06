// Verify the lobby entry alignment and side rail layout in a real, isolated client.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync, writeFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';
import puppeteer from 'puppeteer-core';
import { startServer } from '../../server/index.js';
import { seedReleaseRead } from '../helpers/releaseNotes.js';

const OUT = process.env.SP_E2E_OUT || fileURLToPath(new URL('../e2e/out/lobby-entry-layout/', import.meta.url));
for (const [engine, executablePath] of [
  ['chrome', process.env.CHROME_PATH || '/run/current-system/sw/bin/google-chrome-stable'],
  ['firefox', process.env.FIREFOX_PATH || '/run/current-system/sw/bin/firefox'],
]) test(`${engine}: centered mode entry grid and non-scrolling side rail`, {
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
    await page.setViewport({ width:1536, height:960, deviceScaleFactor:2 });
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

    const cases = [[1536,960,2], [1920,1080], [1600,900], [1100,700], [1024,576], [844,390], [768,432], [760,390], [390,844]];
    const failures = [];
    for (const textSize of ['sm', 'xl']) {
      await page.evaluate(async textSize => {
        const { settingsStore } = await import('/js/ui/settingsStore.js');
        settingsStore.set({ textSize });
        const { loadoutStore } = await import('/js/ui/loadoutSync.js');
        const { data } = await import('/js/data.js');
        await data.load('chess');
        const ids = data.list('chess').filter(c=>c?.chessId).slice(0,12).map(c=>c.chessId);
        loadoutStore.set({ notOwned: ids, diy: { slot1: { charId: 'char_002_amiya' }, slot2: { charId: 'char_003_kalts' } } });
      }, textSize);
      await page.waitForSelector('.hub-side .lo-entry__own');
      for (const [width, height, deviceScaleFactor = 1] of cases) {
        await page.setViewport({ width, height, deviceScaleFactor });
        assert.equal(await page.evaluate(() => devicePixelRatio), deviceScaleFactor);
        await page.evaluate(() => document.querySelector('.hub-stage').scrollTo(0, 0));
        await shot(`${textSize}-${width}`);
        const layout = await page.evaluate(() => {
          const rect = el => {
            const r = el.getBoundingClientRect(); return {left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:r.width,height:r.height};
          };
          const side = document.querySelector('.hub-side'), center = document.querySelector('.hub-center');
          const row = document.querySelector('.hub-entries__row'), stage = document.querySelector('.hub-stage');
          const cards = [...row.querySelectorAll('.hub-entry')];
          const children = [...side.querySelectorAll('.hub-plate__label,.btn__label,.lo-entry__own,.lo-entry__n')].map(el => ({label:el.textContent, rect:rect(el), button:rect(el.closest('button'))}));
          return { center:rect(center), row:rect(row), cards:cards.map(rect), stage:rect(stage), side:rect(side),
            sideScrollWidth:side.scrollWidth, sideClientWidth:side.clientWidth, sideOverflowX:getComputedStyle(side).overflowX, children,
            cardLabels: cards.flatMap(card => [...card.querySelectorAll('.hub-entry__name,.hub-entry__en,.hub-entry__hint')].map(el => ({label:el.textContent,rect:rect(el),card:rect(card)}))) };
        });
        const mid = r => (r.left+r.right)/2;
        const problems = [];
        if (Math.abs(mid(layout.row)-width/2)>1.5) problems.push('entry grid not centered');
        if (layout.cards.length!==4 || Math.abs(mid({left:layout.cards[0].left,right:layout.cards[1].right})-width/2)>1.5 || Math.abs(mid({left:layout.cards[2].left,right:layout.cards[3].right})-width/2)>1.5) problems.push('button pairs not centered');
        if (layout.sideScrollWidth>layout.sideClientWidth+1) problems.push('side rail horizontal overflow');
        if (layout.children.some(({rect:r,button:b})=>r.right>b.right+1||r.left<b.left-1)) problems.push('side labels overflow own button');
        if (layout.cardLabels.some(({rect:r,card:b})=>r.right>b.right+1||r.left<b.left-1||r.bottom>b.bottom+1||r.top<b.top-1)) problems.push('mode labels overflow own button');
        if (problems.length) failures.push({textSize,width,height,problems,layout});
      }
    }
    writeFileSync(`${OUT}/${engine}-geometry.json`, JSON.stringify(failures,null,2));
    assert.deepEqual(failures.map(({textSize,width,height,problems})=>({textSize,width,height,problems})), []);
    await page.setViewport({ width:844, height:390, deviceScaleFactor:1 });
    await page.evaluate(() => document.querySelector('.hub-stage').scrollTo(0, 0));
    await page.locator('.hub-entries__row .hub-entry-wrap:last-child .hub-entry').click();
    await page.waitForSelector('.hub-dialog', { visible:true });
    await page.keyboard.press('Escape');
    await page.waitForSelector('.hub-dialog', { hidden:true });
    await page.locator('.hub-plate--sweep').click();
    await page.waitForSelector('.sweep-host .sw-tile');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.lobby-hub');
    assert.deepEqual(problems, []);
  } finally {
    await browser?.close();
    await srv.close();
  }
});
