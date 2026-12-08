// The archive must switch real recordings and their datasets without reloading the page.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import puppeteer from 'puppeteer-core';
import {startServer} from '../../server/index.js';
import {makeMatch,legalTileFor} from '../match/harness.js';
import {localFontsOnly} from '../helpers/localFonts.js';
import {seedReleaseRead} from '../helpers/releaseNotes.js';
import {DEFAULT_VERSION} from '../../shared/versions.js';

const REG='act3autochess@V3_1_1';
function recording(srv,version){
 const cs=srv.versions.csOf(version),data=version===DEFAULT_VERSION?undefined:srv.versions.data(version);
 const h=makeMatch({data,version:version===DEFAULT_VERSION?undefined:version,mode:'coop',humans:2,instant:false,botRehearsal:0});
 h.m.replayMaxBytes=8*1024*1024;h.m.cs=cs;h.m.userMatchId=randomUUID();h.start();h.toPrep(1);
 const ps=h.ps('p_0');ps.funds=100;h.sched.advance(500);
 const slot=ps.shop.slots.findIndex(s=>s?.kind==='chess'&&!s.sold);assert.equal(h.m.handle('p_0',{t:'g.buy',slot}).ok,true);
 h.sched.advance(500);const piece=ps.hand.find(p=>p?.kind==='chess'),tile=legalTileFor(h.m,ps,piece.id);
 assert.equal(h.m.handle('p_0',{t:'g.move',uid:piece.uid,to:{area:'board',row:tile[0],col:tile[1]}}).ok,true);
 h.sched.advance(500);assert.equal(h.m.handle('p_0',{t:'g.freeze'}).ok,true);
 h.toPrep(2);h.m.finish({victory:false});const summary=h.ended;h.m.dispose();return summary;
}
for(const [engine,executablePath] of [['chrome',process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],['firefox',process.env.FIREFOX_PATH||'/usr/bin/firefox']])test(`${engine}: replay version switch in the same archive`,{skip:process.env.SP_E2E!=='1'||!existsSync(executablePath),timeout:300000},async()=>{
 const srv=await startServer({host:'127.0.0.1',port:0,workers:0,userFile:':memory:',quiet:true,assetIndex:false,announcementsFile:null,clientBuild:process.env.SP_E2E_BUILD==='1',versions:{enabled:[DEFAULT_VERSION,REG],default:DEFAULT_VERSION},serverConfigFile:false});
 let browser,page;const errors=[];
 const out=process.env.SP_REPLAY_SCREENSHOTS||'/tmp/sp-replay-version-switch';mkdirSync(out,{recursive:true});
 try{
  const records=[recording(srv,DEFAULT_VERSION),recording(srv,REG)];
  browser=await puppeteer.launch({browser:engine,executablePath,headless:true,args:engine==='chrome'?['--no-sandbox','--no-proxy-server','--mute-audio','--use-angle=swiftshader']:['-remote-allow-system-access'],extraPrefsFirefox:{'media.volume_scale':'0.0','dom.ipc.processCount':2,'fission.autostart':false,'network.proxy.type':0,'webgl.disabled':true}});
  page=await browser.newPage();await localFontsOnly(page);await seedReleaseRead(page);page.on('pageerror',e=>errors.push(e.message));
  await page.setViewport({width:1536,height:960,deviceScaleFactor:2});
  await page.evaluateOnNewDocument(version=>{if(/^https?:$/.test(location.protocol)){localStorage.setItem('sp.name','Replay version QA');sessionStorage.setItem('sp.entered','1');localStorage.setItem('sp.pref.lobby.version',JSON.stringify(version));}},DEFAULT_VERSION);
  await page.goto(srv.url+(engine==='firefox'?'/?render=fallback':''),{waitUntil:'domcontentloaded'});await page.waitForFunction(()=>!!localStorage.getItem('sp.pref.doctorProfile'));
  const id=await page.evaluate(()=>JSON.parse(localStorage.getItem('sp.pref.doctorProfile')).id);
  for(const [i,summary] of records.entries()){
   const version=i?REG:DEFAULT_VERSION,{replay,...frame}=summary;delete frame.players;
   const p=summary.players[0];await srv.users.call('record',{id:summary.matchId,endedAt:Date.now()+i,mode:summary.modeId,difficulty:summary.difficulty,version,source:'server',replay,rows:[{userId:id,playerId:p.playerId,rounds:p.roundsPassed,victory:p.victory,payload:{...p,version,frame:{...frame,roomMode:'coop'}}}]});
  }
  await page.locator('.stats-entry').click();await page.locator('.st-tab[data-tab="history"]').click();
  const choose=async version=>{await page.locator('[data-testid="stats-version"] [role="combobox"]').click();await page.waitForSelector('.game-select-popover');await page.keyboard.press('Home');if(version===REG)await page.keyboard.press('ArrowDown');await page.keyboard.press('Enter');await page.waitForSelector(`.st-table--history tr[data-version="${version}"]`);};
  const play=async (rec,version,fromSettlement,label)=>{
   const row=`.st-table--history tr[data-version="${version}"]`;
   if(fromSettlement){await page.locator(row).click();await page.waitForSelector('.st--replay .st-replay-play');await page.locator('.st-replay-play').click();}
   else{await page.locator(row+' .st-history-actions button').click();await page.waitForSelector('.doctor-replay-menu');await page.locator('.doctor-replay-menu button:first-child').click();}
   await page.waitForSelector('.st--playback');
   await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.ready==='true',{timeout:35000});
   assert.equal(await page.evaluate(()=>window.__SP__.data.get('config')?.version?.id||'act2autochess'),version);
   const f=rec.replay.fields.find(f=>f.kind==='normal');assert.ok(f);
   await page.$eval('.replay-seek input',(e,at)=>{e.value=String(at);e.dispatchEvent(new Event('input',{bubbles:true}));},f.at+2000);
   await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.mode==='battle'||document.querySelector('p.replay-field-status'),{timeout:35000});
   assert.equal(await page.$eval('.replay-field',e=>e.querySelector('p.replay-field-status')?.textContent||''),'');
   await page.screenshot({path:`${out}/${engine}-${label}.png`});
   await page.keyboard.press('Escape');await page.waitForSelector('.st--playback',{hidden:true});
   if(fromSettlement){await page.waitForSelector('.st--replay');await page.keyboard.press('Escape');}
   await page.waitForSelector('.st-table--history');
   await page.waitForFunction(()=>window.__SP__.store.get().replayVersion==null);
  };
  const lobbySwitch=async version=>{
   await page.keyboard.press('Escape');await page.waitForSelector('.st',{hidden:true});
   await page.locator('[data-testid="version-switch"]').click();await page.waitForSelector('[data-testid="version-picker"]');await page.locator(`.verpick__pick[data-version="${version}"]`).click();
   await page.waitForSelector(`[data-testid="version-switch"][data-version="${version}"]`);
  };
  const openArchive=async()=>{await page.locator('.stats-entry').click();await page.locator('.st-tab[data-tab="history"]').click();};
  const checkName=async version=>{
   const row=`.st-table--history tr[data-version="${version}"] .st-band`;
   await page.waitForFunction(selector=>document.querySelector(selector)?.textContent.trim()==='华法琳',{},row);
   assert.ok(await page.$(row+' .bandicon'));
  };
  await page.waitForSelector(`.st-table--history tr[data-version="${DEFAULT_VERSION}"]`);await play(records[0],DEFAULT_VERSION,false,'base');
  // A one-off corrupt version response must not leave the account unable to play until a page refresh.
  await page.evaluate(()=>{const original=window.fetch;let corrupt=true;window.fetch=(url,...args)=>{
   if(corrupt&&String(url).includes('/data/versions/act3autochess-v3_1_1/config.json')){corrupt=false;return Promise.resolve(Response.json({}));}
   return original(url,...args);
  };});
  await lobbySwitch(REG);await page.waitForSelector('[data-testid="version-switch"].is-failed');
  await openArchive();await choose(REG);await play(records[1],REG,false,'recovered');
  await checkName(REG);
  await lobbySwitch(DEFAULT_VERSION);await openArchive();await choose(REG);await checkName(REG);
  await page.screenshot({path:`${out}/${engine}-history-cross-version.png`});
  await play(records[1],REG,true,'reg-settlement');
  await choose(DEFAULT_VERSION);await checkName(DEFAULT_VERSION);await play(records[0],DEFAULT_VERSION,true,'base-again');
  assert.deepEqual(errors,[]);
 }catch(e){console.log('failure',errors,await page?.evaluate(()=>({replayVersion:window.__SP__.store.get().replayVersion,lobbyVersion:window.__SP__.store.get().lobbyVersion,config:window.__SP__.data.get('config')?.version,body:document.body.innerText.slice(-2000)})).catch(()=>null));await page?.screenshot({path:`${out}/${engine}-failure.png`}).catch(()=>{});throw e;}
 finally{await browser?.close();await srv.close();}
});
