// Real UI + real sockets: leave a player seat, then spectate the same running match with the same identity.
import {test} from 'node:test';
import assert from 'node:assert/strict';
import {existsSync} from 'node:fs';
import puppeteer from 'puppeteer-core';
import {startServer} from '../../server/index.js';
import {Match} from '../../server/match/Match.js';
import {TestClient} from '../helpers/wsClient.js';
import {Client} from '../e2e/client.mjs';

class BriefingMatch extends Match {
  constructor(opts) { super({...opts,timerScale:10}); }
}

for (const [engine,executablePath] of [['chrome','/run/current-system/sw/bin/google-chrome-stable'],['firefox','/run/current-system/sw/bin/firefox']]) {
  test(`${engine}: return to the previous match as spectator, reload and leave`, {
    skip:process.env.SP_E2E!=='1'||!existsSync(executablePath),timeout:120000,
  },async()=>{
    const srv=await startServer({host:'127.0.0.1',port:0,workers:0,clientBuild:false,userFile:':memory:',announcementsFile:null,assetIndex:false,MatchClass:BriefingMatch,quiet:true});
    const launcher={launch:opts=>puppeteer.launch({...opts,browser:engine,executablePath,
      args:engine==='chrome'?['--no-sandbox','--no-proxy-server','--mute-audio']:[],
      extraPrefsFirefox:{'dom.ipc.processCount':2,'dom.ipc.processCount.webIsolated':1,'dom.ipc.processPrelaunch.enabled':false}})};
    const c=new Client(launcher,srv.url,'returning',{prefix:`return-spectator-${engine}`,w:1366,h:768});
    let host;
    try {
      await c.open();await c.enter('阿米娅');
      host=await TestClient.connect(`ws://127.0.0.1:${srv.port}/ws`);
      await host.hello('凯尔希');
      assert.equal((await host.request({t:'room.create',mode:'coop',difficulty:'NORMAL'})).t,'ok');
      const room=await host.waitFor('room.state');
      await c.click('.hub-entry','加入同盟');
      await c.page.locator('.join-row input').fill(room.code);
      await c.page.keyboard.press('Enter');
      await c.page.waitForSelector('.room-screen');
      await c.click('.room-bar__right button','准备就绪');
      assert.equal((await host.request({t:'room.start'})).t,'ok');
      await c.page.waitForSelector('.brief');
      await c.click('.gtop__exit');
      await c.click('.modal__actions button','放弃模拟');
      await c.page.waitForSelector('.lobby-screen');
      const quitHistory=await c.page.evaluate(()=>localStorage.getItem('sp.pref.stats'));
      assert.ok(quitHistory);
      await c.click('.hub-entry','加入同盟');
      await c.page.locator('.join-row input').fill(room.code);
      await c.click('.join-spectate','观战');
      await c.page.waitForSelector('.brief');
      const state=()=>c.page.evaluate(()=>{
        const s=globalThis.__SP__.store.get();
        return {public:!!s.match.public,private:!!s.match.private,
          spectating:!!s.room?.spectators?.some(p=>p.playerId===s.me.playerId),
          loading:!!document.querySelector('.gload'),
          readyDisabled:document.querySelector('.brief__foot .btn--primary')?.disabled,
          readyLabel:document.querySelector('.brief__foot .btn--primary')?.textContent};
      });
      let snap=await state();
      assert.deepEqual([snap.public,snap.private,snap.spectating,snap.loading],[true,false,true,false]);
      assert.equal(snap.readyDisabled,true);assert.match(snap.readyLabel,/观战中/);
      await c.page.waitForNetworkIdle({idleTime:300});
      await new Promise(resolve=>setTimeout(resolve,1000));
      await c.shot('rejoined');
      await c.page.reload({waitUntil:'domcontentloaded'});
      await c.page.waitForSelector('.brief');
      snap=await state();
      assert.deepEqual([snap.public,snap.private,snap.spectating,snap.loading],[true,false,true,false]);
      await c.page.waitForNetworkIdle({idleTime:300});
      await new Promise(resolve=>setTimeout(resolve,1000));
      await c.shot('reloaded');
      await c.click('.gtop__exit');await c.click('.modal__actions button','离开观战');
      await c.page.waitForSelector('.lobby-screen');
      await host.waitFor('room.state',r=>r.spectators.length===0&&r.inMatch);
      assert.equal(await c.page.evaluate(()=>localStorage.getItem('sp.pref.stats')),quitHistory,
        'watching and leaving again preserve the original quit record');
      assert.deepEqual(c.problems,[]);
    } catch(error) {
      await c.shot('failed').catch(()=>{});throw error;
    } finally {await c.close();await host?.terminate();await srv.close();}
  });
}
