import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { presentationStage } from '../../public/js/render/app/stage.js';
import { restView, flightView } from '../../public/js/render/app/view.js';
import { penZones, layoutPen } from '../../public/js/render/pen.js';
import { parseStage } from '../../public/js/render/tiles.js';
import { effectiveStage } from '../../public/js/ui/gameLogic/placement.js';
import { deviceInfo, deviceTipAt } from '../../public/js/ui/gameLogic/terrain.js';

const stages = JSON.parse(readFileSync(new URL('../../data/versions/act3autochess-v3_1/stages.json', import.meta.url)));
test('all ten ordinary Regulation maps keep preview beside the unchanged own deployment field', () => {
  let count = 0;
  for (const stage of Object.values(stages).filter(s => s.renderLayouts)) {
    count++;
    const before = JSON.stringify(stage);
    const normal = presentationStage(stage, 'prep');
    const { rect, zones } = penZones(normal);
    assert.deepEqual(rect, { r0: 8, r1: 12, c0: 12, c1: 18 });
    assert.deepEqual(zones.map(z => z.anchor), [[9,12], [12,12]]);
    for (let r = 9; r <= 12; r++) for (let c = 2; c <= 10; c++) {
      assert.equal(normal.tiles[normal.rows[r][c]].tileKey, stage.tiles[stage.rows[r][c]].tileKey, `${stage.id} ${r},${c}`);
    }
    const pen = layoutPen([{ enemyKey: 'enemy_1001', count: 30 }, { enemyKey: 'enemy_1002', count: 25, gate: 'upper' }], { stage: normal });
    assert.ok(pen.figures.length > 0);
    for (const f of pen.figures) {
      assert.ok(f.row >= 8 && f.row <= 12 && f.col >= 12 && f.col <= 18);
      assert.notEqual(f.row, 10, 'separator is not a preview standing tile');
    }
    assert.equal(parseStage(normal, [6,13], [6,13])[8][13].playable, false);
    assert.equal(presentationStage(stage, 'normal'), normal);
    const united = presentationStage(stage, 'unite');
    assert.equal(united.presentationLayout, 'unite-single-bench');
    assert.ok([...united.rows[7]].every(g => united.tiles[g].tileKey === 'tile_forbidden'));
    assert.ok([...united.rows[8]].every(g => ['tile_achand', 'tile_forbidden'].includes(united.tiles[g].tileKey)));
    assert.deepEqual(restView('unite',stage).band,[8,13]);
    assert.equal(presentationStage(stage, 'bossPrep').rows, stage.rows);
    assert.equal(JSON.stringify(stage), before);
    const view = restView('prep', stage);
    assert.ok(view.area.some(a => a.c0 <= 12 && a.c1 >= 18 && a.r0 <= 8 && a.r1 >= 12));
    assert.deepEqual(flightView('prep', 'normal', stage).band, [6,13]);
  }
  assert.equal(count, 10);
});

test('old seasons retain their grid, preview and camera view contract', () => {
  const stage = { id: 'act2autochess_m01', rows: [] };
  assert.equal(presentationStage(stage, 'prep'), stage);
  assert.deepEqual(restView('prep', stage), restView('prep'));
  assert.deepEqual(flightView('prep','boss',stage), flightView('prep','boss'));
});

test('Regulation blowers and cannons follow their actual field, including preparation and preview', () => {
  for (const [id, role, expected] of [
    ['act3autochess_m05', 'blower', {
      prep: [[13, 5], [13, 9]],
      unite: [[13, 5], [13, 13], [13, 9], [13, 17]],
      bossPrep: [[6, 5], [6, 9], [6, 15], [6, 11]],
    }],
    ['act3autochess_m10', 'cannon', {
      prep: [[13, 6]],
      unite: [[13, 6], [13, 14]],
      bossPrep: [[6, 6], [6, 14]],
    }],
  ]) {
    const stage = stages[id];
    for (const [kind, field] of [['prep', 'prep'], ['pen', 'prep'], ['normal', 'prep'],
      ['unite', 'unite'], ['bossPrep', 'bossPrep'], ['boss', 'bossPrep']]) {
      const shown = presentationStage(stage, kind);
      assert.deepEqual(shown.devices.filter(d => d.role === role).map(d => d.pos), expected[field], `${id} ${kind}`);
      for (const { pos: [r, c] } of stage.devices.filter(d => d.role === role)) {
        const visible = expected[field].some(([row, col]) => row === r && col === c);
        assert.equal(!!deviceInfo(shown, r, c), visible, `${id} ${kind} ${r},${c}`);
        if (role === 'blower') assert.equal(!!deviceTipAt(shown, r, c), visible);
      }
    }
  }
});

test('Mechanical Assistance shows the turret that covers this field; legacy blowers remain visible under the bench', () => {
  const legacy = JSON.parse(readFileSync(new URL('../../data/stages.json', import.meta.url)));
  const effects = JSON.parse(readFileSync(new URL('../../data/effects.json', import.meta.url)));
  const deviceOverrides = effects.aceffect_band_43.buffs.find(b => b.key === 'auto_chess_change_map').bb;
  for (const id of ['act2autochess_m01', 'act2autochess_m04']) {
    const stage = effectiveStage(legacy[id], { deviceOverrides });
    const own = presentationStage(stage, 'prep');
    const turrets = s => s.devices.filter(d => d.role === 'turret' && d.active).map(d => d.alias);
    assert.deepEqual(turrets(own), ['trap_1104_aclasert#1']);
    assert.deepEqual(turrets(presentationStage(stage, 'unite')), ['trap_1104_aclasert#1', 'trap_1104_aclasert#2']);
    assert.deepEqual(turrets(presentationStage(stage, 'bossPrep')), ['trap_1104_aclasert#3', 'trap_1104_aclasert#4']);
    const bossTurret = stage.devices.find(d => d.alias === 'trap_1104_aclasert#3');
    assert.equal(deviceInfo(own, ...bossTurret.pos), null);
    assert.deepEqual(own.devices.filter(d => d.role === 'blower'), stage.devices.filter(d => d.role === 'blower'));
  }
});
