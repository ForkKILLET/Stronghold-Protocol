// Real regulation match; test console only prepares the strategy/owned-piece fixture.
// Both commands are submitted through the HUD with real click/pointer gestures.
// SP_E2E=1 node --test test/ui/regulation-commands.e2e.test.js
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Client, hasChrome, problemsOf, cameraSettled } from '../e2e/client.mjs';

const request = (c, type, body = {}) => c.page.evaluate((type, body) => globalThis.__SP__.net.request(type, body), type, body);
const state = c => c.page.evaluate(() => globalThis.__SP__.store.get().match.private);

test('regulation HUD: click command, refusal state, and drag onto a highlighted own operator', {
  skip: process.env.SP_E2E !== '1' || !hasChrome(), timeout: 120000,
}, async t => {
  const saved = process.env.SP_TEST_MODE; process.env.SP_TEST_MODE = '1';
  let srv, c;
  try {
    const { startServer } = await import('../../server/index.js');
    try {
      srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true, assetIndex: false,
        versions: { enabled: 'all' }, matchHost: { matchOptions: { botRehearsal: 0 } } });
    } catch (e) {
      if (e.code === 'EPERM' || e.code === 'EACCES') { t.skip(`Sandbox cannot start the local browser-test server: ${e.message}`); return; }
      throw e;
    }
    const puppeteer = (await import('puppeteer-core')).default;
    c = new Client(puppeteer, srv.url, 'regulation-command', { prefix: 'regulation-command' });
    await c.open('?render=fallback'); await c.enter('CommandTester');
    await request(c, 'room.create', { mode: 'solo', difficulty: 'FUNNY', test: true, version: 'act3autochess@V3_1', soloUnlimited: true });
    await c.page.waitForFunction(() => globalThis.__SP__.data.get('config')?.version?.id === 'act3autochess@V3_1'
      && globalThis.__SP_CONTENT__?.state()?.status === 'ready', { timeout: 30000 });
    await request(c, 'room.start'); await c.waitFor(s => s.phase === 'INFO_CHECK', 'briefing');
    await request(c, 'g.infoReady'); await c.waitFor(s => s.phase === 'BAND_DRAFT', 'draft');
    await request(c, 'g.test', { cmd: 'strategy', args: { id: 'band_fund' } });
    await c.waitFor(s => s.phase === 'CUSTOM_CHECK', 'diy');
    await request(c, 'g.diyBring', { slots: [] });
    await c.waitFor(s => s.phase === 'PREP', 'prep');
    await request(c, 'g.test', { cmd: 'timers', args: { on: false } });
    await c.page.waitForSelector('[data-testid="band-command"]');
    const before = await state(c);
    await c.click('[data-testid="band-command"]');
    await c.page.waitForFunction(() => globalThis.__SP__.store.get().match.private.command.cooldown > 0);
    const used = await state(c); assert.ok(used.funds > before.funds); assert.equal(used.command.cooldown, used.funds - before.funds);
    // on cooldown the button is aria-disabled: click it anyway (the refusal state), funds stay
    await c.click('[data-testid="band-command"]', null, { any: true }); assert.equal((await state(c)).funds, used.funds);
    await request(c, 'g.test', { cmd: 'strategy', args: { id: 'band_survive' } });
    await request(c, 'g.test', { cmd: 'funds', args: { amount: 20 } });
    // a tier-2 operator this match has not excluded (the 规程 bond draw takes some out)
    const chessId = await c.page.evaluate(() => {
      const banned = new Set(globalThis.__SP__.store.get().match.public?.bannedChess || []);
      return Object.values(globalThis.__SP__.data.get('chess')).find(c => c.tier === 2 && !c.isGolden && !c.isDiy && !banned.has(c.chessId)).chessId;
    });
    await request(c, 'g.test', { cmd: 'chess', args: { id: chessId } });
    await cameraSettled(c.page);
    const target = (await state(c)).command.targets[0]; assert.ok(target?.uid);
    // §37.201: 准备 with the drag command unused asks, its 「本局不再提醒」 box mutes that reason for the match
    await c.page.$eval('.readybtn', (b) => b.click());
    await c.page.waitForSelector('.ready-ask');
    assert.match(await c.page.$eval('.ready-ask', (el) => el.textContent), /指令还可以使用/);
    await c.page.click('[data-testid="ready-ask-mute"]');
    await c.page.click('.modal__actions .btn--secondary, .modal__actions button:first-child');
    await c.page.waitForFunction(() => !document.querySelector('.ready-ask'));
    assert.equal((await state(c)).ready, false, 'cancelled: still not ready');
    await c.page.$eval('.readybtn', (b) => b.click());
    await c.page.waitForSelector('.ready-ask');
    const second = await c.page.$eval('.ready-ask', (el) => ({ text: el.textContent, mute: !!el.querySelector('[data-testid="ready-ask-mute"]') }));
    assert.doesNotMatch(second.text, /指令还可以使用/, 'muted for this match: only the funds sentence');
    assert.equal(second.mute, false);
    await c.page.click('.modal__actions .btn--secondary, .modal__actions button:first-child');
    await c.page.waitForFunction(() => !document.querySelector('.ready-ask'));
    const piece = await c.page.waitForSelector(`.ff-piece[data-uid="${target.uid}"]`);
    const box = await piece.boundingBox(), button = await c.page.$('[data-testid="band-command"]'), start = await button.boundingBox();
    await c.page.mouse.move(start.x + start.width / 2, start.y + start.height / 2); await c.page.mouse.down();
    await c.page.waitForSelector('.band-command.is-dragging');
    await c.page.mouse.move(box.x + box.width / 2, box.y + box.height / 2, { steps: 12 });
    // the aiming arrow follows the pointer and turns orange over the target (§37.201)
    await c.page.waitForFunction(() => document.querySelectorAll('.cmd-aim .cmd-aim__c').length > 1 && document.querySelector('.cmd-aim.is-on'));
    await c.page.mouse.up();
    await c.page.waitForFunction(() => !document.querySelector('.cmd-aim'));
    await c.page.waitForFunction(() => globalThis.__SP__.store.get().match.private.command.usesLeft === 0);
    assert.equal((await state(c)).command.reason, 'exhausted');
    assert.deepEqual(problemsOf([c]), []);
  } finally {
    await c?.close(); await srv?.close();
    if (saved === undefined) delete process.env.SP_TEST_MODE; else process.env.SP_TEST_MODE = saved;
  }
});

test('电气化！ targets the normal equipment slot in both DOM shop layouts', {
  skip: process.env.SP_E2E !== '1' || !hasChrome(), timeout: 120000,
}, async () => {
  const saved = process.env.SP_TEST_MODE; process.env.SP_TEST_MODE = '1';
  const { startServer } = await import('../../server/index.js');
  const puppeteer = (await import('puppeteer-core')).default;
  let srv, c;
  try {
    srv = await startServer({ port: 0, host: '127.0.0.1', quiet: true, assetIndex: false,
      userFile: ':memory:', clientBuild: false, versions: { enabled: 'all' }, matchHost: { matchOptions: { botRehearsal: 0 } } });
    c = new Client(puppeteer, srv.url, 'electrify-command', { prefix: 'electrify-command', w: 1440, h: 900 });
    await c.open('?render=fallback'); await c.enter('ElectrifyTester');
    const version = 'act3autochess@V3_1_1', itemId = 'chess_item_4_10_e_a';
    const command = (cmd, args) => request(c, 'g.test', { cmd, args });
    await request(c, 'room.create', { mode: 'solo', difficulty: 'HARD', test: true, version, soloUnlimited: true });
    await c.page.waitForFunction(id => globalThis.__SP__.data.get('config')?.version?.id === id
      && globalThis.__SP_CONTENT__?.state()?.status === 'ready', { timeout: 30000 }, version);
    await request(c, 'room.start'); await c.waitFor(s => s.phase === 'INFO_CHECK', 'briefing');
    await request(c, 'g.infoReady'); await c.waitFor(s => s.phase === 'BAND_DRAFT', 'draft');
    await command('strategy', { id: 'band_pudd' });
    await c.waitFor(s => s.phase === 'CUSTOM_CHECK', 'diy');
    await request(c, 'g.diyBring', { slots: [] });
    await c.waitFor(s => s.phase === 'PREP', 'prep');
    await command('timers', { on: false });
    await command('funds', { amount: 1000 });
    for (let level = (await state(c)).shop.level + 1; level <= 4; level++) {
      await request(c, 'g.levelUp'); await c.waitFor(s => s.level === level, 'shop level');
    }
    for (const reg of [false, true]) {
      if (reg) {
        await command('strategy', { id: 'band_fund' });
        await command('strategy', { id: 'band_pudd' });
      }
      await c.page.evaluate(async officialRegulationHud => {
        const { settingsStore } = await import('/js/ui/settingsStore.js');
        settingsStore.set({ officialRegulationHud, uiTheme: '' });
      }, reg);
      const slots = await c.page.evaluate(id => {
        const { data, store } = globalThis.__SP__;
        const { chess, item } = store.get().match.private.shop.layout;
        const op = data.list('chess').find(x => !x.isGolden && !x.isDiy && x.tier === 1);
        return [...Array.from({ length: chess }, () => ({ kind: 'chess', id: op.chessId })),
          ...Array.from({ length: item }, () => ({ kind: 'item', id }))];
      }, itemId);
      await command('shop', { slots }); await request(c, 'g.refresh');
      await command('funds', { amount: 2 });
      await c.page.waitForFunction(id => {
        const priv = globalThis.__SP__.store.get().match.private;
        return priv.funds === 2 && priv.command?.usable && priv.shop.slots.some(s => s?.id === id);
      }, {}, itemId);
      const before = await state(c);
      const slotIndex = before.shop.slots.findIndex(s => s?.id === itemId);
      assert.ok(before.command.targets.some(t => t.slot === slotIndex), 'the server permits the selected equipment');
      assert.equal(before.command.usesLeft, 1);
      const selector = reg ? '.shopbar--reg .shopbar__item button.scard--item' : '.shopbar:not(.shopbar--reg) .shopbar__item button.scard--item';
      await c.page.waitForSelector(selector);
      const start = await c.point('[data-testid="band-command"]'), target = await c.point(selector, null, 0, true);
      assert.ok(start && target, 'both command and equipment are reachable');
      await c.page.mouse.move(start.x, start.y); await c.page.mouse.down();
      await c.page.waitForSelector('.band-command.is-dragging');
      await c.page.mouse.move(target.x, target.y, { steps: 12 });
      await c.shot(reg ? 'reg-drag' : 'classic-drag');
      await c.page.waitForSelector(selector + '.is-command-hover', { timeout: 5000 });
      await c.page.waitForSelector('.cmd-aim.is-on');
      await c.page.mouse.up();
      await c.page.waitForFunction(i => {
        const { command, shop } = globalThis.__SP__.store.get().match.private;
        return command.usesLeft === 0 && !shop.slots[i];
      }, {}, slotIndex);
      const after = await state(c);
      assert.equal(after.funds, before.funds - 1);
      assert.equal(after.command.reason, 'exhausted');
      assert.deepEqual(after.shop.slots.filter(s => s?.kind === 'chess'), before.shop.slots.filter(s => s?.kind === 'chess'));
      await c.shot(reg ? 'reg-used' : 'classic-used');
    }
    assert.deepEqual(problemsOf([c]), []);
  } finally {
    await c?.close(); await srv?.close();
    if (saved === undefined) delete process.env.SP_TEST_MODE; else process.env.SP_TEST_MODE = saved;
  }
});
