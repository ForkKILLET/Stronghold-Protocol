// Mode-fixed bans suppress activation but retain display counts.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { GameData } from '../../server/match/gamedata.js';
import { computeBonds, bondList, bondSnapshot, offBondCounts } from '../../server/match/bondsMeta.js';
import { DATA } from './harness.js';

const funny = new GameData(DATA, 'mode_single_funny');
const open = new GameData(DATA, 'mode_multi_normal');
let uid = 1;
const piece = (id) => ({ uid: uid++, kind: 'chess', id, items: [] });
const state = ({ board = [], hand = [], layers = {}, bondCountBonus } = {}) => {
  const b = new Map();
  board.forEach((p, i) => b.set(`${9 + (i % 4)},${2 + Math.floor(i / 4)}`, p));
  const h = new Array(10).fill(null);
  hand.forEach((p, i) => { h[9 - i] = p; });
  return { board: b, hand: h, layers, bondCountBonus };
};
const members = (bond, n) => Object.values(DATA.chess)
  .filter((c) => c.visible && !c.isGolden && c.bonds.includes(bond))
  .slice(0, n)
  .map((c) => c.chessId);

const INVESTOR = members('investShip', 3);
const RAIDER = members('raidShip', 1);
const YAN = members('yanShip', 1);

test('标准模拟: off bonds retain display counts but never enter the battle snapshot', () => {
  const ps = state({ board: [piece(RAIDER[0]), piece(YAN[0])], hand: INVESTOR.map(piece),
    layers: { investShip: 12, raidShip: 4 }, bondCountBonus: { raidShip: 1 } });
  const bonds = computeBonds(funny, ps);
  for (const id of ['investShip', 'raidShip']) {
    assert.equal(bonds[id], undefined);
    assert.equal(bondSnapshot(bonds)[id], undefined);
  }
  const off = offBondCounts(funny, ps);
  assert.deepEqual(off.investShip, { count: 3, layers: 12 });
  assert.equal(off.raidShip.count, 2);
  const entry = bondList(funny, bonds, { full: true, off }).find(b => b.bondId === 'investShip');
  assert.ok(entry.off && !entry.active && entry.countsHand);
  assert.equal(offBondCounts(open, ps), null);
});

test('off counts include distinct board and bench members, not temporary pieces', () => {
  const [a, b] = INVESTOR;
  assert.equal(offBondCounts(funny, state({ hand: [piece(a), piece(b)] })).investShip.count, 2);
  assert.equal(offBondCounts(funny, state({ board: [piece(a)], hand: [piece(a), piece(DATA.chess[a].goldenId)] })).investShip.count, 1);
  assert.equal(offBondCounts(funny, { ...state(), temp: [piece(a)] }), null);
});

test('equipment grants cannot activate a fixed-off core bond', () => {
  const board = members('yanShip', 3).map(id => ({ ...piece(id),
    items: [{ id: 'chess_item_6_09_e_a' }, { id: 'chess_item_4_08_e_a' }] }));
  const ps = state({ board, layers: { lateranoShip: 25 } });
  assert.equal(computeBonds(funny, ps).lateranoShip, undefined);
  assert.deepEqual(offBondCounts(funny, ps).lateranoShip, { count: 3, layers: 25 });
});
