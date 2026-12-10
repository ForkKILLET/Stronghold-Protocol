import {ACCOUNT_PREF_MAX} from '../../shared/accountPreferences.js';
import {acceptsGzip} from '../http/files.js';
import {sendJson} from '../http/common.js';
import {sanitizeName,clientAddress,limitKeyOf,isLocalIp} from '../net.js';
import {normalizeDoctorId,validVisibility} from '../../shared/publicProfiles.js';
import {DEFAULT_VERSION,versionById} from '../../shared/versions.js';
export const USER_COOKIE='sp_user';
export function userToken(req){const values=String(req.headers.cookie||'').split(';').map(v=>v.trim()).filter(v=>v.startsWith(USER_COOKIE+'='));return values.length===1?values[0].slice(USER_COOKIE.length+1):null;}
export function sameOrigin(req){
 if(req.headers['sec-fetch-site']==='cross-site')return false;
 try{return !req.headers.origin || new URL(req.headers.origin).host===req.headers.host;}catch{return false;}
}
export function createUserApi({users,registry,lobby,data,content,versions=null,moderation,trustProxy,log,network}){
 const limits=new Map();
 const replayContent=result=>versions?versions.csOf(result.version || DEFAULT_VERSION):content?.cs;
 const json=(req,res,status,data)=>{res.setHeader('Cache-Control','no-store');sendJson(req,res,status,data);};
 const cookie=(req,res,token)=>{
  // TLS flag is emitted for direct TLS or the configured trusted proxy's https request.
  const secure=!!req.socket.encrypted || ((trustProxy===true || (trustProxy==='auto' && isLocalIp(req.socket.remoteAddress))) && req.headers['x-forwarded-proto']==='https');
  res.setHeader('Set-Cookie',`${USER_COOKIE}=${token}; Path=/; HttpOnly; SameSite=Strict; Max-Age=31536000${secure?'; Secure':''}`);
 };
 function allowed(req,kind){
  const now=Date.now();const key=kind+':'+limitKeyOf(clientAddress(req,trustProxy));
  if(limits.size>4096){for(const [k,v] of limits)if(v.until<now)limits.delete(k);if(limits.size>4096)return false;}
  let v=limits.get(key);if(!v||v.until<now){v={until:now+60000,count:0};limits.set(key,v);}
  return ++v.count<=(kind==='recover'?8:60);
 }
 async function body(req,maxBytes=8192){
  if(!/^application\/json(?:\s*;|$)/i.test(String(req.headers['content-type']||'')))throw Object.assign(new Error(),{status:415});
  let size=0;const chunks=[];for await(const chunk of req){size+=chunk.length;if(size>maxBytes)throw Object.assign(new Error(),{status:413});chunks.push(chunk);}
  try{const value=JSON.parse(Buffer.concat(chunks));if(!value||typeof value!=='object'||Array.isArray(value))throw new Error();return value;}catch{throw Object.assign(new Error(),{status:400});}
 }
 function active(id){return [...registry.all()].some(s=>s.userId===id&&lobby.activeMatchOf(s)?.match&&!lobby.activeMatchOf(s)?.ended);}
 return async(req,res,pathname)=>{
  if(!pathname.startsWith('/api/user')&&!pathname.startsWith('/api/doctors/'))return false;
  if(!users){json(req,res,503,{error:'USER_STORAGE_DISABLED'});return true;}
  if(!sameOrigin(req)){json(req,res,403,{error:'ORIGIN'});return true;}
  if(!allowed(req,pathname==='/api/user/recover'?'recover':'user')){json(req,res,429,{error:'RATE'});return true;}
  try{
   if(pathname.startsWith('/api/doctors/')){
    if(req.method!=='GET'){json(req,res,405,{error:'METHOD'});return true;}
    const parts=pathname.split('/'),publicId=normalizeDoctorId(parts[3]);
    if(!publicId||parts.length>5||(parts[4]&&parts[4]!=='replay')){json(req,res,404,{error:'DOCTOR_NOT_FOUND'});return true;}
    const params=new URL(req.url,'http://local').searchParams;
    if(parts[4]==='replay'){
     const matchId=params.get('matchId');
     if(!/^[A-Za-z0-9_-]{1,160}$/.test(matchId||'')){json(req,res,400,{error:'MATCH_ID'});return true;}
     const gzip=acceptsGzip(req.headers['accept-encoding']);
     const result=await users.call('publicReplayBody',{publicId,matchId,gzip});
     if(result.error){json(req,res,404,result);return true;}
     const cs=replayContent(result);
     res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':result.body.byteLength,'Vary':'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{}),...(cs?{'X-SP-Replay-Content':cs}:{})});
     res.end(result.body);return true;
    }
    const cursor=params.get('before'),before=cursor===null?null:Number(cursor),section=params.get('section')||'history';
    const version=params.get('version') || DEFAULT_VERSION;
    if(!versionById(version)){json(req,res,400,{error:'VERSION'});return true;}
    if((before!==null&&(!Number.isSafeInteger(before)||before<1))||!['history','replays'].includes(section)){json(req,res,400,{error:'CURSOR'});return true;}
    const result=await users.call('publicDoctor',{publicId,before,section,version,modded:params.get('modded')==='1'});
    json(req,res,result.error?404:200,result.error?result:{...result,versions:versions?.welcome()||null});return true;
   }
   const token=userToken(req);let user=token?await users.call('authenticate',{token}):null;
   if(pathname==='/api/user'&&req.method==='GET'){
    if(!user){const created=await users.call('create');user=created.user;cookie(req,res,created.token);}else cookie(req,res,token);
    json(req,res,200,{user});return true;
   }
   if(!user){json(req,res,401,{error:'AUTH'});return true;}
   if(pathname==='/api/user/preferences'){
    if(req.method==='GET'){json(req,res,200,await users.call('preferences',{id:user.id}));return true;}
    if(req.method==='POST'){
     const input=await body(req,ACCOUNT_PREF_MAX+1024);
     if(input.userId!==user.id){json(req,res,409,{error:'PREFERENCE_ACCOUNT'});return true;}
     const result=await users.call('putPreference',{id:user.id,key:input.key,revision:input.revision,value:input.value});
     json(req,res,result.error==='PREFERENCE_CONFLICT'?409:result.error==='PREFERENCE_SIZE'?413:result.error?400:200,result);return true;
    }
    json(req,res,405,{error:'METHOD'});return true;
   }
   if(pathname==='/api/user/combat'){
    if(req.method==='GET'){
     const params=new URL(req.url,'http://local').searchParams,matchId=params.get('matchId');
     if(!/^[A-Za-z0-9_-]{1,160}$/.test(matchId||'')){json(req,res,400,{error:'MATCH_ID'});return true;}
     const result=await users.call('combat',{id:user.id,matchId});
     // A background cache probe is expected to miss for an unfinished or abandoned match.
     if(result.error==='COMBAT_NOT_FOUND' && params.get('probe')==='1'){json(req,res,200,{combat:null});return true;}
     json(req,res,result.error?404:200,result);return true;
    }
    if(req.method==='POST'){
     const input=await body(req,66000);
     // Another tab can switch the account cookie before this tab's queued upload runs.
     if(input.userId!==undefined && input.userId!==user.id){json(req,res,409,{error:'COMBAT_ACCOUNT'});return true;}
     if(!/^[A-Za-z0-9_-]{1,160}$/.test(input.matchId||'')){json(req,res,400,{error:'MATCH_ID'});return true;}
     const result=await users.call('putCombat',{id:user.id,matchId:input.matchId,record:input.record});
     if(result.error==='COMBAT_NOT_FOUND' && lobby.combatSettlementPending(user.id,input.matchId)){
      json(req,res,202,{pending:true});return true;
     }
     json(req,res,result.error==='COMBAT_NOT_FOUND'?404:result.error==='COMBAT_SIZE'?413:result.error?400:200,result);return true;
    }
    json(req,res,405,{error:'METHOD'});return true;
   }
   if(pathname==='/api/user/stats'&&req.method==='GET'){
    const cursor=new URL(req.url,'http://local').searchParams.get('before');
    const before=cursor==null?null:Number(cursor);if(before!=null&&(!Number.isSafeInteger(before)||before<1)){json(req,res,400,{error:'CURSOR'});return true;}
    json(req,res,200,await users.call('stats',{id:user.id,before,modded:new URL(req.url,'http://local').searchParams.get('modded')==='1'}));return true;
   }
   if(pathname==='/api/user/replay'&&req.method==='GET'){
    const matchId=new URL(req.url,'http://local').searchParams.get('matchId');
    if(typeof matchId!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(matchId)){json(req,res,400,{error:'MATCH_ID'});return true;}
    const gzip=acceptsGzip(req.headers['accept-encoding']);
    const result=await users.call('replayBody',{id:user.id,matchId,gzip});
    if(result.error){json(req,res,404,result);return true;}
    const cs=replayContent(result);
    res.writeHead(200,{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','Content-Length':result.body.byteLength,'Vary':'Accept-Encoding',...(gzip?{'Content-Encoding':'gzip'}:{}),...(cs?{'X-SP-Replay-Content':cs}:{})});
    res.end(result.body);return true;
   }
   if(req.method!=='POST'){json(req,res,405,{error:'METHOD'});return true;}
   const input=await body(req);
   if(pathname==='/api/user/visibility'){
    if(!validVisibility(input.visibility)){json(req,res,400,{error:'VISIBILITY'});return true;}
    const result=await users.call('visibility',{id:user.id,visibility:input.visibility});
    json(req,res,result.error?400:200,result);return true;
   }
   if(pathname==='/api/user/replay/share'){
    if(typeof input.matchId!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(input.matchId)||typeof input.shared!=='boolean'){json(req,res,400,{error:'REPLAY_INPUT'});return true;}
    const result=await users.call('shareReplay',{id:user.id,matchId:input.matchId,shared:input.shared});
    json(req,res,result.error?404:200,result);return true;
   }
   if(pathname==='/api/user/replay/pin'){
    if(typeof input.matchId!=='string'||!/^[A-Za-z0-9_-]{1,160}$/.test(input.matchId)||typeof input.pinned!=='boolean'){json(req,res,400,{error:'REPLAY_INPUT'});return true;}
    const result=await users.call('pinReplay',{id:user.id,matchId:input.matchId,pinned:input.pinned});
    json(req,res,result.error==='REPLAY_NOT_FOUND'?404:result.error?409:200,result);return true;
   }
   if(pathname==='/api/user/profile' || pathname==='/api/user/name'){
    const name=sanitizeName(input.name);const avatarId=pathname==='/api/user/name'?user.avatarId:input.avatarId;
    if(!name || (pathname==='/api/user/profile' && !(avatarId===null || (typeof avatarId==='string' && Object.hasOwn(data['profile-avatars']?.avatars||{},avatarId))))){json(req,res,400,{error:'PROFILE'});return true;}
    if(moderation){const verdict=await moderation.check(name,limitKeyOf(clientAddress(req,trustProxy)));if(verdict?.allowed!==true&&verdict?.code==='NAME_REJECTED'){json(req,res,400,{error:'NAME_REJECTED'});return true;}}
    if(pathname==='/api/user/name'){await users.call('rename',{id:user.id,name});user=await users.call('profile',{id:user.id});}
    else user=await users.call('update',{id:user.id,name,avatarId});
    for(const connection of network.conns.values())if(connection.userProfile?.id===user.id)connection.userProfile=user;
    for(const session of registry.all())if(session.userId===user.id){
     session.name=name;session.avatarId=avatarId;
     const room=lobby.roomOf(session);const seat=room?.seatOf(session.playerId)||room?.spectatorOf(session.playerId);
     if(seat){seat.avatarId=avatarId;if(!room.match)seat.name=name;lobby.broadcastState(room);}
    }
    json(req,res,200,{user});return true;
   }
   if(pathname==='/api/user/recovery'){
    json(req,res,200,await users.call('recovery',{id:user.id}));return true;
   }
   if(pathname==='/api/user/recover'){
    if(active(user.id)){json(req,res,409,{error:'ACTIVE_MATCH'});return true;}
    if(typeof input.code!=='string'||!/^SP-[A-Za-z0-9_-]{43}$/.test(input.code.trim())){json(req,res,400,{error:'RECOVERY_CODE'});return true;}
    const recovered=await users.call('recover',{code:input.code.trim()});
    if(!recovered){json(req,res,400,{error:'RECOVERY_CODE'});return true;}
    cookie(req,res,recovered.token);json(req,res,200,{user:recovered.user});return true;
   }
   json(req,res,404,{error:'NOT_FOUND'});return true;
  }catch(e){if(!e.status)log.warn?.('[users] request failed');json(req,res,e.status||503,{error:e.status?'BAD_REQUEST':'USER_STORAGE_UNAVAILABLE'});return true;}
 };
}
