// Regulation difficulty data and the fork’s lobby routing.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const readJson = (rel) => JSON.parse(readFileSync(path.join(ROOT, rel), 'utf8'));
const mem = new Map();
globalThis.localStorage = { getItem: (k) => (mem.has(k) ? mem.get(k) : null), setItem: (k, v) => mem.set(k, String(v)), removeItem: (k) => mem.delete(k) };
const config = readJson('data/versions/act3autochess-v3_1/config.json');
const { data } = await import('../../public/js/data.js');
data.setContent({ id: 'regulation-lobby-test', values: { config } });
const lobbyModule = await import('../../public/js/screens/lobby.js');
const { RegulationProtocol, regRows } = lobbyModule;
const { RegModeGlyph, HOLO_SET } = await import('../../public/js/ui/regulationLobby.js');
const { ladderModes, offeredDifficulties } = await import('../../public/js/versions.js');
const { Modal } = await import('../../public/js/ui/components.js');
const { DIFFICULTIES } = await import('../../shared/constants.js');

const EXPAND = new Set(['BackPlate', 'LadderList', 'RegSimSwitch', 'RegSlab', 'RegModeGlyph', 'RegCrosshair', 'ModeChoiceIcon']);
function* walk(v) {
  if (Array.isArray(v)) { for (const x of v) yield* walk(x); return; }
  if (!v || typeof v !== 'object') return;
  yield v;
  if (typeof v.type === 'function' && EXPAND.has(v.type.name)) { yield* walk(v.type(v.props)); return; }
  yield* walk(v.props?.children);
}
const hasClass = (v, c) => typeof v?.props?.class === 'string' && v.props.class.split(/\s+/).includes(c);
const find = (tree, pred) => [...walk(tree)].filter(pred);
const byClass = (tree, c) => find(tree, (v) => hasClass(v, c));
const byTestId = (tree, id) => find(tree, (v) => v.props?.['data-testid'] === id);
const textOf = (v) => (v == null || typeof v === 'boolean' ? '' : typeof v !== 'object' ? String(v) : Array.isArray(v) ? v.map(textOf).join('') : textOf(v.props?.children));
const LOBBY = readFileSync(path.join(ROOT, 'public/js/screens/lobby.js'), 'utf8');
const STATS = readFileSync(path.join(ROOT, 'public/js/screens/stats.js'), 'utf8');
const SETTINGS = readFileSync(path.join(ROOT, 'public/js/ui/settings.js'), 'utf8');

const ladder = ladderModes(config, 'solo');
const levels = ladder.filter((m) => DIFFICULTIES.includes(m.difficulty));
const quick = ladder.filter((m) => !DIFFICULTIES.includes(m.difficulty));
const picker = (props) => RegulationProtocol({
  roomMode: 'solo', difficulty: 'FUNNY', onDifficulty: () => {}, onClose: () => {}, onCreate: () => {}, busy: null, online: true,
  ladder: levels, modeId: 'mode_single_9', onMode: () => {}, season: 'act3autochess', ...props,
});

test('regRows: 独立模拟 lists 规程等级 20 → 1 (极速模拟 after them in a room\'s full ladder), a co-op room 终极 → 标准 — no 入门协议', () => {
  const solo = regRows('solo', levels, DIFFICULTIES);
  assert.equal(solo.length, 20);
  assert.deepEqual([solo[0].id, solo[19].id], ['mode_single_20', 'mode_single_1']);
  assert.deepEqual([solo[0].name, solo[19].name, solo[0].code], ['规程等级20', '规程等级1', 'AC-SP-20']);
  assert.deepEqual(solo.map((r) => r.difficulty).filter((d, i, a) => a.indexOf(d) === i), ['ABYSS', 'HARD', 'NORMAL', 'FUNNY'], 'coloured by difficulty, top-down');
  assert.deepEqual([solo[0].color, solo[6].color, solo[12].color, solo[19].color], ['#ff0024', '#e73118', '#e85a1a', '#f6a329']);
  const full = regRows('solo', ladder, DIFFICULTIES);
  assert.equal(full.length, 21);
  assert.deepEqual([full[20].id, full[20].name, full[20].difficulty], ['mode_single_funny', '极速模拟', 'FAST'], '极速模拟 keeps its own glyph and battlefield');
  assert.deepEqual(regRows('solo', quick, DIFFICULTIES).map((r) => r.id), ['mode_single_funny'], 'the 极速模拟 entry: its row alone');
  const coop = regRows('coop', null, offeredDifficulties(config, 'coop'));
  assert.deepEqual(coop.map((r) => r.id), ['ABYSS', 'HARD', 'NORMAL', 'FUNNY']);
  assert.deepEqual(coop.map((r) => r.name), ['终极模拟', '绝境模拟', '险境模拟', '标准模拟']);
  assert.ok(config.modes.mode_training_2 && config.modes.mode_training_2.inScope === false, '入门协议 is in the data, a LOCAL mode out of scope');
  assert.ok(!coop.some((r) => r.id === 'TRAINING' || /入门/.test(r.name)), 'no 入门协议 row: no such room mode here');
});

test('请选择模拟难度: the project Modal, the title, one radio per mode, the chosen banner with 「当前选择」, the rows above it grey', () => {
  const picked = [];
  const v = picker({ onMode: (id) => picked.push(id) });
  assert.equal(v.type, Modal, 'a Modal (focus trap, Esc, focus restored)');
  assert.ok(hasClass(v, 'proto') && hasClass(v, 'proto--reg'), 'the full-screen dialog\'s class (and .modal__box.proto for the older hooks)');
  assert.equal(textOf(byClass(v, 'modal__title')[0]), '请选择模拟难度');
  assert.equal(byClass(v, 'proto-back').length, 1, 'the back plate');
  const body = byTestId(v, 'reg-picker')[0];
  assert.deepEqual([body.props['data-difficulty'], body.props['data-season'], body.props['data-look']], ['HARD', 'act3autochess', 'official']);
  assert.match(body.props.style, /--d-color:#e73118/);
  const list = byTestId(v, 'proto-list')[0];
  assert.equal(list.props.role, 'radiogroup');
  const rows = byClass(v, 'rp-row');
  assert.equal(rows.length, 20);
  const at = rows.findIndex((r) => r.props['data-mode'] === 'mode_single_9');
  assert.equal(at, 11);
  assert.deepEqual(rows.map((r) => r.props['aria-checked']), rows.map((_, i) => (i === at ? 'true' : 'false')));
  assert.deepEqual(rows.map((r) => r.props.tabIndex), rows.map((_, i) => (i === at ? 0 : -1)), 'one tab stop: the chosen row');
  assert.equal(rows[at].props['data-autofocus'], '', 'the chosen row has the focus when the dialog opens');
  assert.deepEqual(rows.map((r) => hasClass(r, 'is-above')), rows.map((_, i) => i < at), 'the harder rows above the chosen one are grey');
  assert.deepEqual(rows.map((r) => byClass(r, 'rp-row__tag').length), rows.map((_, i) => (i === at ? 1 : 0)));
  assert.equal(textOf(byClass(rows[at], 'rp-row__tag')[0]), '当前选择');
  assert.ok(rows.every((r) => find(r, (x) => x.type === RegModeGlyph).length === 1), 'each row its difficulty glyph');
  rows[0].props.onClick();
  assert.deepEqual(picked, ['mode_single_20']);
  // ↑ / ↓ / Home / End choose (a radio group); keys elsewhere do nothing
  const focus = [];
  const key = (i, k) => {
    const e = { key: k, preventDefault: () => {}, currentTarget: { parentElement: { querySelector: (q) => ({ focus: () => focus.push(q) }) } } };
    rows[i].props.onKeyDown(e);
  };
  key(at, 'ArrowUp'); key(at, 'ArrowDown'); key(at, 'Home'); key(at, 'End'); key(at, 'a'); key(0, 'ArrowUp');
  assert.deepEqual(picked, ['mode_single_20', 'mode_single_10', 'mode_single_8', 'mode_single_20', 'mode_single_1']);
  assert.equal(focus.length, 4, 'the new row takes the focus');
});

test('请选择模拟难度\'s bottom bar: the chosen mode\'s glyph and name, its rounds / 隐秘核心 / battlefields / text, never the official 认证获取效率 / 模拟强度', () => {
  const v = picker({ modeId: 'mode_single_9' });
  const bar = byClass(v, 'rp-bar')[0];
  assert.equal(textOf(byClass(bar, 'rp-bar__name')[0]), '规程等级9');
  const info = textOf(byTestId(bar, 'proto-brief-more')[0]);
  assert.match(info, /14/);
  assert.match(info, /\+ 隐秘核心/);
  assert.match(info, /战场随机（共9张）/);
  assert.match(info, /追加更多敌人，解锁时可开放至【险境模拟】/, 'the mode\'s own text');
  assert.doesNotMatch(textOf(v), /认证获取效率|模拟强度|奖杯获取效率/, 'no numbers this remake does not have');
  // 规程等级1 leaves out 8 bonds: the bar names them
  const one = picker({ modeId: 'mode_single_1' });
  assert.match(textOf(byTestId(one, 'proto-off-bonds')[0]), /本模式未载入的盟约：/);
  const off = picker({ modeId: 'mode_single_20' });
  assert.equal(byTestId(off, 'proto-off-bonds').length, 0);
});

test('请选择模拟难度\'s start plate: 开始模拟 (solo), the room\'s 确认 with its hint; offline, busy, loading, read-only', () => {
  const made = [];
  const solo = picker({ onCreate: () => made.push('solo') });
  const start = byClass(solo, 'rp-start')[0];
  assert.ok(hasClass(start, 'proto-start'), 'the .proto-start hook of the older tests');
  assert.equal(textOf(byClass(start, 'rp-start__label')[0]), '开始模拟');
  start.props.onClick();
  assert.deepEqual(made, ['solo']);
  // a co-op list (the room's pill): its difficulty chosen, no note above the plate without the room's hint
  const coop = picker({ roomMode: 'coop', ladder: null, modeId: null, difficulty: 'NORMAL', difficulties: DIFFICULTIES });
  assert.equal(byClass(coop, 'rp-row').find((r) => r.props['aria-checked'] === 'true').props['data-mode'], 'NORMAL');
  assert.equal(textOf(byClass(coop, 'rp-bar__note')[0]), '');
  const room = picker({ roomMode: 'coop', ladder: null, modeId: null, difficulty: 'HARD', difficulties: DIFFICULTIES, action: '确认', hint: '更改难度后，其他博士需要重新准备就绪', busy: 'create' });
  const go = byClass(room, 'rp-start')[0];
  assert.equal(textOf(byClass(go, 'rp-start__label')[0]), '确认');
  assert.ok(go.props.disabled && go.props['aria-busy'] === 'true', 'no second click while it is sent');
  assert.equal(textOf(byClass(room, 'rp-bar__note')[0]), '更改难度后，其他博士需要重新准备就绪', 'the room\'s hint comes first');
  assert.ok(byClass(picker({ online: false }), 'rp-start')[0].props.disabled, 'offline: no start');
  const loading = picker({ loading: true, ladder: null, modeId: null, difficulties: DIFFICULTIES });
  assert.equal(byTestId(loading, 'proto-loading').length, 1);
  assert.ok(byClass(loading, 'rp-row').every((r) => r.props.disabled), 'the rows wait');
  assert.ok(byClass(loading, 'rp-start')[0].props.disabled);
  const failed = picker({ loading: true, failed: true });
  assert.equal(byTestId(failed, 'proto-retry').length, 1, '重试');
  const ro = picker({ roomMode: 'coop', ladder: null, modeId: null, difficulty: 'ABYSS', difficulties: DIFFICULTIES, readOnly: true, onCreate: () => assert.fail('sent') });
  assert.ok(byClass(ro, 'rp-row').every((r) => r.props.disabled), 'the other doctors: shown, not chosen');
  assert.equal(byClass(ro, 'rp-start').length, 0, 'no button');
  assert.match(textOf(byClass(ro, 'rp-bar__ro')[0]), /由创建者选择/);
  const test = picker({ testMode: true, asTest: true });
  assert.equal(byTestId(test, 'create-test').length, 1, 'the test-room box in test mode');
});

test('the fork keeps regulation ladders and permits both room creation and real-player matching', () => {
  assert.match(LOBBY, /<\$\{LadderOptions\}/);
  assert.match(LOBBY, /<\$\{RoomPacingControls\}/);
  assert.match(LOBBY, /<\$\{HiddenCoreRulePicker\}/);
  assert.match(LOBBY, /同盟匹配/);
});

test('the hologram\'s sprite sets: the official per-difficulty pieces, 极速模拟 in 标准\'s', () => {
  assert.deepEqual({ ...HOLO_SET }, { FUNNY: 'funny', FAST: 'funny', NORMAL: 'normal', HARD: 'hard', ABYSS: 'abyss', TRAINING: 'training' });
  const scene = readFileSync(path.join(ROOT, 'public/js/ui/regulationLobby.js'), 'utf8');
  for (const piece of ['_rhodes_island', '_chess_bottom', '_chess_bottom_left', '_chess_bottom_right', '_id_card', '_desc_text', '_cross']) assert.ok(scene.includes(piece), piece);
  assert.match(scene, /<\$\{ProtocolScene\} difficulty=\$\{d\} art=\$\{fallbackArt\} \/>/, 'without the local client: the drawn scene');
});

test('设置「经典界面」: an appearance switch after 主题动画, off by default; a switch forgets 干员调配\'s remembered view', () => {
  const at = SETTINGS.indexOf("{ id: 'classicUi', category: 'appearance'");
  assert.ok(at > SETTINGS.indexOf("{ id: 'themeMotion', category: 'appearance'") && at < SETTINGS.indexOf("{ id: 'shopMarkSkill'"), 'right after 主题动画');
  const body = SETTINGS.slice(at, SETTINGS.indexOf("{ id: 'shopMarkSkill'"));
  assert.match(body, /label=\$\{t\('经典界面'\)\} micro="CLASSIC UI" value=\$\{s\.classicUi\} testId="classic-ui"/);
  assert.match(body, /onChange=\$\{\(v\) => \{ updateSettings\(\{ classicUi: v \}\); savePref\('loadout\.view', null\); \}\}/);
  assert.match(body, /开启后，干员调配默认显示经典列表，大厅收起协议数据库和更换主题入口。/);
});

test('the lobby opens achievements in the shared doctor archive', () => {
  assert.match(LOBBY, /AchievementEntry\} onOpen=\$\{\(\) => \{ openStats\('achievements'\);/);
  assert.match(STATS, /function StatsHost\(\)/);
  assert.match(STATS, /<\$\{StatsScreen\}/);
});
