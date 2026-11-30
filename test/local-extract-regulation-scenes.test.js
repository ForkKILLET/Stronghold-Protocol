import { test } from 'node:test';
import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { classifyStage } from '../public/js/render/board3d/layout.js';
import { sceneGroupRects } from '../public/js/render/board3d/load.js';
import { parseStage } from '../public/js/render/tiles.js';
import { isBoardResourceJson } from '../shared/resourcePaths.js';

const TOOL = fileURLToPath(new URL('../tools/local-extract', import.meta.url));
const PY = ['python3', 'python'].find(bin => spawnSync(bin, ['--version']).status === 0);
const HAS_PIL = PY && spawnSync(PY, ['-I', '-B', '-c', 'import PIL']).status === 0;
const py = code => {
  const r = spawnSync(PY, ['-I', '-B', '-c', `import sys,json\nsys.path.insert(0,${JSON.stringify(TOOL)})\nimport regulation_scenes as s\n${code}`], { encoding: 'utf8' });
  assert.equal(r.status, 0, r.stderr);
  return JSON.parse(r.stdout);
};

test('the exporter keeps the three board pieces and the cannon graphic in separate mesh groups', { skip: !HAS_PIL && 'no Pillow' }, () => {
  const out = py(`import tempfile
from pathlib import Path
p={'pos':[(0,0,0),(1,0,0),(0,1,0)],'uv':[(0,0)]*3,'uv1':[(0,0)]*3,
   'nrm':[(0,0,1)]*3,'col':[(1,1,1,1)]*3,'idx':[0,1,2]}
groups=['sub_01','sub_02','sub_03','device:trap_196_cnnon']
with tempfile.TemporaryDirectory() as folder:
 manifest={}
 stage='act3autochess_m10'
 s._write(stage,{('stone',-1,g):p for g in groups},{'stone':{}},{},None,[],folder,manifest,lambda _:None)
 doc=json.loads((Path(folder)/'scene'/stage/'scene.json').read_text())
 print(json.dumps({'layout':doc['layout'],'groups':doc['groups'],'device':doc['deviceModels'],
  'manifestLayout':manifest['scene/'+stage]['scene']['layout']}))`);
  assert.deepEqual(out, { layout: 'pieces', groups: ['device:trap_196_cnnon', 'sub_01', 'sub_02', 'sub_03'],
    device: { trap_196_cnnon: 'device:trap_196_cnnon' }, manifestLayout: 'pieces' });
});

test('large scene transport splits fit existing ZIP packs and rejoin byte-for-byte', { skip: !PY }, () => {
  const out = py(`import tempfile,hashlib
from scene_transport import write_scene_bins
from pathlib import Path
blob=bytes(range(251))*120000
with tempfile.TemporaryDirectory() as temp:
 parts=write_scene_bins(Path(temp),blob,part_bytes=15000000)
 joined=b''.join((Path(temp)/p['name']).read_bytes() for p in parts)
 print(json.dumps({'sizes':[p['bytes'] for p in parts],'keys':[p['key'] for p in parts],
 'same':hashlib.sha256(joined).digest()==hashlib.sha256(blob).digest()}))`);
  assert.deepEqual(out, { sizes: [15_000_000, 15_000_000, 120_000], keys: ['bin', 'bin1', 'bin2'], same: true });
});

test('logical group rectangles override decorative bounds only in composite packs, and reject malformed metadata', () => {
  const chunks = [{ group: 'regulation:roadRight', bounds: [-20, -10, 0, 40, 30, 3] }];
  const groupRects = { 'regulation:roadRight': [11, 9, 20, 13], 'HIDDEN@1': [0, 0, 1, 1], 'regulation:bad': [2, 3, 0, 1] };
  assert.deepEqual(sceneGroupRects(chunks, { groupRects }), { 'regulation:roadRight': [-20, -10, 40, 30] });
  assert.deepEqual(sceneGroupRects(chunks, { layout: 'regulation-composite-v1', groupRects }), { 'regulation:roadRight': [11, 9, 20, 13] });
});

test('official scene heights align high ground and both benches without changing fallback / old maps', () => {
  const rows = Array.from({ length: 19 }, () => 'r'.repeat(21));
  rows[7] = 'aAh' + 'r'.repeat(18);
  const stage = { id: 'act3autochess_m09', rows };
  const classes = { wall: 0.4, bench: 0.4 };
  assert.deepEqual(parseStage(stage, undefined, undefined, classes)[7].slice(0, 3).map(t => t.h), [0.4, 0.4, 0.4]);
  assert.deepEqual(classifyStage(stage, null, classes)[7].slice(0, 3).map(t => t.h), [0.4, 0.4, 0.4]);
  assert.deepEqual(parseStage(stage)[7].slice(0, 3).map(t => t.h), [0.16, 0.16, 0.42]);
  assert.deepEqual(rows[7], 'aAh' + 'r'.repeat(18), 'presentation never rewrites the stage');
});

test('resource JSON boundary admits exactly the ten Regulation scene IDs', () => {
  for (const i of [1, 2, 3, 4, 5, 6, 9, 10, 11, 12]) {
    assert.equal(isBoardResourceJson(`/assets/local/scene/act3autochess_m${String(i).padStart(2, '0')}/scene.json`), true);
  }
  for (const i of ['00', '07', '08', '13', '101', '9']) {
    assert.equal(isBoardResourceJson(`/assets/local/scene/act3autochess_m${i}/scene.json`), false);
  }
  assert.equal(isBoardResourceJson('/assets/local/scene/act3autochess_m09/config.json'), false);
  assert.equal(isBoardResourceJson('/build/assets/local/scene/act3autochess_m09/scene.json'), false);
});
