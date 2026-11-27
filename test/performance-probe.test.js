import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createPerformanceProbe, probeContext, PROBE_LIMITS } from '../public/js/performanceProbe.js';
import { sanitizeSettings, DEFAULT_SETTINGS } from '../public/js/ui/gameLogic/settings.js';

function browser({ longtask = false } = {}) {
  let clock = 0, id = 0;
  const raf = new Map(), timers = new Map(), listeners = new Map(), observers = [];
  const win = {
    document: {
      visibilityState: 'visible',
      addEventListener: (type, fn) => listeners.set(type, fn),
      removeEventListener: type => listeners.delete(type),
    },
    performance: { now: () => clock },
    requestAnimationFrame: fn => { raf.set(++id, fn); return id; }, cancelAnimationFrame: n => raf.delete(n),
    setTimeout: fn => { timers.set(++id, fn); return id; }, clearTimeout: n => timers.delete(n),
    PerformanceObserver: class {
      static supportedEntryTypes = longtask ? ['longtask'] : ['resource'];
      constructor(fn) { this.callback = fn; this.connected = false; observers.push(this); }
      observe(options) { assert.equal(options.buffered, false); this.connected = true; }
      disconnect() { this.connected = false; }
    },
  };
  return {
    win, raf, timers, listeners, observers,
    time(t) { clock = t; },
    frame(t) { clock = t; const pending = [...raf.values()]; raf.clear(); pending.forEach(fn => fn(t)); },
    heartbeat(t) { clock = t; const pending = [...timers.values()]; timers.clear(); pending.forEach(fn => fn()); },
    visibility(value) { win.document.visibilityState = value; listeners.get('visibilitychange')?.(); },
  };
}

test('probe is strictly opt-in; disabling releases callbacks, listeners and recordings', () => {
  assert.equal(DEFAULT_SETTINGS.performanceProbe, false);
  for (const value of [undefined, 'true', 1, null, false]) assert.equal(sanitizeSettings({ performanceProbe: value }).performanceProbe, false);
  assert.equal(sanitizeSettings({ performanceProbe: true }).performanceProbe, true);
  const b = browser(); let reads = 0;
  const p = createPerformanceProbe({ win: b.win, readContext: () => { reads++; return { phase: 'PREP' }; } });
  assert.equal(reads, 0); assert.equal(b.raf.size + b.timers.size + b.listeners.size, 0);
  p.setEnabled(true); p.setEnabled(true);
  assert.equal(reads, 1); assert.equal(b.raf.size, 1); assert.equal(b.timers.size, 1);
  b.frame(16); b.frame(200);
  assert.equal(p.report().events[0].durationMs, 184);
  p.setEnabled(false);
  assert.equal(b.raf.size + b.timers.size + b.listeners.size, 0);
  assert.deepEqual(p.report().samples, []); assert.deepEqual(p.report().events, []);
});

test('stalls include the preceding context and subsequent periodic samples; no Long Tasks API required', () => {
  const b = browser(); let round = 9;
  const p = createPerformanceProbe({ win: b.win, readContext: () => ({ phase: 'PREP', round }) });
  p.setEnabled(true); b.frame(16); round = 10; b.frame(3016); b.heartbeat(3016);
  const r = p.report();
  assert.equal(r.capabilities.longtask, false);
  assert.equal(r.events[0].kind, 'frame-gap'); assert.equal(r.events[0].durationMs, 3000);
  assert.equal(r.events[0].before.context.round, 9);
  assert.equal(r.events[1].kind, 'timer-delay'); assert.equal(r.events[1].durationMs, 2016);
  assert.equal(r.samples.at(-1).context.round, 10);
  p.setEnabled(false);
});

test('hidden tabs stop sampling and discard cross-visibility gaps and buffered long tasks', () => {
  const b = browser({ longtask: true });
  const p = createPerformanceProbe({ win: b.win });
  p.setEnabled(true); b.frame(16); b.time(20); b.visibility('hidden');
  assert.equal(b.raf.size + b.timers.size, 0); assert.equal(b.observers[0].connected, false);
  b.time(60000); b.visibility('visible'); b.frame(60016);
  const active = b.observers.at(-1);
  active.callback({ getEntries: () => [{ startTime: 10, duration: 60000 }, { startTime: 60020, duration: 90 }] });
  assert.deepEqual(p.report().events.map(e => e.kind), ['hidden', 'visible', 'longtask']);
  assert.equal(p.report().events.at(-1).durationMs, 90);
  p.setEnabled(false); assert.equal(active.connected, false);
});

test('recording has fixed capacity across a long session; clear starts a fresh recording', () => {
  const b = browser();
  const p = createPerformanceProbe({ win: b.win });
  p.setEnabled(true); b.frame(0);
  for (let i = 1; i <= 400; i++) { b.frame(i * 1000); b.heartbeat(i * 1000); }
  const r = p.report();
  assert.equal(r.samples.length, PROBE_LIMITS.samples); assert.equal(r.events.length, PROBE_LIMITS.events);
  assert.deepEqual(r.dropped, { samples: 101, events: 200 });
  assert.ok(r.samples[0].atMs < r.samples.at(-1).atMs);
  p.clear(); assert.equal(p.report().samples.length, 1); assert.equal(p.report().samples[0].atMs, 0);
  assert.deepEqual(p.report().events, []); assert.deepEqual(p.report().dropped, { samples: 0, events: 0 });
  assert.equal(b.raf.size, 1); assert.equal(b.timers.size, 1);
  p.setEnabled(false);
});

test('late Long Tasks callbacks select a sample before task start, not a newer post-stall sample', () => {
  const b = browser({ longtask: true }); let round = 9;
  const p = createPerformanceProbe({ win: b.win, readContext: () => ({ round }) });
  p.setEnabled(true); round = 10; b.heartbeat(1000);
  b.observers[0].callback({ getEntries: () => [{ startTime: 400, duration: 200 }] });
  const e = p.report().events.at(-1);
  assert.equal(e.atMs, 600); assert.equal(e.before.context.round, 9);
  assert.equal(p.report().samples.at(-1).context.round, 10);
  p.setEnabled(false);
});

test('context exports only diagnostic scalars and never arbitrary state or renderer objects', () => {
  const c = probeContext({ phase: 'COMBAT', round: 9, name: 'private-name', token: 'secret', url: 'private-url',
    render: { fps: 36.555, units: 16, debug: { secret: true }, board3d: { cpuMs: 0.6, scene: 'private' } },
    runner: { ticks: 99, spec: { players: ['private'] } }, pingMs: Infinity });
  assert.equal(c.render.fps, 36.56); assert.equal(c.runner.ticks, 99);
  const text = JSON.stringify(c);
  assert.ok(!/private|secret|Infinity|debug|token|spec/.test(text));
});
