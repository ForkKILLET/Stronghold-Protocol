// Real browser startup recovery of an abandoned upload and a delayed shared-boss snapshot.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import puppeteer from 'puppeteer-core';
import {startServer} from '../../server/index.js';
import {COMBAT_OUTBOX} from '../../public/js/battle/combatSync.js';
import {HISTORY_KEY} from '../../public/js/battle/combatHistory.js';
const fixture=JSON.parse(fs.readFileSync(new URL('../fixtures/stats-results.json',import.meta.url),'utf8'))['coop4-hard'];
const firefox=process.env.COMBAT_BROWSER==='firefox';
const binary=firefox?process.env.FIREFOX_PATH:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
test('combat upload repairs abandoned queue and delayed boss data; reload does not re-upload saved fields',{
  skip:process.env.SP_E2E!=='1'||!binary||!fs.existsSync(binary),timeout:120000,
},async()=>{
  const srv=await startServer({host:'127.0.0.1',port:0,workers:0,userFile:':memory:',quiet:true,announcementsFile:null,clientBuild:true,assetIndex:false});
  let browser;
  try{
    const {user,token}=await srv.users.call('create'),matchId='combat-repair-test',cs=srv.content.cs;
    await srv.users.call('update',{id:user.id,name:'统计验证',avatarId:null});
    const {players,...frame}=fixture;
    const normal={battleId:'normal',round:13,fieldId:'n:p_0',cs,players:['p_0'],seconds:10};
    const boss={battleId:'boss',round:14,fieldId:'b2',cs,players:['p_0'],seconds:108.367};
    await srv.users.call('record',{id:matchId,endedAt:Date.now(),mode:frame.modeId,difficulty:frame.difficulty,source:'server',
      combat:{v:1,fields:[{...normal,battleId:'13:n:p_0',seconds:null},normal,{...boss,battleId:'14:n:p_0',fieldId:'n:p_0',seconds:null},boss]},
      rows:[{userId:user.id,playerId:'p_0',rounds:14,victory:true,payload:{...players[0],frame:{...frame,matchId,roomMode:'coop'}}}]});
    const record=(field,seconds,damage)=>({...field,seconds,v:1,complete:true,owners:['p_0'],
      rows:[{key:'a',ownerId:'p_0',defId:players[0].lineup[0].id,name:'归档验证',kind:'op',damage,healing:0,types:{phys:damage,arts:0,true:0,elemental:0}}]});
    const saved=record(normal,10,350),late=record(boss,110.2,650);
    assert.equal((await srv.users.call('putCombat',{id:user.id,matchId,record:saved})).ok,true);
    browser=await puppeteer.launch(firefox?{browser:'firefox',executablePath:binary,headless:true,
      args:['--remote-allow-system-access'],extraPrefsFirefox:{'media.volume_scale':'0.0','layout.css.devPixelsPerPx':'2.0','dom.ipc.processCount':2,'dom.ipc.processPrelaunch.enabled':false,'fission.autostart':false}}
      :{executablePath:binary,headless:true,args:['--no-sandbox','--mute-audio','--disable-dev-shm-usage']});
    const page=await browser.newPage(),errors=[],posts=[];
    page.on('pageerror',err=>errors.push(err.message));
    page.on('response',res=>{if(new URL(res.url()).pathname==='/api/user/combat'&&res.request().method()==='POST')posts.push(res.status());});
    await page.browserContext().setCookie({name:'sp_user',value:token,domain:'127.0.0.1',path:'/',httpOnly:true,sameSite:'Strict'});
    await page.setRequestInterception(true);
    page.on('request',r=>{if(new URL(r.url()).hostname==='fonts.googleapis.com')void r.respond({status:200,contentType:'text/css',body:''});else void r.continue();});
    await page.evaluateOnNewDocument((outboxKey,historyKey,outbox,history)=>{
      globalThis.__SP_ENTRY_FILM__='off';
      if(localStorage.getItem('combat-test-seeded'))return;
      localStorage.setItem('combat-test-seeded','1');
      localStorage.setItem('sp.pref.settings',JSON.stringify({muted:true,skipStartup:true}));
      localStorage.setItem(outboxKey,JSON.stringify(outbox));
      localStorage.setItem(historyKey,JSON.stringify(history));
    },COMBAT_OUTBOX,HISTORY_KEY,{v:1,entries:[
      {userId:user.id,matchId:'abandoned',record:saved,at:Date.now()-41*3600000}]},
    {version:1,matchId,matchKey:'test',records:[[saved.battleId,saved],[late.battleId,late]]});
    await page.setViewport({width:1536,height:960,deviceScaleFactor:2});
    await page.goto(srv.url,{waitUntil:'domcontentloaded'});
    try {
      // The previously rejected boss upload has already left the queue; the latest local history fills the gap.
      await page.waitForFunction(async id=>{
        const response=await fetch('/api/user/combat?matchId='+id);
        return response.ok && (await response.json()).combat?.coverage.recorded===2;
      },{timeout:30000,polling:1000},matchId);
      await page.waitForFunction(key=>JSON.parse(localStorage.getItem(key)||'{}').entries?.length===0,{timeout:30000},COMBAT_OUTBOX);
    } catch (error) {
      const diag=await page.evaluate(async(key,wanted)=>{
        const profile=JSON.parse(localStorage.getItem('sp.pref.doctorProfile')||'null');
        return {sameAccount:profile?.id===wanted,boot:!!window.__SP__,queue:JSON.parse(localStorage.getItem(key)||'{}').entries?.map(e=>({matchId:e.matchId,failures:e.failures})),title:document.title};
      },COMBAT_OUTBOX,user.id);
      throw new Error(JSON.stringify({diag,posts,errors}),{cause:error});
    }
    let result=await srv.users.call('combat',{id:user.id,matchId});
    assert.deepEqual(result.combat.coverage,{expected:2,recorded:2,complete:1,missing:0,status:'partial'});
    assert.equal(result.combat.records.find(r=>r.battleId==='boss').seconds,110.2);
    assert.deepEqual(posts,[404,200]);
    await page.reload({waitUntil:'domcontentloaded'});
    await page.waitForFunction(()=>window.__SP__?.store.get().connection.status==='online',{timeout:30000});
    await page.waitForFunction(()=>!document.getElementById('boot')||document.getElementById('boot').classList.contains('is-done'));
    await page.locator('.stats-entry').click();await page.locator('.st-tab[data-tab="history"]').click();await page.waitForSelector('.st-table--history tbody tr');
    await page.locator('.st-table--history tbody tr:first-child').click();await page.waitForSelector('.st--replay .gm__metrics');
    await page.locator('.st--replay .gm__metrics').click();await page.waitForSelector('.combat-metrics__row');
    await page.waitForFunction(()=>document.querySelector('.combat-metrics__note')?.textContent.includes('部分'));
    assert.match(await page.$eval('.combat-metrics__totals b',e=>e.textContent),/650/);
    assert.deepEqual(posts,[404,200],'reloading and viewing history must not resend saved or abandoned records');
    const out=process.env.COMBAT_SHOTS||path.join(os.tmpdir(),'sp-combat-upload');
    fs.mkdirSync(out,{recursive:true});
    await page.evaluate(()=>document.fonts.ready);
    await page.screenshot({path:path.join(out,firefox?'firefox.png':'chrome.png')});
    assert.deepEqual(errors,[]);
  }finally{await browser?.close();await srv.close();}
});
