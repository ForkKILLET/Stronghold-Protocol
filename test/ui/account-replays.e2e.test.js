// Local real recorder + SQLite + real playback, isolated headless browsers; never uses a player's Firefox profile.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync,writeFileSync} from 'node:fs';
import {randomUUID} from 'node:crypto';
import puppeteer from 'puppeteer-core';
import {startServer} from '../../server/index.js';
import {makeMatch,legalTileFor} from '../match/harness.js';
import {localFontsOnly} from '../helpers/localFonts.js';
import {seedReleaseRead} from '../helpers/releaseNotes.js';
import {ReplayTimeline} from '../../shared/replays.js';

function recording(cs){
 const h=makeMatch({mode:'coop',humans:2,difficulty:'NORMAL',instant:false,botRehearsal:0});
 h.m.replayMaxBytes=8*1024*1024;h.m.cs=cs;h.m.userMatchId=randomUUID();h.start();h.toPrep(1);
 const ps=h.ps('p_0');ps.name='测试博士 · Replay';ps.funds=100;h.sched.advance(500);
 for(let i=0;i<2;i++){
  const slot=ps.shop.slots.findIndex(s=>s?.kind==='chess'&&!s.sold);
  assert.equal(h.m.handle('p_0',{t:'g.buy',slot}).ok,true);h.sched.advance(500);
  const piece=ps.hand.find(p=>p?.kind==='chess'),tile=legalTileFor(h.m,ps,piece.id);
  assert.equal(h.m.handle('p_0',{t:'g.move',uid:piece.uid,to:{area:'board',row:tile[0],col:tile[1]}}).ok,true);h.sched.advance(500);
 }
 assert.equal(h.m.handle('p_0',{t:'g.refresh'}).ok,true);h.sched.advance(500);
 for(let i=0;i<37;i++){assert.equal(h.m.handle('p_0',{t:'g.freeze'}).ok,true);h.sched.advance(250);}
 h.toPrep(2);h.m.finish({victory:false});const summary=h.ended;h.m.dispose();return summary;
}

for(const [engine,executablePath] of [['chrome',process.env.CHROME_PATH || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],['firefox',process.env.FIREFOX_PATH || '/usr/bin/firefox']]){
 test(`${engine}: full prep timeline, private archive controls, battle replay and mobile geometry`,{
  skip:process.env.SP_E2E!=='1'||!existsSync(executablePath),timeout:240000,
 },async()=>{
  const srv=await startServer({host:'127.0.0.1',port:0,workers:0,userFile:':memory:',quiet:true,announcementsFile:null,clientBuild:process.env.SP_E2E_BUILD==='1',versions:{default:'act2autochess'},serverConfigFile:false});
  const wire=[];srv.wss.on('connection',ws=>ws.on('message',bytes=>{try{const m=JSON.parse(bytes);if(/^(g\.|b\.)/.test(m.t))wire.push(m.t);}catch{}}));
  const out=process.env.SP_REPLAY_SCREENSHOTS?new URL('file://'+process.env.SP_REPLAY_SCREENSHOTS.replace(/\/$/,'')+'/'):new URL('../e2e/out/account-replays/',import.meta.url);mkdirSync(out,{recursive:true});let browser;
  try{
   const summary=recording(srv.content.cs),{replay,...frame}=summary;delete frame.players;
   writeFileSync(new URL('fixture.json',out),JSON.stringify(replay));
   const launch=()=>puppeteer.launch({browser:engine,executablePath,headless:true,args:engine==='chrome'?['--no-sandbox','--no-proxy-server','--mute-audio','--use-angle=swiftshader']:['-remote-allow-system-access'],extraPrefsFirefox:{'media.volume_scale':'0.0','dom.ipc.processCount':2,'fission.autostart':false,'network.proxy.type':0,'webgl.disabled':true}});
   browser=await launch();
   const page=await browser.newPage(),errors=[],intents=[];
   await localFontsOnly(page);await seedReleaseRead(page);
   await page.evaluateOnNewDocument(()=>{if(window.top===window&&/^https?:$/.test(location.protocol)){localStorage.setItem('sp.name','Replay QA');sessionStorage.setItem('sp.entered','1');}});
   page.on('pageerror',e=>errors.push(e.message));

   await page.setViewport({width:1536,height:960,deviceScaleFactor:2,hasTouch:engine==='chrome'});
   await page.goto(srv.url+(engine==='firefox'?'/?render=fallback':''),{waitUntil:'domcontentloaded'});
   await page.waitForFunction(()=>!!localStorage.getItem('sp.pref.doctorProfile'));
   const id=await page.evaluate(()=>JSON.parse(localStorage.getItem('sp.pref.doctorProfile')).id);
   const other=(await srv.users.call('create')).user.id;
   for(const [index,available] of [[2,false],[1,true]])await srv.users.call('record',{id:'older-'+index,endedAt:Date.now()-index*10000,
    mode:summary.modeId,difficulty:summary.difficulty,source:'server',replay:available?replay:undefined,
    rows:[{userId:id,playerId:'p_0',rounds:summary.players[0].roundsPassed,victory:summary.players[0].victory,payload:{...summary.players[0],frame:{...frame,roomMode:'coop',matchId:'older-'+index}}}]});
   await srv.users.call('record',{id:summary.matchId,endedAt:Date.now(),mode:summary.modeId,difficulty:summary.difficulty,source:'server',replay,rows:summary.players.map((p,i)=>({userId:i?other:id,playerId:p.playerId,rounds:p.roundsPassed,victory:p.victory,payload:{...p,frame:{...frame,roomMode:'coop'}}}))});
   await srv.users.call('visibility',{id,visibility:{replays:true}});await srv.users.call('shareReplay',{id,matchId:summary.matchId,shared:true});
   await page.reload({waitUntil:'domcontentloaded'});await page.waitForFunction(()=>JSON.parse(localStorage.getItem('sp.pref.doctorProfile') || 'null')?.visibility?.replays===true);
   await page.waitForSelector('.stats-entry');await page.click('.stats-entry');await page.waitForSelector('.st-tab[data-tab=history]');await page.click('.st-tab[data-tab=history]');
   await page.waitForSelector('.st-history-actions .btn');
   const checkRows=async()=>{
    await page.evaluate(async()=>{await document.fonts.ready;for(const a of document.getAnimations())if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();await new Promise(requestAnimationFrame);await new Promise(requestAnimationFrame);});
    const rows=await page.$$eval('.st-table--history tbody tr',els=>els.map(e=>({height:e.getBoundingClientRect().height,
     state:e.querySelector('.st-replay-status > .icon title')?.textContent || e.querySelector('.st-replay-status').innerText.trim(),buttons:e.querySelectorAll('button').length,
     marks:[...e.querySelectorAll('.st-replay-marks title')].map(t=>t.textContent),
     icons:[...e.querySelectorAll('.st-replay-status svg')].map(icon=>icon.getBoundingClientRect().toJSON())})));
    assert.equal(rows.length,3);assert.deepEqual(rows.map(r=>r.state),['回放','回放','—']);
    assert.ok(rows.every(r=>Math.abs(r.height-rows[0].height)<=1),JSON.stringify(rows));assert.ok(rows.every(r=>r.buttons===1),'only one menu trigger per row');
    for(const {icons} of rows)for(let i=1;i<icons.length;i++)assert.ok(Math.abs(icons[i].left-icons[i-1].right-5)<=1,'replay, pin and public icons have the same 5px gap');
    return rows;
   };
   assert.deepEqual((await checkRows())[0].marks,['公开']);
   await page.screenshot({path:new URL(`${engine}-history.png`,out).pathname});
   await page.click('.st-history-actions button[aria-label="对局操作"]');await page.waitForSelector('.doctor-replay-menu');
   await page.click('.doctor-replay-menu button[aria-pressed=false]');await page.waitForSelector('.doctor-replay-menu button[aria-pressed=true]:not([disabled])');
   assert.ok(await page.$('.doctor-replay-menu'),'pinning updates the open menu without closing it');
   await page.keyboard.press('Escape');await page.waitForSelector('.doctor-replay-menu',{hidden:true});
   assert.deepEqual((await checkRows())[0].marks,['固定','公开']);
   await page.click('.st-history-actions button[aria-label="对局操作"]');await page.waitForSelector('.doctor-replay-menu button[aria-pressed=true]');
   await page.evaluate(async()=>{for(const a of document.getAnimations())if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();await new Promise(requestAnimationFrame);});
   const buttons=await page.$$eval('.doctor-replay-menu > .btn',els=>els.map(e=>{const r=e.getBoundingClientRect();return {left:r.left,right:r.right,height:r.height};}));
   assert.ok(buttons.every(r=>Math.abs(r.left-buttons[0].left)<=1&&Math.abs(r.right-buttons[0].right)<=1&&r.height>=44),'menu buttons have matching edges and tappable height: '+JSON.stringify(buttons));
   await page.screenshot({path:new URL(`${engine}-replay-menu.png`,out).pathname});await page.keyboard.press('Escape');await page.waitForSelector('.doctor-replay-menu',{hidden:true});
   assert.equal(await page.$('.st--replay'),null,'pinning does not open settlement');
   for(const [w,h] of [[844,390],[640,360]]){
    await page.setViewport({width:w,height:h,hasTouch:engine==='chrome'});await checkRows();
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth>innerWidth),false);
    await page.screenshot({path:new URL(`${engine}-history-${w}.png`,out).pathname});
    await page.click('.st-history-actions button');await page.waitForSelector('.doctor-replay-menu');
    await page.evaluate(async()=>{for(const a of document.getAnimations())if(Number.isFinite(a.effect?.getComputedTiming().endTime))a.finish();await new Promise(requestAnimationFrame);});
    assert.equal(await page.$eval('.doctor-replay-menu button:first-child',e=>e.textContent.trim()),'播放回放');
    assert.ok(await page.$$eval('.doctor-replay-menu button',buttons=>buttons.every(button=>button.getBoundingClientRect().height>=44)),'menu buttons retain their 44px height on mobile');
    await page.screenshot({path:new URL(`${engine}-history-menu-${w}.png`,out).pathname});
    await page.keyboard.press('Escape');await page.waitForSelector('.doctor-replay-menu',{hidden:true});
   }
   await page.setViewport({width:1536,height:960,deviceScaleFactor:2,hasTouch:engine==='chrome'});await checkRows();
   wire.length=0;
   await page.click('.st-history-actions button');await page.waitForSelector('.doctor-replay-menu');
   await page.locator('.doctor-replay-menu button:first-child').click();await page.waitForSelector('.st--playback');
   await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.ready==='true',{timeout:30000});
   const seek=async time=>{await page.$eval('.replay-seek input',(e,value)=>{e.value=String(value);e.dispatchEvent(new Event('input',{bubbles:true}));},time);};
   const prep=replay.events.findLast(e=>e.kind==='action'&&e.action==='g.freeze').at;
   const roundActions=new ReplayTimeline(replay).actionsFor(1,'p_0');assert.ok(roundActions.length>12);
   await seek(Math.ceil(prep));await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.mode==='prep');
   await page.waitForSelector('.replay-shop .shopbar.is-frozen');
   const checkShop=async()=>{
    await page.waitForFunction(()=>Number.parseFloat(document.querySelector('.replay-shop')?.style.getPropertyValue('--replay-shop-k'))>0);
    await page.evaluate(()=>new Promise(resolve=>requestAnimationFrame(()=>requestAnimationFrame(resolve))));
    const geometry=await page.evaluate(()=>{
      const field=document.querySelector('.replay-field').getBoundingClientRect(),board=document.querySelector('.replay-board').getBoundingClientRect();
      const dock=document.querySelector('.replay-shop').getBoundingClientRect(),shop=document.querySelector('.replay-shop .shopbar').getBoundingClientRect();
      const time=[...document.querySelectorAll('.replay-actions time')].map(e=>e.getBoundingClientRect().left);
      const text=[...document.querySelectorAll('.replay-actions button > span')].map(e=>e.getBoundingClientRect().left);
      return {field:field.toJSON(),board:board.toJSON(),dock:dock.toJSON(),shop:shop.toJSON(),time,text,renderer:document.querySelector('.replay-canvas').dataset.renderer,inert:document.querySelector('.replay-shop').inert,
        external:!!document.querySelector('.replay-prep,.replay-stock,.replay-roster')};
    });
    assert.equal(geometry.inert,true);assert.equal(geometry.external,false);
    assert.ok(geometry.shop.width>0&&geometry.shop.height>0);
    assert.ok(geometry.shop.left>=geometry.field.left-1&&geometry.shop.right<=geometry.field.right+1,JSON.stringify(geometry));
    assert.ok(geometry.shop.top>=geometry.dock.top-1&&geometry.shop.bottom<=geometry.field.bottom+1,JSON.stringify(geometry));
    if(geometry.renderer==='fallback')assert.ok(geometry.shop.top>=geometry.board.bottom-1,JSON.stringify(geometry));
    assert.ok(geometry.time.every(x=>Math.abs(x-geometry.time[0])<=1));assert.ok(geometry.text.every(x=>Math.abs(x-geometry.text[0])<=1));
    assert.ok(geometry.text[0]>geometry.time[0]);
   };
   await checkShop();
   assert.equal(await page.$('.replay-toolbar'),null);
   assert.equal(await page.$$('.replay-actions li').then(rows=>rows.length),roundActions.length);
   assert.equal(await page.$$eval('.replay-actions li',rows=>rows.findIndex(e=>e.querySelector('[aria-current="step"]'))),roundActions.findLastIndex(a=>a.at<=Math.ceil(prep)));
   const rowSizes=await page.$$eval('.replay-actions button',els=>els.map(e=>e.getBoundingClientRect().height));
   assert.ok(rowSizes.every(h=>h<=34),'compact operations');
   assert.ok(await page.$eval('.replay-action-scroll',e=>e.scrollHeight>e.clientHeight),'full round list scrolls');
   // Open the shared flyout from the recorded teammate avatar; own board is present.
   await page.locator('.team__row[data-pid="p_1"] .team__btn').click();
   await page.waitForSelector('.team__fly-window');
   await page.waitForFunction(()=>document.querySelectorAll('.team__fly-ops .team__fly-opcell').length>=2);
   await page.waitForFunction(()=>{const e=document.querySelector('.team__fly-window');return e&&e.getBoundingClientRect().right<=e.closest('.replay-field').getBoundingClientRect().right+1;});
   await page.screenshot({path:new URL(`${engine}-flyout.png`,out).pathname});
   await page.keyboard.press('Escape');await page.waitForSelector('.team__fly-window',{hidden:true});
   assert.ok(await page.$('.st--playback'),'Escape closes the flyout, not the replay');
   const originalFunds=await page.$eval('.replay-shop .funds__num',e=>e.textContent);
   await page.click('.replay-shop .toolbtn--amber');
   assert.equal(await page.$eval('.replay-shop .funds__num',e=>e.textContent),originalFunds);
   await page.screenshot({path:new URL(`${engine}-prep-desktop.png`,out).pathname});
   await page.locator('.replay-actions li:nth-child(5) button').click();
   await page.waitForFunction(()=>[...document.querySelectorAll('.replay-actions li')].findIndex(e=>e.querySelector('[aria-current="step"]'))===4);
   assert.ok(await page.$('.replay-actions .is-future'));
   await page.waitForSelector('.replay-shop .shopbar:not(.is-frozen)');
   // Round changes navigate the actual timeline, including the pre-game round.
   await page.locator('.replay-round-nav button[aria-label="上一回合"]').click();
   await page.waitForFunction(()=>document.querySelector('.replay-round-nav .game-select')?.innerText.includes('准备阶段'));
   await page.locator('.replay-round-nav button[aria-label="下一回合"]').click();
   await page.waitForFunction(()=>document.querySelector('.replay-round-nav .game-select')?.innerText.includes('第 1 回合'));
   assert.equal(await page.$$('.replay-actions li').then(rows=>rows.length),roundActions.length);
   await seek(roundActions.at(-5).at);
   await page.waitForFunction(()=>document.querySelector('.replay-action-scroll')?.scrollTop>0);
   await page.$eval('.replay-action-scroll',e=>{e.dispatchEvent(new WheelEvent('wheel',{deltaY:-1000,bubbles:true}));e.scrollTop=0;});
   const beforeScroll=await page.$eval('.replay-action-scroll',e=>e.scrollTop);
   await page.locator('.replay-controls .btn--primary').click();
   await new Promise(r=>setTimeout(r,350));
   await page.locator('.replay-controls .btn--primary').click();
   assert.equal(await page.$eval('.replay-action-scroll',e=>e.scrollTop),beforeScroll,'manual scroll suspends automatic follow');
   await seek(Math.ceil(prep));await page.waitForSelector('.replay-shop .shopbar.is-frozen');
   const battle=replay.fields.find(f=>f.kind==='normal');assert.ok(battle.end.time>2);
   await seek(battle.at+2000);
   await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.mode==='battle'&&Number(document.querySelector('.replay-canvas').dataset.gt)>2,{timeout:30000});
   assert.equal(await page.$('.replay-field-status'),null,'actual sim and renderer loaded');
   assert.equal(await page.$('.replay-shop'),null,'combat has no shop HUD');
   await page.screenshot({path:new URL(`${engine}-battle-desktop.png`,out).pathname});
   const paused=await page.$eval('.replay-canvas',e=>Number(e.dataset.gt));
   await new Promise(r=>setTimeout(r,180));assert.equal(await page.$eval('.replay-canvas',e=>Number(e.dataset.gt)),paused);
   await page.click('.replay-controls .btn--primary');await new Promise(r=>setTimeout(r,300));await page.click('.replay-controls .btn--primary');
   assert.ok(await page.$eval('.replay-canvas',(e,old)=>Number(e.dataset.gt)>old,paused));
   // Field navigation changes only the battle, not the operation perspective.
   await page.locator('.replay-field-nav button[aria-label="下一个战场"]').click();
   await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.field==='n:p_1');
   assert.equal(await page.$eval('.replay-intel-head p > span:first-child',e=>e.textContent),'测试博士 · Replay');
   assert.equal(await page.$$('.replay-field-nav button').then(buttons=>buttons.length),2,'only the standard field arrows remain');
   await page.locator('.replay-field-nav button[aria-label="上一个战场"]').click();
   await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.field==='n:p_0');
   await page.locator('.team__row[data-pid="p_1"] .team__btn').click();await page.waitForSelector('.team__fly-window');
   await page.locator('.team__row[data-pid="p_1"] .team__btn').click();
   await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.field==='n:p_1');
   await seek(battle.at+800);await page.waitForFunction(()=>Number(document.querySelector('.replay-canvas')?.dataset.gt)<2);
   await page.locator('.team__row[data-pid="p_0"] .team__btn').click();
   await page.waitForFunction(()=>document.querySelector('.replay-intel-head p > span:first-child')?.textContent==='测试博士 · Replay');
   for(const [w,h] of [[844,390],[740,360]]){
    await page.setViewport({width:w,height:h,hasTouch:engine==='chrome'});await seek(Math.ceil(prep));await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.mode==='prep');
    const geometry=await page.evaluate(()=>{const root=document.querySelector('.st--playback').getBoundingClientRect(),els=[...document.querySelectorAll('.replay-main,.replay-controls')].map(e=>e.getBoundingClientRect().toJSON());return {root:root.toJSON(),els,overflow:document.documentElement.scrollWidth>innerWidth};});
    assert.equal(geometry.overflow,false);for(const r of geometry.els){assert.ok(r.top>=geometry.root.top-1);assert.ok(r.bottom<=geometry.root.bottom+1);assert.ok(r.width>0&&r.height>0);}
    for(let i=1;i<geometry.els.length;i++)assert.ok(geometry.els[i].top>=geometry.els[i-1].bottom-1,'panels do not overlap');
    await checkShop();
    await page.screenshot({path:new URL(`${engine}-prep-${w}.png`,out).pathname});
   }
   await page.keyboard.press('Escape');await page.waitForSelector('.st--playback',{hidden:true});await page.waitForSelector('.st-history-actions');
   await page.click('.st-table--history tbody tr:first-child');await page.waitForSelector('.st--replay .st-replay-play');
   await page.click('.st-replay-play');await page.waitForSelector('.st--playback');
   await page.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.ready==='true',{timeout:30000});
   await page.keyboard.press('Escape');await page.waitForSelector('.st--replay .st-history-menu-trigger');
   // The same recording, reached through its public link without an account.
   const publicId=await page.evaluate(()=>JSON.parse(localStorage.getItem('sp.pref.doctorProfile')).publicId);
   await page.close();
   // Firefox BiDi cannot intercept requests in a secondary user context on this version.
   if(engine==='firefox'){await browser.close();browser=await launch();}
   const context=engine==='firefox'?browser.defaultBrowserContext():await browser.createBrowserContext();
   const visitor=await context.newPage(),requests=[];
   visitor.on('pageerror',e=>errors.push(e.message));visitor.on('request',r=>requests.push(new URL(r.url()).pathname));
   await localFontsOnly(visitor);await seedReleaseRead(visitor);
   await visitor.setViewport({width:1536,height:960,deviceScaleFactor:2});
   await visitor.goto(srv.url+'/?doctor='+publicId+'&replay='+summary.matchId,{waitUntil:'domcontentloaded'});
   await visitor.waitForSelector('.st--playback');
   await visitor.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.ready==='true',{timeout:30000});
   assert.equal(await visitor.$$('.team__row[data-can-watch="true"]').then(rows=>rows.length),1,'only the sharer has a private perspective');
   const seekPublic=at=>visitor.$eval('.replay-seek input',(e,value)=>{e.value=String(value);e.dispatchEvent(new Event('input',{bubbles:true}));},at);
   await seekPublic(Math.ceil(prep));await visitor.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.mode==='prep');
   await visitor.locator('.team__row[data-pid="p_1"] .team__btn').click();await visitor.waitForSelector('.team__fly-window');
   assert.equal(await visitor.$$('.team__fly-unavailable').then(rows=>rows.length),1,'private teammate lineup is unavailable');
   assert.equal(await visitor.$('.team__row[data-pid="p_1"] .team__avatar-action'),null);
   await visitor.screenshot({path:new URL(`${engine}-public-flyout.png`,out).pathname});
   await visitor.locator('.team__row[data-pid="p_1"] .team__btn').click();await visitor.waitForSelector('.team__fly-window',{hidden:true});
   assert.equal(await visitor.$eval('.replay-intel-head p > span:first-child',e=>e.textContent),'测试博士 · Replay');
   await seekPublic(battle.at+2000);await visitor.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.mode==='battle');
   await visitor.locator('.replay-field-nav button[aria-label="下一个战场"]').click();
   await visitor.waitForFunction(()=>document.querySelector('.replay-canvas')?.dataset.field==='n:p_1');
   assert.equal(await visitor.$eval('.replay-intel-head p > span:first-child',e=>e.textContent),'测试博士 · Replay','another combat field never changes the private perspective');
   await visitor.screenshot({path:new URL(`${engine}-public-battle.png`,out).pathname});
   assert.equal(requests.includes('/api/user'),false,'public replay does not create an account');
   await visitor.keyboard.press('Escape');await visitor.waitForSelector('.st--playback',{hidden:true});
   if(engine!=='firefox')await context.close();
   intents.push(...wire);
   assert.deepEqual(intents,[]);assert.deepEqual(errors,[]);
  }finally{await browser?.close();await srv.close();}
 });
}
