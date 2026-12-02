import {test} from 'node:test';
import assert from 'node:assert/strict';
import {Lobby} from '../server/lobby.js';
import {SessionRegistry} from '../server/net.js';
import {StubMatch} from '../server/match/StubMatch.js';
import {DATA} from './match/harness.js';
import { ERR, MAX_SPECTATORS } from '../shared/constants.js';
import { spectateSwitchReason } from '../public/js/screens/room.js';

const quiet = { info() {}, warn() {}, error() {}, debug() {} };
const ok = (r) => assert.deepEqual(r, { ok: true });

function setup(t, mode = 'coop', options = {}) {
  const registry = new SessionRegistry();
  const lobby = new Lobby({ registry, getData: () => DATA, MatchClass: StubMatch, log: quiet, options });
  t.after(() => lobby.shutdown());
  const player = (name) => {
    const session = registry.create(name);
    session.connected = true;
    return session;
  };
  const players = Array.from({ length: 5 }, (_, i) => player(`Doctor ${i}`));
  ok(lobby.create(players[0], { mode, difficulty: 'NORMAL' }));
  return { lobby, room: lobby.roomOf(players[0]), players, player };
}

test('player ↔ spectator preserves loadout, migrates host, clears readiness and never duplicates a seat',async t=>{
 const {lobby,room,players:[host,guest]}=setup(t);lobby.join(guest,{code:room.code});
 guest.loadout={test:'kept'};room.seatOf(guest.playerId).loadout=guest.loadout;
 lobby.ready(guest,{ready:true});
 assert.equal(lobby.spectate(guest,{code:room.code}).ok,true);assert.equal(room.seatOf(guest.playerId),null);
 assert.equal(room.spectators.length,1);assert.equal(room.hostId,host.playerId);assert.equal(guest.roomCode,room.code);
 assert.equal(lobby.spectate(guest,{code:room.code}).ok,true);assert.equal(room.spectators.length,1,'idempotent spectator retry');
 assert.equal(lobby.ready(guest,{ready:true}).error,'SPECTATOR');
 assert.equal((await lobby.roomCommunication(guest,{t:'room.chat',text:'blocked'})).error,'SPECTATOR');
 assert.equal(lobby.join(guest,{code:room.code}).ok,true);assert.equal(room.spectators.length,0);
 assert.deepEqual(room.seatOf(guest.playerId).loadout,guest.loadout);assert.equal(room.seatOf(guest.playerId).ready,false);
 assert.equal(lobby.spectate(host,{code:room.code}).ok,true);assert.equal(room.hostId,guest.playerId);
 assert.equal(room.activeHumans().length,1);assert.equal(lobby.rooms.get(room.code),room);
 assert.equal(lobby.join(host,{code:room.code}).ok,true);assert.equal(room.hostId,guest.playerId,'sitting back does not reclaim host');
});
test('last human, solo, full spectator seats and a started match refuse the transition without mutation',t=>{
 const {lobby,room,players:[host,guest,s1,s2]}=setup(t);
 lobby.addBot(host);
 assert.equal(lobby.spectate(host,{code:room.code}).error,'NOT_READY');assert.equal(room.hostId,host.playerId);assert.ok(room.seatOf(host.playerId));
 lobby.join(guest,{code:room.code});lobby.spectate(s1,{code:room.code});lobby.spectate(s2,{code:room.code});
 assert.equal(lobby.spectate(guest,{code:room.code}).error,'ROOM_FULL');assert.ok(room.seatOf(guest.playerId));assert.equal(room.spectators.length,2);
 lobby.leave(s2);lobby.ready(guest,{ready:true});assert.equal(lobby.start(host).ok,true);
 assert.equal(lobby.spectate(guest,{code:room.code}).error,'ROOM_STARTED');assert.ok(room.seatOf(guest.playerId));
 const solo=setup(t,'solo');assert.equal(solo.lobby.spectate(solo.players[0],{code:solo.room.code}).error,'ROOM_FULL');
});
test('party and standalone queue tickets cannot move seats while waiting; cancellation enables the transition',t=>{
 const {lobby,room,players:[host,guest,outsider,watcher]}=setup(t);lobby.join(guest,{code:room.code});
 assert.equal(lobby.matchJoin(host,{mode:'coop',difficulty:'NORMAL'}).ok,true);
 assert.equal(lobby.spectate(host,{code:room.code}).error,'MATCHING');assert.equal(lobby.spectate(guest,{code:room.code}).error,'MATCHING');
 assert.equal(lobby.join(outsider,{code:room.code}).error,'MATCHING');assert.equal(room.activeHumans().length,2);
 assert.equal(lobby.spectate(watcher,{code:room.code}).ok,true,'non-participating observers can watch a matching party');
 assert.equal(lobby.matchJoin(outsider,{mode:'coop',difficulty:'NORMAL'}).ok,true);
 assert.equal(lobby.spectate(outsider,{code:room.code}).error,'MATCHING');assert.ok(lobby.queueByPlayer.has(outsider.playerId));
 assert.equal(lobby.matchLeave(host).ok,true);assert.equal(lobby.spectate(host,{code:room.code}).ok,true);
 assert.equal(room.hostId,guest.playerId);assert.equal(lobby.queueByPlayer.has(guest.playerId),false);
});

test('an offline human cannot be the only remaining player after a role change',t=>{
 for(const hostLeaves of [true,false]){
  const {lobby,room,players:[host,guest]}=setup(t);lobby.join(guest,{code:room.code});
  const leaving=hostLeaves?host:guest,offline=hostLeaves?guest:host;
  offline.connected=false;room.seatOf(offline.playerId).connected=false;
  assert.equal(lobby.spectate(leaving,{code:room.code}).error,'NOT_READY');
  assert.equal(room.hostId,host.playerId);assert.equal(room.spectators.length,0);
  assert.ok(room.seatOf(leaving.playerId));
 }
});

test('a spectator role change keeps the verified content report',t=>{
 const {lobby,room,players:[host,guest]}=setup(t);lobby.join(guest,{code:room.code});
 Object.assign(room.seatOf(guest.playerId),{content:'ready',contentGen:7});
 assert.equal(lobby.spectate(guest,{code:room.code}).ok,true);
 assert.equal(room.spectatorOf(guest.playerId).content,'ready');
 assert.equal(room.spectatorOf(guest.playerId).contentGen,7);
});

test('a departed seat cannot shadow the current spectator membership, delivery or reconnect',t=>{
 const {lobby,room,players:[host,guest]}=setup(t);lobby.join(guest,{code:room.code});
 lobby.ready(guest,{ready:true});assert.equal(lobby.start(host).ok,true);
 const departed=room.seatOf(guest.playerId);
 lobby.leave(guest);assert.equal(departed.left,true);
 assert.equal(lobby.spectate(guest,{code:room.code}).ok,true);
 for(let i=0;i<3;i++)assert.equal(lobby.spectate(guest,{code:room.code}).ok,true);
 assert.equal(room.spectators.filter(p=>p.playerId===guest.playerId).length,1,'retries keep one spectator seat');
 assert.equal(lobby.roomOf(guest),room,'the historical seat does not invalidate the spectator membership');
 const spectator=room.spectatorOf(guest.playerId);
 assert.equal(lobby.seatGen(room,guest.playerId).seat,spectator);
 const frames=[];guest.ws={readyState:1,bufferedAmount:0,send(data){frames.push(JSON.parse(data));}};
 assert.equal(lobby.sendToPlayer(room,guest.playerId,{t:'m.public',phase:'PREP'}),true);
 assert.equal(frames.at(-1).t,'m.public');
 guest.connected=false;lobby.onDisconnect(guest);
 assert.equal(spectator.connected,false);
 guest.connected=true;lobby.onHello(guest,{resumed:true});
 assert.equal(spectator.connected,true);assert.equal(departed.connected,false);
 assert.equal(departed.left,true);
 assert.equal(lobby.roomOf(guest),room);
 assert.equal(lobby.ready(guest,{ready:true}).error,'SPECTATOR');
 assert.equal(lobby.leave(guest).ok,true);assert.equal(room.spectatorOf(guest.playerId),null);
 assert.equal(departed.left,true);
});

for(const action of ['leave','remove'])test(`duplicate spectator entries are all removed on ${action}`,t=>{
 const {lobby,room,players:[host,guest,other]}=setup(t);
 lobby.spectate(guest,{code:room.code});lobby.spectate(other,{code:room.code});
 // The previous departed-seat bug could lose roomCode and append the same ID again on retry.
 room.spectators.push({...room.spectatorOf(guest.playerId)});
 const result=action==='leave'?lobby.leave(guest):lobby.removeSpectator(host,{playerId:guest.playerId});
 assert.equal(result.ok,true);
 assert.deepEqual(room.spectators.map(s=>s.playerId),[other.playerId]);
 assert.equal(guest.roomCode,null);
 assert.equal(lobby.roomOf(other),room);
 assert.equal(lobby.spectate(guest,{code:room.code}).ok,true,'the duplicate does not keep a spectator slot occupied');
 assert.equal(room.spectators.filter(p=>p.playerId===guest.playerId).length,1);
});

test('spectators can take a free player seat after the running match finishes',t=>{
 const {lobby,room,players:[host,guest,watcher]}=setup(t);
 lobby.join(guest,{code:room.code});lobby.spectate(watcher,{code:room.code});lobby.ready(guest,{ready:true});lobby.start(host);
 assert.equal(lobby.join(watcher,{code:room.code}).error,'ROOM_STARTED');
 assert.ok(room.spectatorOf(watcher.playerId));
 room.match.maybeFinish(true);
 assert.equal(room.match,null);
 assert.equal(lobby.join(watcher,{code:room.code}).ok,true);
 assert.equal(room.spectatorOf(watcher.playerId),null);
 assert.ok(room.seatOf(watcher.playerId));
 assert.equal(room.hostId,host.playerId);
});

test('closing a running room notifies a returning spectator once, even with a departed player seat', t => {
  const { lobby, room, players: [host, guest] } = setup(t);
  ok(lobby.join(guest, { code: room.code }));
  ok(lobby.ready(guest, { ready: true }));
  ok(lobby.start(host));
  ok(lobby.leave(guest));
  ok(lobby.spectate(guest, { code: room.code }));
  const frames = [];
  guest.ws = { readyState: 1, bufferedAmount: 0, send(data) { frames.push(JSON.parse(data)); } };

  lobby.disposeRoom(room, 'shutdown');

  assert.deepEqual(frames.filter(m => m.t === 'room.closed'), [{ t: 'room.closed', reason: 'shutdown' }]);
  assert.equal(guest.roomCode, null);
});

test('becomeSpectator respects a configured cap of 4', (t) => {
  const { lobby, room, players: [, guest, extra], player } = setup(t, 'coop', { maxSpectators: 4 });
  assert.equal(room.maxSpectators, 4);
  assert.equal(room.toState().maxSpectators, 4);
  assert.equal(lobby.welcomeInfo().maxSpectators, 4);
  assert.equal(lobby.opts.maxSpectators, 4);
  ok(lobby.join(guest, { code: room.code }));
  for (let i = 0; i < 3; i++) ok(lobby.spectate(player(`Watcher${i}`), { code: room.code }));
  ok(lobby.spectate(guest, { code: room.code }));
  assert.equal(room.seatOf(guest.playerId), null);
  assert.equal(room.spectators.length, 4);
  ok(lobby.join(extra, { code: room.code }));
  const refused = lobby.spectate(extra, { code: room.code });
  assert.equal(refused.error, ERR.ROOM_FULL);
  assert.equal(refused.detail, 'no free spectator seat');
  assert.ok(room.seatOf(extra.playerId), 'a full strip does not free the player seat');
  const outside = lobby.spectate(player('Outsider'), { code: room.code });
  assert.equal(outside.error, ERR.ROOM_FULL);
  assert.equal(outside.detail, 'no free spectator seat');
  assert.equal(room.spectators.length, 4);

  const seat = (id, connected) => ({ playerId: id, isBot: false, connected, ready: false });
  const facts = (humans, spectators = []) => ({ humans, spectators });
  const wide = { mode: 'coop', inMatch: false, hostId: 'h', maxSpectators: 4 };
  const humans = [seat('h', true), seat('g', true)];
  assert.equal(spectateSwitchReason(wide, facts(humans, [{ playerId: 's1' }, { playerId: 's2' }]), 'h'), '');
  assert.equal(spectateSwitchReason(wide, facts(humans, [1, 2, 3, 4].map((n) => ({ playerId: `s${n}` }))), 'h'), '观战席已满');
});

test('a spectator cap of 0 keeps the default two seats', (t) => {
  const { lobby, room, player } = setup(t, 'coop', { maxSpectators: 0 });
  assert.equal(room.maxSpectators, MAX_SPECTATORS);
  assert.equal(room.toState().maxSpectators, undefined, 'the default is left out of room.state');
  assert.equal(lobby.welcomeInfo().maxSpectators, undefined, 'and out of the welcome');
  assert.equal(lobby.opts.maxSpectators, undefined);
  for (let i = 0; i < MAX_SPECTATORS; i++) ok(lobby.spectate(player(`Watcher${i}`), { code: room.code }));
  const refused = lobby.spectate(player('Extra'), { code: room.code });
  assert.equal(refused.error, ERR.ROOM_FULL);
  assert.equal(refused.detail, 'no free spectator seat');
  assert.equal(room.spectators.length, MAX_SPECTATORS);
});
