// User-confirmed Regulation rule: sum every living player's remaining LP, then drain one shared pool on overtime.
// Direct FakeBattle setup only; no full match or simulation corpus.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getVersionData } from '../../server/data.js';
import { PHASE } from '../../shared/constants.js';
import { hiddenEligible } from '../../server/match/finalAssault.js';
import { makeMatch } from './harness.js';

const data = getVersionData('act3autochess@V3_1');
function boss(t, { clientCombat = false, eliminated = false } = {}) {
  const h = makeMatch({ data, mode: 'coop', modeId: 'mode_multi_abyss', humans: 4,
    seed: 73, fake: true, instant: false, clientCombat, clients: false }).start();
  t.after(() => h.m.dispose());
  const m = h.m;
  m.setDeadline(0);
  [19, 7, 41, 13].forEach((lp, i) => { m.order[i].lp = lp; });
  // Deliberately retain positive LP on the eliminated record: only live seats may contribute.
  if (eliminated) m.order[3].alive = false;
  m.round = m.gd.bossRound;
  m.startFinalAssault(false);
  return m;
}

for (const clientCombat of [false, true]) {
  test(`Regulation: two boss groups share all remaining LP and one overtime deduction (client=${clientCombat})`, t => {
    const m = boss(t, { clientCombat });
    assert.equal(m.fields.length, 2);
    assert.equal(m.teamLp, 80);
    assert.equal(m.publicView().teamLp, 80);
    for (const f of m.fields) {
      const input = f.spec || f.battle.opts;
      assert.ok(input.players.every(p => p.lpForBoss === 80), 'each group sees the entire pool');
    }
    const after = m.bossOvertimeStartReal, scale = m.gd.combatTimeScale;
    const rate = m.gd.bossOvertimeDrainReal;
    m._applyOvertime((after + 0.9) * scale);
    assert.equal(m.teamLp, 80);
    for (let i = 0; i < m.fields.length; i++) m._applyOvertime((after + 1) * scale);
    assert.equal(m.teamLp, 80 - rate, 'same elapsed time cannot drain once per field or player');
    m._applyOvertime((after + 3) * scale);
    assert.equal(m.teamLp, 80 - 3 * rate, 'catch-up deducts only the elapsed difference');
    m._syncTeamLp();
    assert.equal(m.alivePlayers().reduce((n, p) => n + p.lp, 0), m.teamLp);
    assert.equal(m.publicView().teamLp, m.teamLp);
  });
}

test('Regulation: eliminated players do not contribute to the shared boss LP pool', t => {
  const m = boss(t, { eliminated: true });
  assert.equal(m.fields.length, 2, 'three living players still occupy two groups');
  assert.equal(m.teamLp, 67);
  assert.equal(m.order[3].lpAtFinal, null);
});

test('Final Assault sums each seat’s effective peak across separate boss fields', t => {
  const h = makeMatch({ data, version: 'act3autochess@V3_1', modeId: 'mode_multi_abyss', humans: 4,
    hiddenCoreRule: 'peak', seed: 73, instant: false, clientCombat: true, clients: false }).start();
  const { m } = h;
  t.after(() => m.dispose());
  m.setDeadline(0);
  m.round = m.gd.bossRound;
  m.hiddenLayerSum = 400;
  m.bossId = 'boss_6';
  m.hiddenBossId = 'boss_9';
  for (const ps of m.order) {
    ps.lp = 20;
    const battleInput = ps.battleInput.bind(ps);
    ps.battleInput = (opts) => ({ ...battleInput(opts), bonds: {
      ursusShip: { layers: 100, active: true },
      yanShip: { layers: 900, active: false },
      arcaneShip: { layers: 0, active: true },
    } });
  }
  m.startFinalAssault(false);
  assert.equal(m.fields.length, 2);
  const [a, b] = m.fields;
  assert.ok(m.fields.every(f => f.mode === 'server'));
  const p = a.players[0], q = b.players[1];
  // The two players peak at different times. Nor should a single player's disjoint bond peaks be added together.
  a.battle.addLayers(p, 'ursusShip', 5);
  a.battle.addTempLayers(p, 'ursusShip', 400);
  a.battle.addTempLayers(p, 'yanShip', 500);
  a.battle.removeTempLayers(p, 'ursusShip', 400);
  a.battle.addTempLayers(p, 'arcaneShip', 90);
  b.battle.addTempLayers(q, 'ursusShip', 396);
  b.battle.removeTempLayers(q, 'ursusShip', 396);
  assert.equal(a.battle.result().perPlayer[p].peakActivatedLayers, 505);
  assert.equal(b.battle.result().perPlayer[q].peakActivatedLayers, 496);
  m.bossPool.damage(p, m.bossPool.hp);
  h.run(() => m.hiddenReached || h.ended);
  assert.equal(m.hiddenLayerSum, 1201);
  assert.equal(m.hiddenReached, true, JSON.stringify({ phase: m.phase, teamLp: m.teamLp, bossId: m.hiddenBossId, logs: h.logs }));
  assert.equal(m.round, m.gd.hiddenRound);
  assert.notEqual(m.phase, PHASE.RESULT);
});

test('Hidden Core rules preserve strict layer and team LP boundaries', t => {
  const m = boss(t);
  const { gd } = m;
  for (const rule of ['layers', 'peak']) {
    assert.equal(hiddenEligible(gd, { rule, layerSum: 1200, teamLp: 2 }), false);
    assert.equal(hiddenEligible(gd, { rule, layerSum: 1201, teamLp: 2 }), true);
  }
  assert.equal(hiddenEligible(gd, { rule: 'none', layerSum: 0, teamLp: 2 }), true);
  assert.equal(hiddenEligible(gd, { rule: 'none', layerSum: 0, teamLp: 1 }), false);
});
