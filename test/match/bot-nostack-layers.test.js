// 规程 bot valuations give noStack bonds no layers. The four 盟约 periods keep the hidden-layer estimates.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { DATA, makeMatch } from './harness.js';
import { getVersionData } from '../../server/data.js';
import { botPickCard } from '../../server/match/bot.js';

const QUIET = { warn() {}, error() {}, info() {} };
const VERSIONS = [
  ['default', DATA],
  ['V1_1', getVersionData('act1autochess@V1_1', { log: QUIET })],
  ['V1_2', getVersionData('act1autochess', { log: QUIET })],
  ['V2_1', getVersionData('act2autochess@V2_1', { log: QUIET })],
  ['V3_1', getVersionData('act3autochess@V3_1', { log: QUIET })],
];

function hiddenId(raw) {
  const id = Object.keys(raw.bonds).find((bond) => raw.bonds[bond].noStack);
  assert.ok(id, 'this version has a noStack bond');
  return id;
}

function open(raw) {
  const h = makeMatch({
    mode: 'coop', difficulty: 'HARD', humans: 1, seed: 3, data: raw, fake: true,
  }).start();
  h.toPrep(1, { band: raw.bands.band_bldsk ? 'band_bldsk' : 'band_amiya' });
  const m = h.m;
  const ps = m.order[0];
  ps.hand.fill(null);
  ps.board.clear();
  ps.recompute();
  return { h, m, ps };
}

function activate(ps, ...ids) {
  for (const id of ids) {
    const bond = ps.gd.bond(id);
    ps.bondCountBonus[id] = bond.thresholds?.[0] || bond.activeCount || 1;
  }
  ps.recompute();
  for (const id of ids) assert.equal(ps.bonds[id]?.active, true, id);
}

test('botPickCard: a noStack layer tactic is worth 0 in 规程 and keeps its score in 盟约; an empty bond list stays 4', () => {
  for (const [label, raw] of VERSIONS) {
    const hidden = hiddenId(raw);
    const data = { ...raw,
      effects: { ...raw.effects,
        eff_hid: { effectId: 'eff_hid', buffs: [{ key: 'global_special_choice_bond_addlayer', bb: { count: 10 }, bbStr: { bond_list: hidden } }] },
        eff_yan: { effectId: 'eff_yan', buffs: [{ key: 'global_special_choice_bond_addlayer', bb: { count: 1 }, bbStr: { bond_list: 'yanShip' } }] },
        eff_empty: { effectId: 'eff_empty', buffs: [{ key: 'global_special_choice_bond_addlayer', bb: { count: 9 }, bbStr: { bond_list: '' } }] },
        eff_bench: { effectId: 'eff_bench', buffs: [{ key: 'global_special_choice_prep_finish_bench_at_most', bb: {}, bbStr: {} }] },
      },
    };
    const { h, m, ps } = open(data);
    try {
      activate(ps, hidden, 'yanShip');
      m.rngBots = () => 0;
      const card = (id) => ({ kind: 'tactic', id, name: id, team: false, tacticKind: 'ally' });
      const pick = (...ids) => botPickCard(m, ps, ids.map(card), ids.map((_, i) => i));
      const reg = ps.gd.regulationLayers;
      assert.equal(pick('eff_hid', 'eff_yan'), reg ? 1 : 0, `${label} hidden vs stacking`);
      assert.equal(pick('eff_empty', 'eff_bench'), 0, `${label} empty list stays above the bench card`);
      assert.equal(pick('eff_hid', 'eff_empty'), reg ? 1 : 0, `${label} empty list versus a noStack card`);
    } finally { h.m.dispose(); }
  }
});
