// Real result/history UI; charts come from credited b.progress on a controlled Match/FakeBattle, not a full WS game.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,writeFileSync,readFileSync} from 'node:fs';
import path from 'node:path';
import puppeteer from 'puppeteer-core';
import {startServer} from '../../server/index.js';
import {getVersionData} from '../../server/data.js';
import {makeMatch} from '../match/harness.js';
import {buildRecord,STATS_VERSION} from '../../public/js/ui/stats.js';
import {diyRecord} from '../../shared/diy.js';
import {chessAvatarUrl} from '../../public/js/ui/assetUrls.js';

const DIY_SLOT='chess_char_5_diy1_a';

function resultFixture(){
 const data=getVersionData('act3autochess@V3_1');
 const ops=Object.values(data.chess).filter(c=>c.visible&&!c.isGolden&&c.charId&&c.tier>=4);
 const h=makeMatch({humans:4,fake:true,instant:false,clientCombat:true,clients:false,data,version:'act3autochess@V3_1'}).start(),m=h.m;
 try{
  h.toPrep(1,{band:'band_amiya'});m.round=14;m.bossId='boss_1';m.hiddenBossId='boss_9';m.hiddenLayerSum=1e9;
  const picks=data.backups.diy.prototypes[5].slice(0,2);
  for(const [i,ps] of m.order.entries()){
   if(i<2)assert.equal(ps.setDiy({[DIY_SLOT]:{charId:picks[i]}},{kitted:picks}),true);
  }
  m._planBossWaves();m.startFinalAssault(false);
  const report=(hidden)=>{
   h.sched.advance(4000);
   for(const[i,f]of m.fields.entries()){
    const fractions=hidden?[.4-i*.1,i===0?.12:0]:[.23-i*.1,.14-i*.05],by={},rows=[];
    f.players.forEach((pid,j)=>{const dmg=Math.round(m.bossPool.maxHp*fractions[j]);if(dmg===0)return;by[pid]=dmg;
     const ps=m.players.get(pid),slot=ps.seat===1?DIY_SLOT.replace(/_a$/,'_b'):DIY_SLOT;
     const op=ps.diyPickOf(slot)?ps.gd.chess(slot):ops[i*2+j];
     rows.push({pid,uid:1+i*2+j,chess:op.chessId,tier:op.tier,dmg});});
    assert.deepEqual(m.handle(f.authority,{t:'b.progress',battleId:f.battleId,gt:4,killed:0,total:0,
     bossDmg:Object.values(by).reduce((a,b)=>a+b,0),by,ops:rows}),{ok:true});
   }
  };
  report(false);m.bossPool.hp=0;m._finishFinal(false,()=>({perPlayer:{},synthetic:true}));h.toPrep(15);
  m.startFinalAssault(true);report(true);m.finish({victory:true,hiddenCleared:false});
  return structuredClone(m.lastResultMsg);
 }finally{m.dispose();}
}

for(const[engine,executablePath]of[
 ['chrome',process.env.CHROME_PATH||'/run/current-system/sw/bin/google-chrome-stable'],
 ['firefox',process.env.FIREFOX_PATH||'/run/current-system/sw/bin/firefox'],
])test(`${engine}: settlement Boss chart entry, both fights, modes, keyboard and archived result`,{
 skip:process.env.SP_E2E!=='1'||!existsSync(executablePath),timeout:180000,
},async()=>{
 const res=resultFixture(),out=process.env.SP_E2E_OUT||new URL('../e2e/out/result-leader/',import.meta.url).pathname;
 mkdirSync(out,{recursive:true});writeFileSync(path.join(out,'fixture.json'),JSON.stringify(res,null,2));
 const server=await startServer({port:0,host:'127.0.0.1',workers:0,roomWorkers:0,matchWorkers:0,quiet:true,
  userFile:':memory:',clientBuild:process.env.SP_E2E_BUILD==='1',assetIndex:false,announcementsFile:null});
 let browser;const errors=[],http=[],observations=[];
 try{
  browser=await puppeteer.launch({browser:engine,executablePath,headless:true,
   args:engine==='chrome'?['--no-sandbox','--mute-audio','--no-proxy-server']:['-remote-allow-system-access'],
   ...(engine==='firefox'?{extraPrefsFirefox:{'media.volume_scale':'0.0','dom.ipc.processCount':2,'dom.ipc.processCount.webIsolated':1,'dom.ipc.processPrelaunch.enabled':false,'fission.autostart':false}}:{})});
  const page=await browser.newPage();page.setDefaultTimeout(20000);
  page.on('pageerror',e=>errors.push(e.message));page.on('response',r=>{if(r.status()>=400)http.push([r.status(),new URL(r.url()).pathname]);});
  await page.setViewport({width:1440,height:900});
  await page.evaluateOnNewDocument(()=>{sessionStorage.setItem('sp.entered','1');localStorage.setItem('sp.name','排行验证');localStorage.setItem('sp.pref.lobby.version',JSON.stringify('act3autochess@V3_1'));});
  await page.goto(server.url,{waitUntil:'domcontentloaded'});await page.waitForSelector('.lobby-hub');
  await page.waitForFunction(()=>window.__SP__.store.get().connection.status==='online');
  await page.evaluate(res=>{const s=window.__SP__.store.get();window.__SP__.store.set({me:{...s.me,playerId:res.players[0].playerId},
   match:{...s.match,public:{...res,phase:'RESULT'},result:res}});},res);
  await page.waitForSelector('[data-testid="settle-intro"]');
  if(engine==='firefox')await page.$eval('[data-testid="settle-intro"]',e=>e.click());else await page.keyboard.press('Enter');
  await page.waitForSelector('.settle__next');await page.click('.settle__next');
  await page.waitForSelector('.steam__detail');await page.click('.steam__detail');
  await page.waitForSelector('.result__leader-toggle');
  const settle=()=>page.evaluate(async()=>{await document.fonts.ready;for(const a of document.getAnimations())if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();await new Promise(requestAnimationFrame);});
  const geometry=async(label)=>{
   await settle();
   const box=await page.$eval('.ldmg--result',el=>{const r=el.getBoundingClientRect(),v=el.querySelector('.ldmg__viewport'),row=v.querySelector('.ldmg__row');return{left:r.left,right:r.right,top:r.top,bottom:r.bottom,width:innerWidth,height:innerHeight,overflow:el.scrollWidth-el.clientWidth,rowHeight:row?.getBoundingClientRect().height||0,viewportHeight:v.clientHeight};});
   assert.ok(box.left>=0&&box.right<=box.width+1&&box.top>=0&&box.bottom<=box.height+1,JSON.stringify(box));assert.ok(box.overflow<=1,JSON.stringify(box));assert.ok(box.viewportHeight>=box.rowHeight,JSON.stringify(box));
   observations.push({label,...box});await page.screenshot({path:path.join(out,`${engine}-${label}.png`)});
  };
  const shares=()=>page.$$eval('.ldmg__share',es=>es.map(e=>e.textContent));
  const checkDiyPortraits=async(kind,mode)=>{
   const gd=getVersionData('act3autochess@V3_1'),entry=res.leaderHistory.find(r=>r.kind===kind);
   const rows=(mode==='players'?entry.playerRows:entry.rows).filter(r=>r.diy);
   assert.ok(rows.length>0);
   for(const row of rows){
    const selector='.ldmg__row[data-row-key="'+(mode==='players'?'player:'+row.pid:'unit:'+row.pid+':'+row.uid)+'"]';
    const rec=diyRecord(row.chess,row.diy,{data:gd});
    const expected=chessAvatarUrl(JSON.parse(readFileSync(new URL("../../data/assets.json",import.meta.url),"utf8")),rec);
    assert.ok(expected);
    await page.waitForFunction((selector,expected)=>{
     const thumb=document.querySelector(selector+' .uthumb'),img=thumb?.querySelector('img');
     return img?.naturalWidth>0&&new URL(img.src).pathname===expected&&thumb.matches('.uthumb--t5');
    },{},selector,expected);
   }
  };
  const fourVisible=()=>page.$eval('.ldmg__viewport',v=>v.scrollHeight<=v.clientHeight+1);
  const checkBadges=async()=>{
   const insets=await page.$eval('.ldmg__viewport',viewport=>{
    const clip=viewport.getBoundingClientRect();
    return [...viewport.querySelectorAll('.uthumb__tier')].map(el=>{
     const r=el.getBoundingClientRect();
     return {left:r.left-clip.left,top:r.top-clip.top,right:clip.left+viewport.clientWidth-r.right};
    });
   });
   assert.ok(insets.length>0);
   assert.ok(insets.every(({left,top,right})=>Math.min(left,top,right)>=-.5),JSON.stringify(insets));
  };
  await page.click('.result__leader-toggle');await page.waitForSelector('.ldmg--result');
  assert.equal(await page.$('.ldmg__auto'),null);
  assert.deepEqual(await shares(),['23%','14%','13%','9%']);
  await checkDiyPortraits('boss','operators');
  await geometry('boss-1440');
  assert.ok(await fourVisible(), 'all four operators fit on desktop');
  await checkBadges();
  await page.click('.ldmg__rounds button:nth-child(2)');await page.click('.ldmg__modes button:nth-child(2)');
  assert.deepEqual(await shares(),['40%','30%','12%','0%']);
  await checkDiyPortraits('hidden','players');
  await geometry('hidden-players-1440');
  assert.ok(await fourVisible(), 'all four players fit on desktop');
  for(const[width,height]of[[844,390],[390,844],[640,360]]){await page.setViewport({width,height});await geometry(`hidden-players-${width}`);}
  await page.$eval('.ldmg__viewport',v=>{v.scrollTop=v.scrollHeight;});
  assert.ok(await page.$eval('.ldmg__row:last-child',row=>row.getBoundingClientRect().bottom<=row.closest('.ldmg__viewport').getBoundingClientRect().bottom+1),
   'the last player can be scrolled into view on a short screen');
  await page.keyboard.press('Escape');await page.waitForSelector('.ldmg',{hidden:true});
  assert.equal(await page.evaluate(()=>document.activeElement?.matches('.result__leader-toggle')),true);
  await page.setViewport({width:1440,height:900});await settle();
  await page.click('.result__leader-toggle');await page.click('.result__actions [aria-label="作战统计"]');
  await page.waitForSelector('.combat-metrics');assert.equal(await page.$('.ldmg'),null);await page.keyboard.press('Escape');
  await page.click('.result__leader-toggle');await page.click('.ldmg__close');await page.waitForSelector('.ldmg',{hidden:true});
  // Historical route reads the normalized/exportable record and keeps the two-chart selector.
  const record=buildRecord(res,{myId:res.players[0].playerId,version:res.version,now:Date.now()});
  await page.evaluate(records=>{localStorage.setItem('sp.pref.stats',JSON.stringify(records));const s=window.__SP__.store.get();window.__SP__.store.set({match:{...s.match,public:null,result:null}});},{v:STATS_VERSION,records:[record]});
  await page.waitForSelector('.lobby-hub');await page.click('.lobby-hub .stats-entry');await page.waitForSelector('.st-tab[data-tab="history"]');await page.click('.st-tab[data-tab="history"]');
  await page.waitForSelector('.st-table--history tr.is-clickable');await page.click('.st-table--history tr.is-clickable');
  await page.waitForSelector('.st--replay .result__leader-toggle');await page.click('.st--replay .result__leader-toggle');await geometry('history-640');
  assert.deepEqual(await shares(),['23%','14%','13%','9%']);
  await checkBadges();
  await checkDiyPortraits('boss','operators');
  await page.click('.ldmg__rounds button:nth-child(2)');assert.equal(await page.$eval('.ldmg__rounds button:nth-child(2)',e=>e.getAttribute('aria-pressed')),'true');
  await page.evaluate(async()=>{await(await import('/js/ui/lang.js')).switchLang('en');document.documentElement.dataset.text='xl';});
  await page.setViewport({width:640,height:360});await geometry('history-english-xl-640');
  assert.deepEqual(errors,[]);assert.deepEqual(http,[]);
 }finally{writeFileSync(path.join(out,`${engine}-result.json`),JSON.stringify({observations,errors,http},null,2));await browser?.close();await server.close();}
});
