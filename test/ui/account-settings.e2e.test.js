// Two browser origins, the same account database, and the real settings modal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { existsSync, mkdtempSync, writeFileSync, mkdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import path from 'node:path';
import { makeLocalSettingsBackup } from '../../public/js/ui/localSettingsBackup.js';

const firefox=process.env.SETTINGS_BROWSER==='firefox';
const binary=firefox?process.env.FIREFOX_PATH:process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const enabled=process.env.SP_E2E==='1'&&!!binary&&existsSync(binary);
const out=process.env.SETTINGS_SHOTS||path.join(tmpdir(),'sp-account-settings-shots');

test('account recovery hydrates actual stores across origins; local backup and theme round-trip', {skip:!enabled,timeout:180000}, async()=>{
 const { startServer }=await import('../../server/index.js');
 const puppeteer=(await import('puppeteer-core')).default;
 const srv=await startServer({host:'127.0.0.1',port:0,quiet:true,workers:0,roomWorkers:0,matchWorkers:0,assetIndex:false,userFile:':memory:',announcementsFile:null,clientBuild:false});
 const dir=mkdtempSync(path.join(tmpdir(),'sp-account-settings-'));
 let browser;
 const errors=[];
 mkdirSync(out,{recursive:true});
 try{
  browser=await puppeteer.launch(firefox?{browser:'firefox',executablePath:binary,headless:true,
    extraPrefsFirefox:{'media.volume_scale':'0.0','dom.ipc.processCount':2,'dom.ipc.processPrelaunch.enabled':false,'fission.autostart':false,'layout.css.devPixelsPerPx':'2.0'},args:['--remote-allow-system-access']}
    :{executablePath:binary,headless:true,args:['--no-sandbox','--disable-dev-shm-usage','--mute-audio']});
  const page=await browser.newPage();
  await page.setViewport({width:1536,height:960,deviceScaleFactor:2});
  page.on('pageerror',e=>errors.push(e.message));
  await page.setRequestInterception(true);
  page.on('request',r=>{
   if(new URL(r.url()).hostname==='fonts.googleapis.com')void r.respond({status:200,contentType:'text/css',body:''});
   else void r.continue();
  });
  await page.evaluateOnNewDocument(()=>{
   globalThis.__SP_ENTRY_FILM__='off';
   if(location.hostname==='127.0.0.1'&&!localStorage.getItem('seeded')){
    localStorage.setItem('seeded','1');
    const prefs={loadout:{v:2,byChar:{char_249_mlyss:{skill:2}},ops:{char_249_mlyss:{potential:3}}},ownership:{v:2,notOwnedChars:['char_249_mlyss']},skins:{char_249_mlyss:'char_249_mlyss@winter#1'},'room.card':{charId:'char_249_mlyss',avatar:''},cardCounter:{v:1,favorites:[]},diy:{v:1,picks:{chess_diy_1:{charId:'char_249_mlyss'}}},settings:{bgm:.17,muted:true}};
    for(const [k,v] of Object.entries(prefs))localStorage.setItem('sp.pref.'+k,JSON.stringify(v));
   }
  });
  const post=(url,body)=>page.evaluate(async(url,body)=>{const r=await fetch(url,{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(body)});return {status:r.status,data:await r.json()};},url,body);
  const get=url=>page.evaluate(async url=>(await fetch(url)).json(),url);
  const settled=async()=>{
   await page.waitForSelector('[data-testid="settings-btn"]',{visible:true,timeout:30000});
   await page.waitForFunction(()=>!document.getElementById('boot')||document.getElementById('boot').classList.contains('is-done'),{timeout:30000});
  };
  const pref=key=>page.evaluate(k=>JSON.parse(localStorage.getItem('sp.pref.'+k)),key);
  const openSettings=async()=>{
   await page.$eval('[data-testid="settings-btn"]',e=>e.click());
   await page.waitForSelector('.settings-nav',{visible:true});
   await page.$eval('[data-settings-tab="resources"]',e=>e.click());
   await page.waitForSelector('[data-testid="settings-data-management"]',{visible:true});
   await page.evaluate(()=>document.fonts.ready);
  };
  await page.goto(srv.url+'/',{waitUntil:'domcontentloaded',timeout:60000});
  await settled();
  await page.waitForFunction(async()=>Object.keys((await(await fetch('/api/user/preferences')).json()).preferences||{}).length===6,{polling:1000,timeout:15000});
  const before=await get('/api/user/preferences');
  const recovery=await post('/api/user/recovery',{});
  assert.equal(recovery.status,200);
  const second='http://localhost:'+srv.port;
  await page.goto(second+'/',{waitUntil:'domcontentloaded',timeout:60000});
  await settled();
  assert.notEqual((await get('/api/user')).user.id,before.userId);
  assert.equal((await post('/api/user/recover',{code:recovery.data.code})).status,200);
  await page.reload({waitUntil:'domcontentloaded'});await settled();
  assert.equal((await get('/api/user')).user.id,before.userId);
  assert.deepEqual((await pref('loadout')).byChar,before.preferences.loadout.value.byChar);
  assert.deepEqual(await pref('skins'),before.preferences.skins.value);
  assert.deepEqual(await pref('ownership'),before.preferences.ownership.value);
  assert.deepEqual(await pref('diy'),before.preferences.diy.value);
  assert.equal(await page.evaluate(async()=> (await import('/js/ui/loadoutSync.js')).loadoutStore.get().byChar.char_249_mlyss.skill),2);
  assert.equal(await page.evaluate(async()=> (await import('/js/ui/playerCard.js')).cardStore.get().charId),'char_249_mlyss');
  assert.notEqual((await pref('settings'))?.bgm,.17,'device settings remain independent');
  await openSettings();
  await page.waitForFunction(()=>document.querySelector('[data-testid="account-preference-status"]')?.textContent.includes('已同步'));
  await page.screenshot({path:path.join(out,'management.png')});
  // Capture actual exported file bytes without depending on the browser download directory.
  await page.evaluate(()=>{
   const create=URL.createObjectURL.bind(URL),click=HTMLAnchorElement.prototype.click;
   const files=new Map();URL.createObjectURL=blob=>{const url=create(blob);files.set(url,blob);return url;};
   HTMLAnchorElement.prototype.click=function(){if(this.download&&files.has(this.href)){globalThis.__download=files.get(this.href);return;}return click.call(this);};
  });
  await page.click('[data-testid="local-settings-export"]');
  const exported=await page.evaluate(async()=>JSON.parse(await globalThis.__download.text()));
  assert.equal(exported.kind,'stronghold.local-settings');assert.equal(JSON.stringify(exported).includes('char_249_mlyss'),false);
  const backup=makeLocalSettingsBackup({getItem:()=>null});
  backup.groups.audio.settings.bgm=.21;backup.groups.audio.settings.muted=true;backup.groups.battle.settings.quality='low';
  const file=path.join(dir,'settings.json');writeFileSync(file,JSON.stringify(backup));
  await (await page.$('[data-testid="local-settings-file"]')).uploadFile(file);
  await page.waitForSelector('[data-backup-group="audio"]',{visible:true});
  for(const group of Object.keys(backup.groups).filter(g=>g!=='audio'))await page.$eval('[data-backup-group="'+group+'"]',e=>e.click());
  await page.waitForFunction(()=>!document.querySelector('.settings-backup-dialog')?.getAnimations({subtree:true}).some(a=>a.playState==='running'));
  await page.screenshot({path:path.join(out,'selective-import.png')});
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('[data-testid="local-settings-confirm"]')]);await settled();
  assert.equal((await pref('settings')).bgm,.21);assert.notEqual((await pref('settings')).quality,'low');
  assert.deepEqual(await pref('skins'),before.preferences.skins.value);
  await openSettings();
  await page.click('[data-testid="local-settings-reset"]');await page.waitForSelector('[data-testid="local-settings-confirm"]',{visible:true});
  await page.waitForFunction(()=>!document.querySelector('.settings-backup-dialog')?.getAnimations({subtree:true}).some(a=>a.playState==='running'));
  await page.screenshot({path:path.join(out,'reset.png')});
  await Promise.all([page.waitForNavigation({waitUntil:'domcontentloaded'}),page.click('[data-testid="local-settings-confirm"]')]);await settled();
  assert.equal((await pref('settings')).bgm,.6);assert.deepEqual(await pref('skins'),before.preferences.skins.value);
  const theme=await page.evaluate(async()=>{
   const {importThemeZip,exportThemeZip,deleteTheme,themePack}=await import('/js/uiTheme.js');
   const {BlobReader, BlobWriter, ZipWriter}=await import('/vendor/zip.module.js');
   const writer=new ZipWriter(new BlobWriter('application/zip'),{useWebWorkers:false});
   const canvas=document.createElement('canvas');canvas.width=8;canvas.height=8;
   const ctx=canvas.getContext('2d');ctx.fillStyle='#123456';ctx.fillRect(0,0,8,8);
   const picture=await new Promise(resolve=>canvas.toBlob(resolve,'image/png'));
   await writer.add('preview.png',new BlobReader(picture));
   await writer.add('theme.json',new BlobReader(new Blob([JSON.stringify({spTheme:1,id:'backup-test',name:'Backup Test',thumbnail:'preview.png',colors:{skinLightColor:'#123456'}})])));
   const input=await writer.close();
   const initial=await importThemeZip(input);
   const exported=await exportThemeZip('backup-test');
   await deleteTheme('backup-test');
   const again=await importThemeZip(exported);
   return {initial:initial.ok,again:again.ok,id:again.id,colors:again.report.used.colors,image:!!themePack('backup-test')?.stored?.files['preview.png']};
  });
  assert.deepEqual(theme,{initial:true,again:true,id:'backup-test',colors:['skinLightColor'],image:true});
  // An actual local edit made while offline is retained across a reload and then uploaded.
  await page.evaluate(async()=>{
   const save=globalThis.fetch.bind(globalThis);
   globalThis.fetch=(url,opts)=>String(url).endsWith('/api/user/preferences')&&opts?.method==='POST'
     ? Promise.reject(new Error('test offline')) : save(url,opts);
   const {setPlayerCard}=await import('/js/ui/playerCard.js');setPlayerCard({charId:'char_002_amiya'});
  });
  await page.waitForFunction(async()=> (await import('/js/ui/accountPreferences.js')).accountPreferenceStatus.get().status==='offline');
  assert.equal((await pref('accountPreferencesSync')).dirty['room.card'],1);
  await page.reload({waitUntil:'domcontentloaded'});await settled();
  await page.waitForFunction(async()=> (await(await fetch('/api/user/preferences')).json()).preferences?.['room.card']?.revision===2,{polling:1000});
  assert.equal((await get('/api/user/preferences')).preferences['room.card'].value.charId,'char_002_amiya');
  await page.goto(srv.url+'/',{waitUntil:'domcontentloaded'});await settled();
  assert.equal(await page.evaluate(async()=> (await import('/js/ui/playerCard.js')).cardStore.get().charId),'char_002_amiya');
  assert.equal((await pref('settings')).bgm,.17);
  assert.equal((await get('/api/user/preferences')).preferences.loadout.revision,1);
  assert.deepEqual(errors,[]);
 }finally{await browser?.close();await srv.close();rmSync(dir,{recursive:true,force:true});}
});
