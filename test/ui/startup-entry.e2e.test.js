// Real account and WebSocket entry; the opt-in must persist across new tabs, not just reloads.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync,mkdirSync} from 'node:fs';
import puppeteer from 'puppeteer-core';
import {startServer} from '../../server/index.js';
import {seedReleaseRead} from '../helpers/releaseNotes.js';

const OUT=process.env.SP_E2E_OUT||new URL('../e2e/out/startup-entry/',import.meta.url).pathname;
for(const [engine,executablePath] of [
  ['chrome',process.env.CHROME_PATH||'/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'],
  ['firefox',process.env.FIREFOX_PATH||'/usr/bin/firefox'],
]) test(`${engine}: skip startup screens only on opt-in and with a saved name`,{
  skip:process.env.SP_E2E!=='1'||!existsSync(executablePath),timeout:120000,
},async()=>{
  const srv=await startServer({host:'127.0.0.1',port:0,quiet:true,workers:0,matchWorkers:0,roomWorkers:0,userFile:':memory:',clientBuild:process.env.SP_E2E_BUILD==='1',assetIndex:false,serverConfigFile:false,announcementsFile:null});
  mkdirSync(OUT,{recursive:true});
  let browser;
  const errors=[];
  try {
    browser=await puppeteer.launch({browser:engine,executablePath,headless:true,args:engine==='chrome'?['--no-sandbox','--mute-audio','--no-proxy-server']:['-remote-allow-system-access'],
      env:engine==='firefox'?{...process.env,MOZ_REMOTE_ALLOW_SYSTEM_ACCESS:'1'}:process.env,
      extraPrefsFirefox:{'media.volume_scale':'0.0','network.proxy.type':0,'dom.ipc.processCount':2,'fission.autostart':false}});
    // Keep the browser alive when switching between fresh tabs.
    await browser.newPage();
    const open=async({film=true}={})=>{
      const page=await browser.newPage();
      page.on('pageerror',e=>errors.push(e.message));
      await page.setViewport({width:1536,height:960,deviceScaleFactor:2});
      await seedReleaseRead(page,{film});
      await page.evaluateOnNewDocument(()=>{
        if(window.top!==window||!/^https?:$/.test(location.protocol))return;
        const seen=globalThis.__startupSeen={title:false,film:false,direct:false,decorationsHidden:false,enteredBefore:sessionStorage.getItem('sp.entered')};
        const inspect=node=>{
          if(node.nodeType!==1)return;
          if(node.matches('.title-screen')||node.querySelector('.title-screen'))seen.title=true;
          if(node.matches('.spa-entry')||node.querySelector('.spa-entry'))seen.film=true;
          const boot=node.matches('#boot.is-direct')?node:node.querySelector('#boot.is-direct');
          if(boot){
            seen.direct=true;
            if(boot.isConnected)seen.decorationsHidden||=[...boot.querySelectorAll('.boot__hex,.boot__text')].every(e=>getComputedStyle(e).display==='none');
          }
        };
        new MutationObserver(records=>{
          for(const r of records){
            if(r.type==='attributes')inspect(r.target);
            else for(const n of r.addedNodes)inspect(n);
          }
        }).observe(document,{subtree:true,childList:true,attributes:true,attributeFilter:['class']});
      });
      await page.goto(srv.url,{waitUntil:'domcontentloaded'});
      await page.waitForFunction(()=>!!globalThis.__SP__);
      return page;
    };
    const state=page=>page.evaluate(()=>({
      entered:globalThis.__SP__.store.get().session.entered,
      preference:JSON.parse(localStorage.getItem('sp.pref.settings')||'{}').skipStartup,
      ...globalThis.__startupSeen,
    }));
    const toggle=async(page,on)=>{
      await page.waitForSelector('[data-testid="settings-btn"]',{visible:true});
      await page.click('[data-testid="settings-btn"]');
      await page.waitForSelector('.settings-modal');
      await page.click('[data-settings-tab="interface"]');
      await page.waitForSelector('[data-testid="skip-startup"]',{visible:true});
      assert.equal(await page.$eval('[data-testid="skip-startup"]',e=>e.getAttribute('aria-checked')),String(!on));
      await page.click('[data-testid="skip-startup"]');
      await page.waitForFunction(value=>JSON.parse(localStorage.getItem('sp.pref.settings')||'{}').skipStartup===value,{},on);
      await page.screenshot({path:`${OUT}/${engine}-setting-${on?'on':'off'}.png`});
      await page.keyboard.press('Escape');
      await page.waitForSelector('.settings-modal',{hidden:true});
    };
    // Default first-visit title; suppress the unrelated film only for this setup page.
    let page=await open({film:false});
    await page.waitForSelector('.title-screen');
    assert.equal((await state(page)).entered,false);
    assert.equal((await state(page)).direct,false);
    await toggle(page,true);
    await page.close();

    // Opt-in without a name skips the decoration but cannot invent an identity.
    page=await open();
    await page.waitForSelector('.title-screen');
    await page.evaluate(()=>globalThis.__SP__.entryFilm);
    const unnamed=await state(page);
    assert.equal(unnamed.entered,false);
    assert.equal(unnamed.direct,true);
    assert.equal(unnamed.decorationsHidden,true);
    assert.equal(unnamed.film,false);
    assert.equal(unnamed.enteredBefore,null);
    assert.equal(await page.$eval('.title-login input',e=>e.value),'');
    await page.screenshot({path:`${OUT}/${engine}-name-required.png`});
    await page.type('.title-login input','启动验证');
    await page.click('.title-login .btn--primary');
    await page.waitForSelector('.lobby-hub');
    await page.waitForFunction(()=>globalThis.__SP__.net.status==='online');
    const firstId=await page.evaluate(()=>globalThis.__SP__.store.get().me.playerId);
    await page.close();

    // A genuinely new tab, without the E2E film override or an entered flag.
    page=await open();
    await page.waitForSelector('.lobby-hub');
    await page.waitForFunction(()=>globalThis.__SP__.net.status==='online');
    await page.evaluate(()=>globalThis.__SP__.entryFilm);
    await page.waitForFunction(()=>document.querySelector('[data-testid="version-switch"]')&&!document.querySelector('.verchip__state')&&document.querySelector('.hub-entry'));
    const direct=await state(page);
    assert.deepEqual(direct,{entered:true,preference:true,title:false,film:false,direct:true,decorationsHidden:true,enteredBefore:null});
    assert.equal(await page.evaluate(()=>localStorage.getItem('sp.name')),'启动验证');
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('sp.entered')),'1');
    assert.equal(await page.evaluate(()=>globalThis.__SP__.store.get().me.playerId),firstId);
    assert.equal(await page.$('#boot'),null);
    // Capture the settled home, after its normal in-page card transitions.
    await page.waitForFunction(()=>document.querySelectorAll('.hub-entry-wrap').length===4&&
      [...document.querySelectorAll('.hub-entry-wrap,.hub-center')].every(e=>getComputedStyle(e).opacity==='1'));
    await page.screenshot({path:`${OUT}/${engine}-home.png`});

    // It is also available from the home screen and can be found by its description.
    await page.click('[data-testid="settings-btn"]');
    await page.waitForSelector('.settings-modal');
    await page.type('[data-testid="settings-search"]','开场动画');
    await page.waitForSelector('[data-setting-id="skipStartup"]:not([hidden])');
    assert.equal(await page.$eval('[data-testid="skip-startup"]',e=>e.getAttribute('aria-checked')),'true');
    await page.screenshot({path:`${OUT}/${engine}-home-setting.png`});
    await page.keyboard.press('Escape');
    await page.keyboard.press('Escape');
    await page.waitForSelector('.settings-modal',{hidden:true});

    // An explicit return to the title still works, including the ability to revert the preference.
    await page.click('.lobby-hub .app-back');
    await page.waitForSelector('.title-screen');
    assert.equal((await state(page)).entered,false);
    assert.equal((await state(page)).preference,true);
    await toggle(page,false);
    await page.close();
    page=await open();
    await page.waitForSelector('.title-screen');
    assert.equal((await state(page)).entered,false);
    assert.equal((await state(page)).direct,false);
    assert.equal((await state(page)).preference,false);
    assert.equal(await page.$eval('.title-login input',e=>e.value),'启动验证');
    assert.deepEqual(errors,[]);
  }finally{await browser?.close();await srv.close();}
});
