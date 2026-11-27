// Opt-in, bounded in-memory flight recorder. Sampling never serializes state or writes browser storage.
import { APP_VERSION } from '../../shared/constants.js';
import { store } from './store.js';
import { settingsStore } from './ui/settingsStore.js';

export const PROBE_LIMITS = Object.freeze({ samples: 300, events: 200, sampleMs: 1000, frameGapMs: 50, timerDelayMs: 100 });

function ring(limit) {
  let values = new Array(limit), next = 0, size = 0, dropped = 0;
  return {
    push(value) { values[next] = value; next = (next + 1) % limit; if (size < limit) size++; else dropped++; },
    read() { return Array.from({ length: size }, (_, i) => values[(next - size + i + limit) % limit]); },
    before(time) {
      for (let i = 1; i <= size; i++) {
        const value = values[(next - i + limit) % limit];
        if (value.atMs <= time) return value;
      }
      return null;
    },
    clear() { values = new Array(limit); next = size = dropped = 0; },
    get dropped() { return dropped; },
  };
}

// Pick scalars rather than exporting renderer internals, account information, URLs or a full BattleSpec.
function numbers(source, keys) {
  const out = {};
  for (const key of keys) if (Number.isFinite(source?.[key])) out[key] = Math.round(source[key] * 100) / 100;
  return out;
}

export function probeContext(source) {
  const out = {};
  for (const key of ['phase', 'version', 'stageId', 'fieldKind', 'connection', 'quality']) {
    if (typeof source?.[key] === 'string') out[key] = source[key].slice(0, 100);
  }
  Object.assign(out, numbers(source, ['round', 'pingMs', 'fpsLimit']));
  if (typeof source?.paused === 'boolean') out.paused = source.paused;
  if (source?.render) {
    out.render = numbers(source.render, ['fps', 'frameMs', 'cpuMs', 'renderMs', 'units', 'pen', 'lod', 'culled', 'impostor', 'particles', 'projectiles', 'numbers', 'buffered']);
    if (typeof source.render.mode === 'string') out.render.mode = source.render.mode.slice(0, 20);
    out.render.board3d = numbers(source.render.board3d, ['calls', 'triangles', 'cpuMs', 'losses']);
    out.render.officialFx = numbers(source.render.officialFx, ['effects', 'pending', 'particles', 'systems', 'draws', 'texMB']);
    out.render.spine = numbers(source.render.spine, ['size', 'ready', 'loading', 'failed', 'refs', 'weight', 'idleWeight']);
  }
  if (source?.runner) out.runner = numbers(source.runner, ['ticks', 'stepMs', 'avgTickMs', 'maxFrameMs', 'catchups', 'errors', 'battles', 'frames', 'entries']);
  return out;
}

/** Injectable clock/browser for lifecycle tests; production uses the actual loaded renderer and runner.
 * @param {{win?: any, readContext?: () => any}} [options]
 */
export function createPerformanceProbe({ win = globalThis, readContext = () => ({}) } = {}) {
  const samples = ring(PROBE_LIMITS.samples), events = ring(PROBE_LIMITS.events);
  let enabled = false, started = 0, startedAt = 0, lastSample = null;
  let raf = null, timer = null, observer = null, lastFrame = null, timerAt = 0, visibleSince = 0;
  const now = () => win.performance.now();
  const at = value => Math.round((value - started) * 100) / 100;
  const supportsLongTask = () => !!win.PerformanceObserver?.supportedEntryTypes?.includes('longtask');
  const visible = () => win.document.visibilityState === 'visible';
  function sample(t) {
    const entry = { atMs: at(t), context: probeContext(readContext()) };
    const heap = numbers(win.performance.memory, ['usedJSHeapSize', 'totalJSHeapSize', 'jsHeapSizeLimit']);
    if (Object.keys(heap).length) Object.assign(entry, { heap });
    samples.push(entry);
    lastSample = entry;
  }
  function event(kind, t, duration) {
    const start = at(t - (duration || 0));
    // PerformanceObserver delivers asynchronously: its newest sample may already be AFTER the long task.
    const before = lastSample && lastSample.atMs <= start ? lastSample : samples.before(start);
    events.push({ kind, atMs: at(t), ...(duration == null ? {} : { durationMs: Math.round(duration * 100) / 100 }), before });
  }
  function frame(t) {
    if (!enabled || !visible()) return;
    if (lastFrame != null && t - lastFrame > PROBE_LIMITS.frameGapMs) event('frame-gap', t, t - lastFrame);
    lastFrame = t;
    raf = win.requestAnimationFrame(frame);
  }
  function heartbeat() {
    if (!enabled || !visible()) return;
    const t = now(), delay = t - timerAt - PROBE_LIMITS.sampleMs;
    if (delay > PROBE_LIMITS.timerDelayMs) event('timer-delay', t, delay);
    sample(t);
    timerAt = now();
    timer = win.setTimeout(heartbeat, PROBE_LIMITS.sampleMs);
  }
  function stop() {
    if (raf != null) win.cancelAnimationFrame(raf);
    if (timer != null) win.clearTimeout(timer);
    observer?.disconnect();
    raf = timer = observer = lastFrame = null;
  }
  function resume() {
    visibleSince = now();
    sample(visibleSince);
    timerAt = now();
    timer = win.setTimeout(heartbeat, PROBE_LIMITS.sampleMs);
    raf = win.requestAnimationFrame(frame);
    if (supportsLongTask()) {
      observer = new win.PerformanceObserver(list => {
        if (!enabled || !visible()) return;
        for (const e of list.getEntries()) {
          if (e.startTime >= visibleSince) event('longtask', e.startTime + e.duration, e.duration);
        }
      });
      observer.observe({ type: 'longtask', buffered: false });
    }
  }
  function onVisibility() {
    stop();
    event(visible() ? 'visible' : 'hidden', now());
    if (visible()) resume();
  }
  const api = {
    setEnabled(value) {
      const on = value === true;
      if (on === enabled) return;
      enabled = on;
      if (on) {
        started = now(); startedAt = Date.now();
        win.document.addEventListener('visibilitychange', onVisibility);
        if (visible()) resume();
      } else {
        stop();
        win.document.removeEventListener('visibilitychange', onVisibility);
        samples.clear(); events.clear(); lastSample = null;
      }
    },
    clear() {
      samples.clear(); events.clear(); lastSample = null;
      if (enabled) { stop(); started = now(); startedAt = Date.now(); if (visible()) resume(); }
    },
    report() {
      return {
        schema: 1, appVersion: APP_VERSION, enabled, startedAt: enabled ? startedAt : null, exportedAt: Date.now(),
        environment: {
          userAgent: win.navigator?.userAgent?.slice(0, 500),
          ...numbers(win, ['innerWidth', 'innerHeight', 'devicePixelRatio']),
          entryScript: Array.from(win.document?.scripts || []).map(script => script.src.match(/\/(index-[\w-]+\.js)(?:$|\?)/)).find(Boolean)?.[1],
        },
        capabilities: { longtask: supportsLongTask(), heap: !!win.performance?.memory },
        limits: PROBE_LIMITS, dropped: { samples: samples.dropped, events: events.dropped },
        samples: samples.read(), events: events.read(),
      };
    },
  };
  return api;
}

export const performanceProbe = createPerformanceProbe({ readContext: () => {
  const s = store.get(), p = s.match?.public, settings = settingsStore.get();
  return {
    phase: p?.phase || 'LOBBY', round: p?.round, version: p?.version, stageId: p?.stageId, fieldKind: s.match?.field?.kind,
    paused: p?.paused, connection: s.connection?.status, pingMs: s.connection?.ping,
    quality: settings.quality, fpsLimit: settings.fpsLimit,
    render: globalThis.__SP_VIEW__?.raw?.stats?.(), runner: globalThis.__SP_RUNNER__?.stats?.(),
  };
} });
