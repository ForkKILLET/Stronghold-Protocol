import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { startServer } from '../../server/index.js';
import { ACCOUNT_PREF_KEYS, validAccountPreference } from '../../shared/accountPreferences.js';

test('account preferences are private, independently versioned, recoverable and durable', async () => {
  const dir = await mkdtemp(path.join(os.tmpdir(), 'sp-account-prefs-'));
  const opts = {port:0,workers:0,quiet:true,userFile:path.join(dir,'users.sqlite')};
  let srv;
  const api = async (url, cookie, body) => {
    const res = await fetch(srv.url+url,{method:body?'POST':'GET',headers:{...(cookie?{cookie}:{}),...(body?{'Content-Type':'application/json'}:{})},body:body?JSON.stringify(body):undefined});
    return {status:res.status,cookie:res.headers.get('set-cookie')?.split(';')[0],data:await res.json()};
  };
  try {
    srv = await startServer(opts);
    const a = await api('/api/user'), b = await api('/api/user');
    const id = a.data.user.id, endpoint = '/api/user/preferences';
    assert.equal((await api(endpoint)).status,401);
    assert.deepEqual((await api(endpoint,a.cookie)).data.preferences,{});
    const values = {
      loadout:{v:2,byChar:{char_249_mlyss:{skill:2}},ops:{char_249_mlyss:{potential:3}}},
      ownership:{v:2,notOwnedChars:['char_249_mlyss']},
      skins:{char_249_mlyss:'char_249_mlyss@winter#1'},
      'room.card':{charId:'char_249_mlyss',avatar:''},
      cardCounter:{v:1,favorites:['char_249_mlyss']},
      diy:{v:1,picks:{chess_diy_1:{charId:'char_249_mlyss',skillIndex:1}}},
    };
    for(const [key,value] of Object.entries(values)){
      assert.equal(validAccountPreference(key,value),true);
      assert.equal((await api(endpoint,a.cookie,{userId:id,key,revision:0,value})).data.revision,1);
    }
    assert.equal((await api(endpoint,b.cookie,{userId:id,key:'skins',revision:0,value:{}})).status,409);
    assert.deepEqual((await api(endpoint,b.cookie)).data.preferences,{});
    const stale=await api(endpoint,a.cookie,{userId:id,key:'skins',revision:0,value:{}});
    assert.equal(stale.status,409);assert.deepEqual(stale.data.current,{revision:1,value:values.skins});
    assert.equal((await api(endpoint,a.cookie,{userId:id,key:'skins',revision:1,value:{}})).data.revision,2);
    for(const [key,value] of [['doctorProfile',{}],['loadout',{v:2,byChar:JSON.parse('{"__proto__":{"skill":1}}')}],['cardCounter',{v:1,favorites:[123]}],['diy.act3autochess-v3_1',{}],['room.card',{charId:'https://example.com',avatar:''}]]){
      assert.equal((await api(endpoint,a.cookie,{userId:id,key,revision:0,value})).status,400);
    }
    assert.ok(ACCOUNT_PREF_KEYS.includes('diy.act1autochess'));
    assert.ok(!ACCOUNT_PREF_KEYS.includes('diy.act1autochess-v1_1'));
    assert.ok(validAccountPreference('diy.act1autochess-v1_1', values.diy), 'old clients can still write their patch key');
    assert.equal(ACCOUNT_PREF_KEYS.some(key=>key.includes('act3')),false);
    const {data:{code}}=await api('/api/user/recovery',a.cookie,{});
    const recovered=await api('/api/user/recover',b.cookie,{code});
    await srv.close();srv=await startServer(opts);
    const result=await api(endpoint,recovered.cookie);
    assert.equal(result.data.userId,id);
    assert.deepEqual(result.data.preferences.loadout,{revision:1,value:values.loadout});
    assert.deepEqual(result.data.preferences.skins,{revision:2,value:{}});
    assert.deepEqual(result.data.preferences.diy,{revision:1,value:values.diy});
    assert.equal(Object.keys(result.data.preferences).length,Object.keys(values).length);
  } finally { await srv?.close(); await rm(dir,{recursive:true,force:true}); }
});
