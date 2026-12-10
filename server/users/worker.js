import {validAccountPreference, ACCOUNT_PREF_MAX} from '../../shared/accountPreferences.js';
import {installReplays} from './replays.js';
import {installCombat} from './combat.js';
import {installAdminUsers} from './admin.js';
import {installAnalytics} from './analytics.js';
import {installPublicProfiles,PUBLIC_PROFILE_SCHEMA_VERSION} from './publicProfiles.js';
import {publicReplay} from '../replays/public.js';
import {gzipSync} from 'node:zlib';
import {achievementStats} from '../../shared/achievementStats.js';
import { VERSIONS, DEFAULT_VERSION } from '../../shared/versions.js';
import {aggregateStats,accountRecord,strategyClearCounts,inheritedStrategyProgress} from '../../shared/userStats.js';
// The SQLite connection lives off the game/network event loop. Only newly issued credentials are returned; existing credentials are stored as hashes.
import {parentPort,workerData} from 'node:worker_threads';
import {DatabaseSync} from 'node:sqlite';
import {randomBytes,randomUUID,createHash} from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
const hash=s=>createHash('sha256').update(s).digest('hex');
const secret=()=>randomBytes(32).toString('base64url');
if(workerData.file!==':memory:')fs.mkdirSync(path.dirname(workerData.file),{recursive:true,mode:0o700});
const db=new DatabaseSync(workerData.file);
if(workerData.file!==':memory:')fs.chmodSync(workerData.file,0o600);
db.exec('PRAGMA foreign_keys=ON; PRAGMA journal_mode=WAL; PRAGMA synchronous=FULL; PRAGMA busy_timeout=1000;');
const version=db.prepare('PRAGMA user_version').get().user_version;
if(version>1)throw new Error('User database is newer than this server');
if(version===0)db.exec(`BEGIN;
 CREATE TABLE users(id TEXT PRIMARY KEY,name TEXT NOT NULL DEFAULT '',avatar_id TEXT,created_at INTEGER NOT NULL);
 CREATE TABLE credentials(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL REFERENCES users(id));
 CREATE TABLE recovery(hash TEXT PRIMARY KEY,user_id TEXT NOT NULL UNIQUE REFERENCES users(id));
 CREATE TABLE games(id TEXT PRIMARY KEY,ended_at INTEGER NOT NULL,mode TEXT,difficulty TEXT,source TEXT NOT NULL);
 CREATE TABLE results(game_id TEXT NOT NULL REFERENCES games(id),user_id TEXT NOT NULL REFERENCES users(id),player_id TEXT NOT NULL,victory INTEGER NOT NULL,rounds INTEGER NOT NULL,payload TEXT NOT NULL,PRIMARY KEY(game_id,user_id));
 CREATE INDEX results_user ON results(user_id,game_id);
 PRAGMA user_version=1; COMMIT;`);
// Keep the account/replay schemas; make a consistent backup before each public-profile migration.
const publicVersion=db.prepare("SELECT 1 FROM sqlite_master WHERE name='public_profile_schema'").get()
 ? db.prepare('SELECT version FROM public_profile_schema WHERE id=1').get()?.version ?? 0 : 0;
if(version===1 && workerData.file!==':memory:' && publicVersion<PUBLIC_PROFILE_SCHEMA_VERSION){
 const directory=path.join(path.dirname(workerData.file),'backups');fs.mkdirSync(directory,{recursive:true,mode:0o700});
 const target=path.join(directory,'users-before-public-v'+PUBLIC_PROFILE_SCHEMA_VERSION+'-'+Date.now()+'.sqlite');db.prepare('VACUUM INTO ?').run(target);fs.chmodSync(target,0o600);
}
const replays=installReplays(db,workerData.replays);
const publicProfiles=installPublicProfiles(db);
const combat=installCombat(db);
const adminUsers=installAdminUsers(db);
const analytics=installAnalytics(db);
db.exec(`CREATE TABLE IF NOT EXISTS account_preferences(
 user_id TEXT NOT NULL REFERENCES users(id), key TEXT NOT NULL, revision INTEGER NOT NULL,
 value TEXT NOT NULL, PRIMARY KEY(user_id,key));`);
const q=sql=>db.prepare(sql);
const profile=id=>{const user=q('SELECT id,name,avatar_id AS avatarId,created_at AS createdAt FROM users WHERE id=?').get(id);return user?{...user,...publicProfiles.ensure(id)}:null;};
function transaction(fn){db.exec('BEGIN IMMEDIATE');try{const result=fn();db.exec('COMMIT');return result;}catch(e){db.exec('ROLLBACK');throw e;}}
function credential(userId){const token=secret();q('INSERT INTO credentials(hash,user_id) VALUES(?,?)').run(hash(token),userId);return token;}
function recoveryCode(id){const code='SP-'+secret();q('DELETE FROM recovery WHERE user_id=?').run(id);q('INSERT INTO recovery(hash,user_id) VALUES(?,?)').run(hash(code),id);return {code};}
const methods={
 preferences({id}){
  const rows=q('SELECT key,revision,value FROM account_preferences WHERE user_id=?').all(id);
  return {userId:id,preferences:Object.fromEntries(rows.map(r=>[r.key,{revision:r.revision,value:JSON.parse(r.value)}]))};
 },
 putPreference({id,key,revision,value}){
  if(!Number.isSafeInteger(revision)||revision<0||!validAccountPreference(key,value))return {error:'PREFERENCE'};
  const encoded=JSON.stringify(value);
  if(Buffer.byteLength(encoded)>ACCOUNT_PREF_MAX)return {error:'PREFERENCE_SIZE'};
  return transaction(()=>{
   const old=q('SELECT revision,value FROM account_preferences WHERE user_id=? AND key=?').get(id,key);
   const current=old?{revision:old.revision,value:JSON.parse(old.value)}:null;
   if((old?.revision||0)!==revision)return {error:'PREFERENCE_CONFLICT',current};
   if(old?.value===encoded)return {revision,value};
   const next=revision+1;
   q('INSERT INTO account_preferences(user_id,key,revision,value) VALUES(?,?,?,?) ON CONFLICT(user_id,key) DO UPDATE SET revision=excluded.revision,value=excluded.value').run(id,key,next,encoded);
   return {revision:next,value};
  });
 },
 activity(args){return analytics.activity(args);},
 adminAnalytics(args){return analytics.report(args);},
 adminPlayers(args){return adminUsers.list(args);},
 adminRecovery({publicId,name}){return transaction(()=>{
  const user=publicProfiles.find(publicId);
  if(!user)return {error:'NOT_FOUND'};
  if(user.name!==name)return {error:'CONFLICT'};
  return {...recoveryCode(user.id),doctor:{publicId:user.publicId,name:user.name}};
 });},
 authenticate({token}){if(typeof token!=='string'||token.length!==43)return null;const row=q('SELECT user_id FROM credentials WHERE hash=?').get(hash(token));return row?profile(row.user_id):null;},
 create(){return transaction(()=>{const id=randomUUID();q('INSERT INTO users(id,created_at) VALUES(?,?)').run(id,Date.now());return {user:profile(id),token:credential(id)};});},
 profile({id}){return profile(id);},
 rename({id,name}){q('UPDATE users SET name=? WHERE id=? AND name<>?').run(name,id,name);return true;},
 update({id,name,avatarId}){q('UPDATE users SET name=?,avatar_id=? WHERE id=?').run(name,avatarId,id);return profile(id);},
 recovery({id}){return transaction(()=>recoveryCode(id));},
 recover({code}){return transaction(()=>{const row=q('SELECT user_id FROM recovery WHERE hash=?').get(hash(code));if(!row)return null;q('DELETE FROM recovery WHERE hash=?').run(hash(code));return {user:profile(row.user_id),token:credential(row.user_id)};});},
 record({id,endedAt,mode,difficulty,source,rows,replay,combat:manifest}){return transaction(()=>{
  const fresh=Number(q('INSERT OR IGNORE INTO games(id,ended_at,mode,difficulty,source) VALUES(?,?,?,?,?)').run(id,endedAt,mode,difficulty,source).changes);
  let inserted=0;
  for(const row of rows){if(!profile(row.userId))continue;inserted+=Number(q('INSERT OR IGNORE INTO results(game_id,user_id,player_id,victory,rounds,payload) VALUES(?,?,?,?,?,?)').run(id,row.userId,row.playerId,row.victory?1:0,row.rounds,JSON.stringify(row.payload)).changes);}
  if(fresh)replays.record(id,rows,replay);
  combat.record(id,rows,manifest);
  return {inserted};
 });},
 stats({id,before=null,modded=false}){
  const summary=q('SELECT count(*) AS matches,coalesce(sum(victory),0) AS wins,coalesce(max(rounds),0) AS bestRound FROM results WHERE user_id=?').get(id);
  const all=q('SELECT g.id,g.ended_at AS endedAt,g.mode,g.difficulty,g.source,r.player_id AS playerId,r.victory,r.rounds,r.payload FROM results r JOIN games g ON g.id=r.game_id WHERE r.user_id=? ORDER BY g.rowid DESC').all(id);
  const records=all.map(r=>accountRecord({...r,victory:!!r.victory,payload:JSON.parse(r.payload)}));
  const aggregate=aggregateStats(records,{modded});
  const hidden=new Set(workerData.hiddenBonds || []);
  const achievements=achievementStats(modded?records:records.filter(r=>!r.content),{hiddenLayers:id=>hidden.has(id),modded});
  achievements.achievements=achievements.achievements.map(({value:_value,...a})=>a);
  aggregate.missingFrame=all.some(r=>!JSON.parse(r.payload).frame);
  const byVersion=Object.fromEntries(VERSIONS.map(v=>{
   const subset=records.filter(r=>(r.version || DEFAULT_VERSION)===v.id);
   const hidden=new Set(workerData.hiddenBondsByVersion?.[v.id] || workerData.hiddenBonds || []);
   const achievements=achievementStats(subset,{hiddenLayers:id=>hidden.has(id),modded});
   achievements.achievements=achievements.achievements.map(({value:_value,...a})=>a);
   return [v.id,{aggregate:aggregateStats(subset,{modded}),achievements,
    strategyClears:strategyClearCounts(modded?subset:subset.filter(r=>!r.content))}];
  }));
  const rows=q(`SELECT g.id,g.ended_at AS endedAt,g.mode,g.difficulty,g.source,r.player_id AS playerId,r.victory,r.rounds,r.payload FROM results r JOIN games g ON g.id=r.game_id WHERE r.user_id=? AND (? IS NULL OR g.rowid<?) ORDER BY g.rowid DESC LIMIT 51`).all(id,before,before);
  const hasMore=rows.length>50;rows.length=Math.min(rows.length,50);
  const last=rows[rows.length-1];const next=hasMore&&last?q('SELECT rowid FROM games WHERE id=?').get(last.id).rowid:null;
  const strategyProgress=inheritedStrategyProgress(Object.values(byVersion));
  return {userId:id,replays:replays.status(id),summary,aggregate,achievements,byVersion,strategyProgress,...(before===null?{matchIds:all.map(r=>r.id)}:{}),records:rows.map(r=>({...r,replay:replays.entry(id,r.id),victory:!!r.victory,payload:JSON.parse(r.payload)})),next};
 },
 replay(args){return replays.get(args);},
 combat(args){return combat.get(args);},
 putCombat(args){return transaction(()=>combat.put(args));},
 replayBody(args){return replays.body(args);},
 pinReplay(args){return replays.pin(args);},
 visibility({id,visibility}){const result=publicProfiles.update(id,visibility);return result.error?result:{user:profile(id)};},
 shareReplay({id,matchId,shared}){const result=publicProfiles.share(id,matchId,shared);return result.error?result:{replay:replays.entry(id,matchId),replays:replays.status(id)};},
 publicDoctor({publicId,before=null,modded=false,section='history',version=DEFAULT_VERSION}){
  const user=publicProfiles.find(publicId);if(!user)return {error:'DOCTOR_NOT_FOUND'};
  const {id,name,avatarId,visibility}=user,result={doctor:{publicId,name,avatarId},visibility};
  if(visibility.trophies||visibility.achievements||visibility.statistics){
   const stats=methods.stats({id,modded});
   const scoped=stats.byVersion[version] || stats.byVersion[DEFAULT_VERSION];
   if(visibility.trophies)result.trophies=stats.aggregate.trophies;
   if(visibility.statistics)result.aggregate=Object.fromEntries(['total','count','excluded','modded','wins','rounds','duration','hidden','byDifficulty','byMode','titles','bands','sums','bonds','maxima','missingFrame'].map(key=>[key,scoped.aggregate[key]]));
   if(visibility.achievements)result.achievements=scoped.achievements.achievements.filter(a=>visibility.trophies||a.group!=='trophy');
  }
  const replayList=section==='replays';
  if(replayList?visibility.replays:visibility.history){
   const rows=q(`SELECT g.id,g.rowid AS cursor,g.ended_at AS endedAt,g.mode,g.difficulty,r.victory,r.rounds,r.payload FROM results r JOIN games g ON g.id=r.game_id
    WHERE r.user_id=? AND (? IS NULL OR g.rowid<?) ${replayList?'AND EXISTS(SELECT 1 FROM public_replays p WHERE p.user_id=r.user_id AND p.game_id=g.id)':''}
    ORDER BY g.rowid DESC LIMIT 51`).all(id,before,before);
   result.next=rows.length>50?rows[49].cursor:null;
   result.records=rows.slice(0,50).map(row=>{const payload=JSON.parse(row.payload);return {matchId:row.id,t:row.endedAt,roomMode:payload.frame?.roomMode || row.mode,difficulty:row.difficulty,
    victory:!!row.victory,rounds:row.rounds,version:payload.frame?.version || null,bandId:payload.bandId || null,modded:!!payload.frame?.content,
    replay:visibility.replays&&publicProfiles.shared(id,row.id)};});
  }
  return result;
 },
 publicReplay({publicId,matchId}){
  const user=publicProfiles.find(publicId);
  if(!user?.visibility.replays||!publicProfiles.shared(user.id,matchId))return {error:'REPLAY_NOT_FOUND'};
  const result=replays.get({id:user.id,matchId});if(result.error)return result;
  const owner=q('SELECT player_id FROM results WHERE user_id=? AND game_id=?').get(user.id,matchId);
  return {replay:publicReplay(result.replay,owner.player_id)};
 },
 publicReplayBody(args){const result=methods.publicReplay(args);if(result.error)return result;const text=JSON.stringify(result);return {version:result.replay.version,body:args.gzip?gzipSync(text):Buffer.from(text)};},
 backup({directory}){
  fs.mkdirSync(directory,{recursive:true,mode:0o700});const target=path.join(directory,'users-'+Date.now()+'.sqlite');
  db.prepare('VACUUM INTO ?').run(target);fs.chmodSync(target,0o600);
  const files=fs.readdirSync(directory).filter(x=>/^users-\d+\.sqlite$/.test(x)).sort();
  for(const old of files.slice(0,-7))fs.unlinkSync(path.join(directory,old));return {ok:true};
 },
 close(){db.close();return true;}
};
parentPort.on('message',({id,method,args})=>{try{if(!Object.hasOwn(methods,method))throw new Error('Unknown operation');parentPort.postMessage({id,result:methods[method](args||{})});}catch{parentPort.postMessage({id,error:'User storage operation failed'});}});
parentPort.postMessage({ready:true});
