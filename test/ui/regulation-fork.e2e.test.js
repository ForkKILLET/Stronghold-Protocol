// Desktop fork layouts against a real local server and isolated, muted browsers.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdirSync, writeFileSync } from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import { startServer } from '../../server/index.js';
import { localFontsOnly } from '../helpers/localFonts.js';

const version = process.env.SP_E2E_VERSION || 'act3autochess@V3_1';
const engine = process.env.SP_E2E_BROWSER === 'chrome' ? 'chrome' : 'firefox';
test(`${engine}: regulation creation, configuration, preparation HUD and command stay consistent`, {
 skip:process.env.SP_E2E!=='1', timeout:180000,
},async t=>{
 const out=process.env.SP_E2E_OUT || path.resolve('.state/merge-dev-20261111/screenshots');mkdirSync(out,{recursive:true});
 const srv=await startServer({host:'127.0.0.1',port:0,quiet:true,workers:0,userFile:':memory:',assetIndex:false,
   announcementsFile:null,clientBuild:false,botRehearsal:0});
 t.after(()=>srv.close());
 const browser=await puppeteer.launch({browser:engine,executablePath:engine==='chrome'?'/run/current-system/sw/bin/google-chrome-stable':'/run/current-system/sw/bin/firefox',headless:true,
  dumpio:process.env.SP_E2E_BROWSER_LOG==='1',
  args:engine==='chrome'?['--no-sandbox','--mute-audio','--no-proxy-server']:[],
  extraPrefsFirefox:{'dom.ipc.processCount':2,'dom.ipc.processCount.webIsolated':1,'dom.ipc.processPrelaunch.enabled':false,'fission.autostart':false,'media.volume_scale':'0.0'}});
 t.after(()=>browser.close());
 const page=await browser.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
 t.after(async()=>{writeFileSync(path.join(out,'page-errors.json'),JSON.stringify(errors));});
 await localFontsOnly(page);await page.setViewport({width:1600,height:1000,deviceScaleFactor:1});
 const wait=selector=>page.waitForSelector(selector,{visible:true});
 const click=async selector=>{await wait(selector);await page.click(selector);};
 const request=(type,fields={})=>page.evaluate(({type,fields})=>window.__SP__.net.request(type,fields),{type,fields});
 const shot=async name=>{
  await page.mouse.move(4,4);
  if(name.startsWith('06-')||name.startsWith('07-')){await page.mouse.move(450,150);await page.waitForFunction(()=>!document.querySelector('.pbanner'));}
  await page.evaluate(async()=>{await document.fonts.ready;for(const a of document.getAnimations())if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();await new Promise(requestAnimationFrame);});
  await page.screenshot({path:path.join(out,name+'.png')});
 };
 const renderer = process.env.SP_E2E_RENDERER;
 const url = renderer ? `${srv.url}/?render=${encodeURIComponent(renderer)}` : srv.url;
 await page.goto(url,{waitUntil:'domcontentloaded'});await wait('.title-login input');await page.type('.title-login input','UI验证');
 await click('.title-login .btn--primary');await wait('.lobby-hub');
 await click('[data-testid="version-switch"]');
 const periods = await page.$$eval('.verpick__pick', options => options.map(node => node.dataset.version));
 assert.deepEqual(periods.slice(-2), ['act3autochess@V3_1','act3autochess@V3_1_1']);
 await shot('00-versions');
 await click(`.verpick__pick[data-version="${version}"]`);
 await page.waitForFunction(version=>window.__SP__.data.get('config')?.version?.id===version,{},version);
 await click('[data-testid="db-tile"]');
 await wait('[data-testid="pdb-article"]');
 await shot('00-protocol-database');
 await page.keyboard.press('Escape');
 await page.waitForSelector('[data-testid="pdb-article"]', {hidden:true});
 await click('[data-testid="theme-screen-open"]');
 await wait('[data-testid="theme-screen"]');
 assert.ok(await page.$('.lobby-hub[data-covered]'));
 await shot('00-theme-screen');
 await click('[data-testid="theme-screen-back"]');
 await page.waitForSelector('.lobby-hub:not([data-covered])', {visible:true});
 await click('.hub-ach');
 await wait('.st');
 assert.ok(await page.$('.lobby-hub[data-covered]'));
 await shot('00-doctor-archive');
 await page.keyboard.press('Escape');
 await page.waitForSelector('.lobby-hub:not([data-covered])', {visible:true});
 // Use the visible creation flow, not an injected screen state.
 await page.evaluate(()=>[...document.querySelectorAll('.hub-entry')].find(e=>e.textContent.includes('独立模拟')).click());
 await wait('[data-testid="proto-ladder"]');await click('[data-mode="mode_single_12"]');await shot('01-create-ladder');
 await click('.proto-start');await wait('.room-screen');
 assert.equal(await page.evaluate(()=>window.__SP__.store.get().room.modeId),'mode_single_12');
 await page.evaluate(()=>[...document.querySelectorAll('.room-config-summary button')].find(e=>e.textContent.includes('配置')).click());
 await wait('.room-options-screen');await shot('02-room-configuration');await click('[data-mode="mode_single_13"]');
 await page.evaluate(()=>[...document.querySelectorAll('.room-options__actions button')].find(e=>e.textContent.includes('保存')).click());
 await wait('.room-screen');assert.equal(await page.evaluate(()=>window.__SP__.store.get().room.modeId),'mode_single_13');
 await page.evaluate(async()=>{
  const {setDiyPicks}=await import('/js/ui/loadoutSync.js');
  const {diySlotIds,diySlot}=await import('/shared/diy.js');
  const pack={chess:window.__SP__.data.get('chess'),backups:window.__SP__.data.get('backups')},picks={};
  for(const tier of [5,6]){const slots=diySlotIds(pack).filter(id=>diySlot(id,pack)?.tier===tier);slots.forEach((id,i)=>{picks[id]={charId:pack.backups.diy.prototypes[tier][i]};});}
  setDiyPicks(picks);
 });
 await page.evaluate(async()=>{const {loadoutStore}=await import('/js/ui/loadoutSync.js');for(let i=0;i<100;i++){if(loadoutStore.get().diySync==='synced')break;await new Promise(r=>setTimeout(r,20));}});
 await request('room.start');await wait('.brief');await wait('[data-testid="bond-groups"]');await shot('03-briefing-groups');
 assert.ok(await page.$('[data-testid="bond-group-0"]:disabled'), 'group 1 starts active');
 await click('[data-testid="bond-group-1"]:not(:disabled)');
 await wait('[data-testid="bond-group-1"]:disabled');
 await click('[data-testid="bond-group-0"]:not(:disabled)');
 await wait('[data-testid="bond-group-0"]:disabled');
 await click('.reg-preview__zoom');
 await wait('.reg-mapdlg');
 await shot('03-battlefield');
 await page.keyboard.press('Escape');
 await page.waitForSelector('.reg-mapdlg', {hidden:true});
 await click('.brief-go:not(:disabled)');await wait('.draft');await shot('04-strategy');
 // The default detail is visible first; choose an active strategy through the same stable grid.
 await click('[data-band="band_fund"]');
 await click('.draft-confirm:not(:disabled)');
 await wait('[data-testid="diy-check"]');await wait('[data-testid="diy-check-card"]');
 const closeChat=await page.$('.diy-check .ewheel__btn.is-communication.is-on');
 if(closeChat)await closeChat.click();
 await page.evaluate(async()=>{await Promise.allSettled([...document.querySelectorAll('.diy-check__art')].map(img=>img.decode()));});
 await shot('05-custom-check');
 assert.ok(await page.$('[data-testid="preparation-hud"]'));assert.ok(await page.$('[data-testid="preparation-tools"]'));
 assert.deepEqual(await page.$$eval('.diy-check__count',nodes=>nodes.map(node=>node.textContent.trim())),['0/2','0/2']);
 assert.equal(await page.$('[data-testid="diy-check-card"][aria-pressed="true"]'),null);
 const cards='[data-testid="diy-check-card"]';
 assert.ok(await page.$$eval(cards,nodes=>nodes.every(node=>node.getBoundingClientRect().width<=134)));
 const available=`.diy-check__tier[data-tier="5"] ${cards}:not(:disabled)`;
 const [first]=await page.$$eval(available,nodes=>nodes.map(node=>node.dataset.slot));
 assert.ok(first,'tier V has a selectable candidate');
 const selection=`${cards}[data-slot="${first}"]`;
 await click(selection);
 await wait(`${selection}[aria-pressed="true"]`);
 assert.equal(await page.$eval('.diy-check__count',node=>node.textContent.trim()),'1/2');
 await shot('05-selected');
 await page.setViewport({width:480,height:760,deviceScaleFactor:1});
 await page.waitForFunction(()=>innerWidth===480);
 assert.ok(await page.$eval('.diy-check__body',node=>node.scrollWidth<=node.clientWidth+1));
 await shot('05-narrow');
 await page.setViewport({width:1600,height:1000,deviceScaleFactor:1});
 await click(selection);
 await wait(`${selection}[aria-pressed="false"]`);
 await click('[data-testid="diy-check-confirm"]');await wait('.gm');await wait('[data-testid="band-command"]');await page.waitForFunction(()=>window.__SP__.store.get().match?.public?.phase==='PREP');await shot('06-command-preparation');
 assert.deepEqual(await page.evaluate(()=>window.__SP__.store.get().match.private.diyBring),[]);
 const before=await page.evaluate(()=>window.__SP__.store.get().match.private.funds);
 await click('[data-testid="band-command"]');
 await page.waitForFunction(()=>window.__SP__.store.get().match.private.command.cooldown>0);
 const used=await page.evaluate(()=>window.__SP__.store.get().match.private);assert.ok(used.funds>before);assert.equal(used.command.cooldown,used.funds-before);
 await shot('07-command-used');
 const geometry=await page.evaluate(()=>({width:innerWidth,height:innerHeight,scrollX:document.documentElement.scrollWidth-innerWidth,
  scrollY:document.documentElement.scrollHeight-innerHeight,phase:window.__SP__.store.get().match.public.phase}));
 assert.ok(geometry.scrollX<=1&&geometry.scrollY<=1,JSON.stringify(geometry));
 assert.deepEqual(errors,[]);writeFileSync(path.join(out,'observations.json'),JSON.stringify({geometry,errors},null,2));
});
