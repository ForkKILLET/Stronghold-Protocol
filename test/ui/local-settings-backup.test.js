import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DEFAULT_SETTINGS } from '../../public/js/ui/gameLogic/settings.js';
import { LOCAL_GROUPS, makeLocalSettingsBackup, parseLocalSettingsBackup, restoreLocalSettings } from '../../public/js/ui/localSettingsBackup.js';

function memory(initial = {}) {
 const values=new Map(Object.entries(initial).map(([k,v])=>['sp.pref.'+k,JSON.stringify(v)]));
 return {getItem:k=>values.get(k)??null,setItem:(k,v)=>values.set(k,v),removeItem:k=>values.delete(k)};
}
test('every device setting is covered once; account and session data never leave the origin',()=>{
 assert.deepEqual(LOCAL_GROUPS.flatMap(g=>g.fields).sort(),Object.keys(DEFAULT_SETTINGS).sort());
 const src=memory({settings:{bgm:.2,muted:true,quality:'low',skipStartup:true},shortcuts:{ready:'KeyB'},'lobby.roomConfig.coop':{pauseMode:'veto'},loadout:{v:2},doctorProfile:{id:'secret'},accountPreferencesSync:{owner:'secret'},stats:{token:'secret'},'room.card':{charId:'secret'}});
 const backup=makeLocalSettingsBackup(src),text=JSON.stringify(backup);
 assert.equal(text.includes('secret'),false);assert.equal(text.includes('loadout.view'),true);
 const parsed=parseLocalSettingsBackup(text);
 const dest=memory({settings:{bgm:.8,quality:'high'},shortcuts:{ready:'KeyZ'},doctorProfile:{id:'other'},'room.card':{charId:'other'},'lobby.roomConfig.coop':{pauseMode:'vote'}});
 restoreLocalSettings(dest,parsed,['audio','lobby']);
 const config=JSON.parse(dest.getItem('sp.pref.settings'));
 assert.equal(config.bgm,.2);assert.equal(config.muted,true);assert.equal(config.quality,'high');assert.equal(config.skipStartup,false);
 assert.equal(JSON.parse(dest.getItem('sp.pref.shortcuts')).ready,'KeyZ');
 assert.equal(JSON.parse(dest.getItem('sp.pref.lobby.roomConfig.coop')).pauseMode,'veto');
 assert.equal(JSON.parse(dest.getItem('sp.pref.doctorProfile')).id,'other');
 restoreLocalSettings(dest,makeLocalSettingsBackup(dest,true),LOCAL_GROUPS.map(g=>g.id));
 assert.deepEqual(JSON.parse(dest.getItem('sp.pref.settings')),DEFAULT_SETTINGS);
 assert.equal(dest.getItem('sp.pref.shortcuts'),null);
 assert.equal(JSON.parse(dest.getItem('sp.pref.room.card')).charId,'other');
});
test('shortcut backups drop the old Space default and preserve explicit bindings',()=>{
 const src=memory({shortcuts:{pause:'Space',ready:'KeyB'}});
 const backup=makeLocalSettingsBackup(src);
 assert.equal(backup.groups.controls.prefs.shortcuts.pause,undefined);
 backup.groups.controls.prefs.shortcuts={pause:'Space',ready:'KeyB'};
 const dst=memory();
 restoreLocalSettings(dst,parseLocalSettingsBackup(JSON.stringify(backup)),['controls']);
 const keys=JSON.parse(dst.getItem('sp.pref.shortcuts'));
 assert.equal(keys.ready,'KeyB');
 assert.equal(keys.pause,undefined);
 assert.equal(keys.togglePause,'');
 for (const shortcut of [{pause:'KeyP'}, {togglePause:'Space'}]) {
  backup.groups.controls.prefs.shortcuts=shortcut;
  restoreLocalSettings(dst,parseLocalSettingsBackup(JSON.stringify(backup)),['controls']);
  assert.equal(JSON.parse(dst.getItem('sp.pref.shortcuts')).togglePause,Object.values(shortcut)[0]);
 }
});
test('malformed, injected and foreign backups are rejected without touching preferences',()=>{
 const valid=makeLocalSettingsBackup(memory());
 for(const bad of [{...valid,v:2},{...valid,kind:'other'},{...valid,groups:{audio:{settings:{bgm:'loud'},prefs:{}}}},{...valid,groups:{audio:{settings:{},prefs:{doctorProfile:{}}}}},{...valid,groups:{interface:{settings:{},prefs:{screenFit:JSON.parse('{"__proto__":{"x":1}}')}}}}])
  assert.throws(()=>parseLocalSettingsBackup(JSON.stringify(bad)));
});
