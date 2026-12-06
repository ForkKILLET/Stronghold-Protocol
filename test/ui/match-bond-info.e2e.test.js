// #915: inspect a banned bond directly, including nested preparation dialogs and watched players.
// SP_E2E=1; isolated local server and background browsers, without production or user profiles.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdirSync } from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { startServer } from '../../server/index.js';

for (const [engine, executablePath] of [
  ['chrome', process.env.CHROME_PATH || '/run/current-system/sw/bin/google-chrome-stable'],
  ['firefox', process.env.FIREFOX_PATH || '/run/current-system/sw/bin/firefox'],
]) test(`${engine}: match-info bond details preserve bans, parent dialogs and watched ownership`, {
  skip: process.env.SP_E2E !== '1' || !existsSync(executablePath), timeout: 90000,
}, async () => {
  const server = await startServer({ port: 0, host: '127.0.0.1', quiet: true, workers: 0,
    clientBuild: false, userFile: ':memory:', assetIndex: false, announcementsFile: null });
  const out = process.env.SP_E2E_OUT || '/tmp/sp-915-screenshots';
  mkdirSync(out, { recursive: true });
  let browser;
  try {
    browser = await puppeteer.launch({ browser: engine, executablePath, headless: true,
      args: engine === 'chrome' ? ['--no-sandbox', '--mute-audio', '--no-proxy-server'] : ['-remote-allow-system-access'],
      extraPrefsFirefox: { 'media.volume_scale': '0.0', 'dom.ipc.processCount': 2, 'fission.autostart': false, 'network.proxy.type': 0 } });
    const page = await browser.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    await page.setViewport({ width: 1536, height: 960, deviceScaleFactor: 2 });
    await page.goto(`${server.url}/dev/game-mock.html?render=fallback&shot=1&phase=PREP`, { waitUntil: 'domcontentloaded' });
    await page.waitForFunction(() => !!window.__MOCK__ && window.__SP_VIEW__?.kind === 'fallback');
    const expected = await page.evaluate(async () => {
      const { data } = await import('/js/data.js');
      const bond = data.lookup('bonds', 'arcaneShip');
      const banned = bond.visibleMembers.find(id => data.lookup('chess', id));
      window.__MOCK__.mutate(s => {
        s.pub.drawnDisabledBonds = ['arcaneShip']; s.pub.disabledBonds = ['arcaneShip']; s.pub.bannedChess = [banned];
      });
      return { name: bond.name, bannedId: banned, bannedName: data.lookup('chess', banned).name };
    });
    const card = '.match-bond-dialog .bpop';
    const chip = '.ibond[data-bond="arcaneShip"]';
    const showCard = async selector => {
      await page.locator(selector).click();
      await page.waitForSelector(card);
      await page.waitForFunction(() => Number(getComputedStyle(document.querySelector('.match-bond-modal')).opacity) > .99);
      assert.equal(await page.$eval(`${card} .bpop__name`, e => e.textContent), expected.name);
      assert.equal(await page.$eval(card, e => e.getAttribute('aria-modal')), 'true');
      // the card lists every member, the banned one greyed and marked 本局禁用 (§37.457, the owner 2026-12-04: as the 盟约
      // periods drew it; from 2026-11-10 (PR #923, §37.258) the list had left 本局禁用 operators out)
      const members = await page.$$eval(`${card} .bpop__member`, es => es.map(e => ({
        text: e.textContent, banned: e.classList.contains('is-banned'), dim: !!e.querySelector('.square-op-thumb.is-dim'), x: !!e.querySelector('.bpop__ban'),
      })));
      const ban = members.filter(m => m.text.includes(expected.bannedName));
      assert.ok(members.length > 1 && ban.length === 1 && ban[0].banned && ban[0].dim && ban[0].x, `members ${JSON.stringify(members)}`);
      assert.equal(members.filter(m => m.banned).length, 1, 'only the banned operator is marked');
    };
    const checkSize = async label => {
      const rect = await page.$eval(card, e => {
        const r = e.getBoundingClientRect();
        const close = e.querySelector('.bpop__close').getBoundingClientRect();
        const hit = document.elementFromPoint(close.x + close.width / 2, close.y + close.height / 2);
        return { left: r.left, right: r.right, top: r.top, bottom: r.bottom,
          overflow: e.scrollWidth - e.clientWidth, closeVisible: !!hit?.closest('.bpop__close'), width: innerWidth, height: innerHeight };
      });
      assert.ok(rect.left >= 0 && rect.top >= 0 && rect.right <= rect.width + 1 && rect.bottom <= rect.height + 1, JSON.stringify(rect));
      assert.ok(rect.overflow <= 1 && rect.closeVisible, JSON.stringify(rect));
      await page.screenshot({ path: path.join(out, `${engine}-${label}.png`) });
      const badge = await page.$eval(`${card} .bpop__ban`, e => {
        const r=e.getBoundingClientRect(), s=getComputedStyle(e);
        return { width:r.width, height:r.height, radius:s.borderRadius };
      });
      assert.equal(badge.radius,'0px','banned member corner mark is square, not circular');
      assert.ok(Math.abs(badge.width-badge.height)<.5 && badge.width>0,JSON.stringify(badge));
    };
    await page.click('[data-testid="check-player"]');
    await showCard(chip);
    await checkSize('game-desktop');
    await page.keyboard.press('Tab');
    assert.ok(await page.$eval('.match-bond-dialog', e => e.contains(document.activeElement)), 'Tab stays inside the top dialog');
    await page.keyboard.press('Escape'); await page.waitForSelector(card, { hidden: true });
    assert.ok(await page.$('.edrawer'), 'Escape preserves the underlying match information');
    assert.equal(await page.$eval(chip, e => e === document.activeElement), true, 'focus returns to the bond chip');

    for (const size of [{ width: 844, height: 390, deviceScaleFactor:1 }, { width: 390, height: 844, deviceScaleFactor:1 }]) {
      await page.setViewport(size); await showCard(chip); await checkSize(`game-${size.width}`);
      await page.click(`${card} .bpop__close`); await page.waitForSelector(card, { hidden: true });
    }
    await page.setViewport({ width: 1536, height: 960, deviceScaleFactor: 2 }); await showCard(chip);
    await page.click(`${card} button.bpop__member`); await page.waitForSelector('.dpanel');
    assert.equal(await page.$('.match-bond-modal, .edrawer'), null, 'member details are not hidden behind match information');
    await page.keyboard.press('Escape');

    const mate = await page.evaluate(() => {
      const mock = window.__MOCK__, p = mock.S().pub.players[2];
      p.bonds = [{ bondId: 'arcaneShip', layers: 43, count: 2, tier: 1, active: true }]; mock.pushPublic();
      return { id: p.playerId, name: p.name };
    });
    await (await page.$$('.team__btn'))[2].click();
    await (await page.$$('.team__btn'))[2].click();
    await page.waitForFunction(id => window.__MOCK__.store.get().match.field?.fieldId === `n:${id}`, {}, mate.id);
    await page.click('[data-testid="check-player"]'); await showCard(chip);
    assert.equal(await page.$eval(card, e => e.dataset.owner), mate.name);
    // the watched player's layers sit in the card's own corner since PR #923 (§37.258), no longer in the facts line
    assert.match(await page.$eval(`${card} .bpop__layers`, e => e.textContent), /43/);
    await page.screenshot({ path: path.join(out, `${engine}-watched.png`) });
    await page.keyboard.press('Escape'); await page.waitForSelector(card, { hidden: true });

    // The same bond entry is available before combat. No dead member buttons in these reference-only cards.
    for (const phase of ['INFO_CHECK', 'BAND_DRAFT']) {
      await page.evaluate(({ phase, bannedId }) => {
        window.__MOCK__.setPhase(phase);
        window.__MOCK__.mutate(s => {
          s.pub.drawnDisabledBonds = ['arcaneShip']; s.pub.disabledBonds = ['arcaneShip']; s.pub.bannedChess = [bannedId];
        });
      }, { phase, bannedId: expected.bannedId });
      if (phase === 'BAND_DRAFT') await page.locator('[data-testid="match-info-open"]').click();
      const disc = '.brief-bond[data-bond="arcaneShip"] button.bond';
      await showCard(disc); await checkSize(phase.toLowerCase());
      assert.equal(await page.$(`${card} button.bpop__member`), null);
      await page.keyboard.press('Escape'); await page.waitForSelector(card, { hidden: true });
      if (phase === 'BAND_DRAFT') {
        assert.ok(await page.$('.minfo-dlg'), 'the draft information stays open');
        await showCard(disc);
        await page.mouse.click(3, 3); await page.waitForSelector(card, { hidden: true });
        assert.ok(await page.$('.minfo-dlg'), 'a backdrop click does not reach the parent dialog');
        await showCard(disc);
        await page.evaluate(() => window.__MOCK__.setPhase('PREP'));
        await page.waitForSelector('.match-bond-modal, .minfo-dlg', { hidden: true });
      }
    }
    assert.deepEqual(errors, []);
  } finally { await browser?.close(); await server.close(); }
});
