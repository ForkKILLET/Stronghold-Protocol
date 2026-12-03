// Overlays and the GPU tile memory of phones and tablets (ui/cover.js, DESIGN §37.413):
//   - coverTargets: under the topmost full-screen overlay, every sibling along its ancestor line up to .app-root is
//     covered (the route's screen, the app backdrop, the overlays under it); an overlay above it (a dialog) and the
//     always-on-top hosts (toasts, banners, the floating version vote) are not; a dim overlay covers nothing
//   - every full-screen overlay registers as 'full' (the theme screen, 干员调配, 统计数据, S.W.E.E.P. and its codex, the
//     pickers on the opaque proto veil, 选择同盟方式); every Modal registers (useModalFocus), 玩法说明 as 'dim'
//   - the shared rules: covered → visibility hidden, held → animation none; no backdrop blur on touch devices; the app
//     backdrop is not drawn under a screen that paints all of itself; the overlays' own one-off rules are gone
//   - the always-on backdrops stay small: 规程's turning rays are the visible disc only; the 盟约 scene keeps
//     will-change only while it fades, and its loop holds under an overlay

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
const read = (p) => readFileSync(path.join(ROOT, p), 'utf8');
const { coverTargets, COVER_KEEP } = await import('../../public/js/ui/cover.js');

/** A minimal element: classes, children, parentElement, contains, matches (class selectors and [data-cover-keep]). */
class El {
  constructor(cls = '', attrs = {}) { this.cls = cls.split(' ').filter(Boolean); this.attrs = attrs; this.children = []; this.parentElement = null; }
  add(...kids) { for (const k of kids) { k.parentElement = this; this.children.push(k); } return this; }
  contains(o) { for (let n = o; n; n = n.parentElement) if (n === this) return true; return false; }
  matches(sel) {
    return sel.split(',').map((s) => s.trim()).some((s) => (s.startsWith('[') ? s.slice(1, -1) in this.attrs : this.cls.includes(s.slice(1))));
  }
}
const names = (set) => [...set].map((e) => e.cls[0] || '?').sort();

/** .app-root > .app-bg, the lobby (backdrop, topbar, stage), the hosts; returns the parts by name. */
function page() {
  const root = new El('app-root');
  const bg = new El('app-bg');
  const lobby = new El('lobby-screen');
  const backdrop = new El('hub-reg'), top = new El('topbar'), stage = new El('hub-stage');
  lobby.add(backdrop, top, stage);
  const toasts = new El('toast-host'), banner = new El('conn-banner'), vote = new El('vervote--float');
  const uiHosts = new El('ui-hosts'), tip = new El('tooltip');
  root.add(bg, lobby, toasts, banner, uiHosts, tip, vote);
  return { root, bg, lobby, backdrop, top, stage, toasts, banner, vote, uiHosts, tip };
}

test('a full-screen overlay at the root covers the screen, the backdrop and the hosts — not the toasts, banners or the vote', () => {
  const p = page();
  const theme = new El('tscr');
  p.root.add(theme);
  assert.deepEqual(names(coverTargets([{ kind: 'full', el: theme }], p.root)), ['app-bg', 'lobby-screen', 'ui-hosts']);
});

test('a full-screen dialog inside the screen covers the screen\'s other children and the root\'s, never its own screen', () => {
  const p = page();
  const veil = new El('modal');
  veil.add(new El('modal__box'));
  p.lobby.add(veil);
  const got = coverTargets([{ kind: 'full', el: veil }], p.root);
  assert.deepEqual(names(got), ['app-bg', 'hub-reg', 'hub-stage', 'topbar', 'ui-hosts']);
  assert.ok(!got.has(p.lobby), 'the screen that holds the dialog stays (its own background is one solid layer)');
});

test('a dim overlay covers nothing; the topmost full one decides; a dialog above it stays visible, wherever it is mounted', () => {
  const p = page();
  const settings = new El('modal');
  p.uiHosts.add(settings);
  assert.equal(coverTargets([{ kind: 'dim', el: settings }], p.root).size, 0);
  // the theme screen opened over the settings dialog: the dialog's host is covered
  const theme = new El('tscr');
  p.root.add(theme);
  assert.ok(coverTargets([{ kind: 'dim', el: settings }, { kind: 'full', el: theme }], p.root).has(p.uiHosts));
  // a confirm dialog over the theme screen, mounted in the hosts before it: the hosts stay, the screen goes
  const confirm = new El('modal');
  p.uiHosts.add(confirm);
  const got = coverTargets([{ kind: 'full', el: theme }, { kind: 'dim', el: confirm }], p.root);
  assert.ok(!got.has(p.uiHosts) && got.has(p.lobby) && got.has(p.bg));
  // 统计数据 over 干员调配: the loadout is covered too
  const lo = new El('lo'), st = new El('st');
  p.root.add(lo, st);
  const both = coverTargets([{ kind: 'full', el: lo }, { kind: 'full', el: st }], p.root);
  assert.ok(both.has(lo) && both.has(p.lobby) && !both.has(st));
});

test('an overlay outside the root (detached) covers nothing; [data-cover-keep] is kept like the listed hosts', () => {
  const p = page();
  const loose = new El('tscr');
  assert.equal(coverTargets([{ kind: 'full', el: loose }], p.root).size, 0);
  const pinned = new El('my-plugin-hud', { 'data-cover-keep': '' });
  const theme = new El('tscr');
  p.root.add(pinned, theme);
  assert.ok(!coverTargets([{ kind: 'full', el: theme }], p.root).has(pinned));
  for (const sel of ['.toast-host', '.conn-banner', '.trusted-banner', '.vervote--float', '.tooltip', '[data-cover-keep]']) assert.ok(COVER_KEEP.includes(sel), sel);
});

test('every full-screen overlay registers as full, every Modal and 玩法说明 as an overlay (§37.413)', () => {
  const comp = read('public/js/ui/components.js');
  // the focus is read before the cover hides the opener and given back after it is drawn again (review fix: a covered
  // opener loses the focus and cannot take it back)
  assert.match(comp, /export function useModalFocus\(open, onClose, boxRef, \{ cover = 'dim', restoreFocus = true \} = \{\}\) \{/);
  assert.match(comp, /const prevFocus = [^\n]*document\.activeElement : null;\n {4}const uncover = openCover\(cover, boxRef\);/);
  assert.match(comp, /uncover\(\);\n {6}if \(restoreFocus\) prevFocus\?\.focus\?\.\(\);/);
  assert.match(comp, /useLayoutEffect\(\(\) => \{ if \(open\) refreshCover\(\); \}\);/, 'a replaced element is followed');
  assert.match(comp, /cover = 'dim', children \}\) \{\n  const boxRef = useRef\(null\);\n  useModalFocus\(open, onClose, boxRef, \{ cover \}\);/);
  assert.match(read('public/js/screens/themeScreen.js'), /useModalFocus\(true, back, boxRef, \{ cover: 'full' \}\)/);
  assert.match(read('public/js/screens/loadout.js'), /useCover\(true, 'full', overlay\);[\s\S]*<div ref=\$\{overlay\} class=\$\{cx\('lo',/);
  assert.match(read('public/js/screens/stats.js'), /useCover\(!playback, 'full', boxRef\)/);
  assert.match(read('public/js/ui/guide.js'), /useCover\(open, 'dim', veilRef\);[\s\S]*<div ref=\$\{veilRef\} class="guide"/);
  const lobby = read('public/js/screens/lobby.js');
  assert.match(lobby, /if \(panel === 'sweep'\) return/);
  assert.match(lobby, /if \(panel === 'protocol'\) return/);
  assert.match(lobby, /class="ally" veilClass="proto-veil" cover="full"/);
});
