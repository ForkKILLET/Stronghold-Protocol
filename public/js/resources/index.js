// public/js/resources/index.js — the page side of the optional asset preload (docs/ASSETS.md「Preload」).
//
// Bulk preload is off by default. The Service Worker is registered for every supported session, so resources loaded
// during normal play are cached on demand. Turning bulk preload off only stops batch downloads; 「删除本机游戏资源」 still
// deletes the runtime cache. Combat temporarily pauses bulk work without changing the user's preload preference.
//
// The settings panel (public/js/ui/resourcePanel.js) renders `resourceState()`; main.js calls `syncResources()` with the
// persisted setting at boot and on every settings change.

import { CACHE_PREFIX, MANIFEST_URL, SW_URL, TIER_ESSENTIAL, TIER_REST, checkAbort, formatBytes, isQuotaError, resourceGroup, normalizePreloadVoiceLang, resourceSelection, selectedResourceGroup, validateManifest, validateResourcePacks } from './common.js';
import { resourceDirect } from './direct.js';
import { ResourceStore } from './store.js';
import { idleResourceCheck } from './idle.js';
import { t } from '../../../shared/i18n.js';

/** @type {any} */
const state = {
  enabled: false,
  phase: 'off', // off | checking | download | foreign (another tab) | ready | paused | error
  supported: true,
  reason: '',
  done: 0,
  total: 0,
  wanted: 0,
  tier1Done: 0,
  tier1Total: 0,
  tier2Done: 0,
  tier2Total: 0,
  bytes: 0,
  totalBytes: null,
  sized: 0,
  sizedTotal: 0,
  skipped: 0,
  failed: 0,
  complete: false,
  cacheVerified: false,
  message: '',
  error: false,
  worker: '',
  version: '',
  archive: '', // import | export; separate from download progress
  archivePhase: '',
  archivePercent: 0,
  archiveGroup: '',
  packProgress: null,
  optional: false,
  voiceLang: ['cn'],
  skins: false,
  selectionComplete: false,
  combatPaused: false,
  checkBlocked: false,
  manualPaused: false,
  groups: [],
};

const listeners = new Set();
let current = false;
let controller = null;
let contextPromise = null;
let activeRun = null;
let transferPromise = null;
let archiveController = null;
let optional = false;
let voiceLang = ['cn'];
let skins = false;
let syncRevision = 0;
let workerPromise = null;
let cancelBackgroundCheck = null;
let combatPaused = false;
let manualPaused = false;
let combatRevision = 0;
let resumeAfterCombat = false;
let cancelOtherTabWatch = null;
let runRevision = 0;
const checkBlockers = new Set();
let activeCheck = null;
let backgroundCheckNeeded = true;

const combatMessage = () => t('战斗中已暂停批量预载，战斗结束后自动继续。');
const manualMessage = () => t('预载已暂停，已保存的资源会保留。');
const downloadBlocked = () => !current || combatPaused || manualPaused;

/** Session navigation and local lobby panels have independent lifetimes. */
export function setResourceCheckBlocker(owner, blocked) {
  if (blocked) checkBlockers.add(owner); else checkBlockers.delete(owner);
  set({ checkBlocked: checkBlockers.size > 0 });
  if (checkBlockers.size) {
    cancelBackgroundCheck?.();
    if (activeCheck) controller?.abort();
  } else scheduleBackgroundCheck();
}

/** Closing the panel stops an explicit check without disabling saved resources. */
export function cancelResourceCheck() {
  if (activeCheck) controller?.abort();
}

/** Subscribe to preload state changes (returns the unsubscribe function). */
export function subscribeResources(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

/** A copy of the current preload state (safe to hand to Preact). */
export function resourceState() {
  return { ...state, voiceLang: [...state.voiceLang] };
}

function set(patch) {
  const before = JSON.stringify(state); // the state is small and flat: a cheap "did anything change" test
  Object.assign(state, patch);
  // Async progress/inspection must not replace an automatic/manual pause with a late "download" or "ready" state.
  if (current && !state.archive && (combatPaused || manualPaused)
      && ['checking', 'download', 'foreign', 'ready', 'paused'].includes(state.phase)) {
    state.phase = 'paused';
    state.message = manualPaused ? manualMessage() : combatMessage();
  }
  if (JSON.stringify(state) === before) return;
  for (const fn of [...listeners]) {
    try { fn(resourceState()); } catch (err) { console.error('[resources] listener failed', err); }
  }
}

/**
 * The counters of one store payload (status / progress / result — store.js emits the same fields for all three), in the
 * names the panel renders. One shape for all three is what keeps a progress update from leaving a field undefined.
 */
const counters = (s) => ({
  cacheVerified: s.cacheVerified ?? true,
  done: s.count,
  total: s.total,
  wanted: s.wanted,
  tier1Done: s.tier1Present,
  tier1Total: s.tier1,
  tier2Done: s.tier2Present,
  tier2Total: s.tier2,
  tier1Wanted: s.tier1Wanted ?? s.tier1,
  tier2Wanted: s.tier2Wanted ?? s.tier2,
  bytes: s.bytes,
  totalBytes: s.totalBytes,
  sized: s.sized,
  sizedTotal: s.sizedTotal,
  skipped: s.skipped,
  complete: s.complete,
  // migration (kept bytes) vs network (fetched bytes): 0 unless a run is/was in flight
  adopted: s.adopted ?? 0,
  downloaded: s.downloaded ?? 0,
  ...resourceSelection(s, optional, voiceLang, skins),
});

const selectionComplete = (s) => resourceSelection(s, optional, voiceLang, skins).selectionComplete;

/** Why this browser cannot keep the resources (empty ⇒ it can). */
export function unsupportedReason() {
  if (!globalThis.isSecureContext) return t('需要 HTTPS（或 localhost）才能预载资源');
  if (!globalThis.caches) return t('当前浏览器不支持 Cache Storage');
  if (!globalThis.navigator?.serviceWorker) return t('当前浏览器不支持 Service Worker');
  return '';
}

/**
 * The preload context: the manifest plus (when this browser can cache) its store. Cached for the session; a failure is
 * retried the next time the player enables the preload.
 */
export function resourceContext() {
  contextPromise ??= (async () => {
    const reason = unsupportedReason();
    if (reason) return { unsupported: reason }; // no point in asking for a list this browser cannot store
    let res;
    const signal = typeof AbortSignal?.timeout === 'function' ? AbortSignal.timeout(10000) : undefined;
    try {
      // Revalidate the HTTP cache on every page load. On a wire-level 304 the browser supplies the cached JSON body.
      res = await fetch(MANIFEST_URL, { cache: 'no-cache', signal });
    } catch (err) {
      return { error: t('无法读取资源清单：{0}', { 0: err?.message || err }) };
    }
    if (!res.ok) return { error: t('无法读取资源清单：HTTP {status}', { status: res.status }) };
    let manifest;
    try {
      manifest = validateManifest(await res.json());
    } catch (err) {
      return { error: String(err?.message || err) };
    }
    if (!manifest.files.length) return { manifest, empty: true };
    const packs = validateResourcePacks(manifest.packs);
    return { manifest, packs, store: new ResourceStore(manifest) };
  })();
  return contextPromise;
}

/** Register the Service Worker that serves the cached files (downloads work without it). */
export async function ensureWorker() {
  if (workerPromise) return workerPromise;
  const nav = globalThis.navigator;
  if (!nav?.serviceWorker) throw new Error('不支持 Service Worker');
  void resourceDirect.discover();
  workerPromise = nav.serviceWorker.register(SW_URL, { type: 'module', scope: '/', updateViaCache: 'none' })
    .then((reg) => { set({ worker: '' }); return reg; })
    .catch((err) => { workerPromise = null; throw err; });
  return workerPromise;
}

/**
 * Turn the preload on or off (idempotent: the settings store fires on every volume change).
 * @param {boolean} enabled
 */
export async function syncResources(enabled, includeOptional = optional, preloadVoiceLang = voiceLang, preloadSkins = skins) {
  enabled = !!enabled;
  const nextVoiceLang = normalizePreloadVoiceLang(preloadVoiceLang);
  const changed = optional !== !!includeOptional || voiceLang.join(',') !== nextVoiceLang.join(',') || skins !== !!preloadSkins;
  if (enabled === current && !changed) {
    if (!enabled) {
      await ensureWorker().catch((err) => {
        console.warn('[resources] service worker not registered', err);
        set({ worker: t('预载服务未启用（{0}）', { 0: err?.message || err }) });
      });
    }
    set({ enabled });
    return;
  }
  const revision = ++syncRevision;
  cancelBackgroundCheck?.();
  const wasEnabled = current;
  current = enabled;
  if (!enabled || !wasEnabled) manualPaused = false;
  optional = !!includeOptional;
  voiceLang = nextVoiceLang;
  skins = !!preloadSkins;
  set({ enabled, optional, voiceLang, skins, manualPaused, ...resourceSelection(state, optional, voiceLang, skins), error: false, message: '' });
  if (!enabled) {
    resumeAfterCombat = false;
    cancelOtherTabWatch?.();
    controller?.abort();
    archiveController?.abort();
    await ensureWorker().catch((err) => {
      console.warn('[resources] service worker not registered', err);
      set({ worker: t('预载服务未启用（{0}）', { 0: err?.message || err }) });
    });
    set({ phase: state.complete ? 'ready' : 'paused', message: state.complete ? t('批量预载已停止，已保存的资源会保留。') : t('已停止批量预载。') });
    return;
  }
  if (changed) controller?.abort();
  if (activeRun && controller?.signal.aborted) await activeRun;
  if (revision !== syncRevision || !current) return;
  if (manualPaused) { set({ phase: 'paused' }); return; }
  if (combatPaused) {
    resumeAfterCombat = true;
    void ensureWorker().catch(err => console.warn('[resources] service worker not registered', err));
    set({ phase: 'paused' });
    return;
  }
  return start();
}

/** Temporary battle gate: abort bulk lanes, preserve completed writes/indexes, and resume only automatic work. */
export async function syncResourceCombat(active) {
  active = !!active;
  if (active === combatPaused) return;
  const revision = ++combatRevision;
  combatPaused = active;
  set({ combatPaused });
  if (active) {
    resumeAfterCombat = current && !manualPaused && !state.error;
    cancelBackgroundCheck?.();
    cancelOtherTabWatch?.();
    controller?.abort();
    if (current && !state.archive && !state.error) set({ phase: 'paused' });
    return;
  }
  // Cache.put already in flight cannot be cancelled. Await the whole prior run before obtaining a new Web Lock.
  if (activeRun) await activeRun;
  if (revision !== combatRevision || combatPaused) return;
  const resume = resumeAfterCombat;
  resumeAfterCombat = false;
  if (resume && current && !manualPaused && !state.error) return start();
}

/** Continue (or start) the download of an enabled preload. */
export async function startResources() {
  if (!current) return;
  manualPaused = false;
  set({ manualPaused });
  if (combatPaused) {
    resumeAfterCombat = true;
    set({ phase: 'paused' });
    return;
  }
  if (checkBlockers.size && state.selectionComplete) {
    set({ message: t('完整检查请返回大厅后进行。') });
    return;
  }
  if (activeCheck === 'background') controller?.abort();
  if (transferPromise) await transferPromise.catch(() => {});
  if (activeRun && (controller?.signal.aborted || ['ready', 'error', 'paused'].includes(state.phase))) await activeRun;
  if (downloadBlocked()) return;
  return start({ verifyCache: !checkBlockers.size });
}

/** An explicit inspection never enables bulk downloads as a side effect. */
export async function checkResources() {
  if (combatPaused || checkBlockers.size) {
    set({ message: t('完整检查请返回大厅后进行。') });
    return;
  }
  if (activeCheck === 'background') controller?.abort();
  if (activeRun) {
    if (!controller?.signal.aborted) return activeRun;
    await activeRun;
  }
  return start({ verifyCache: true, checkOnly: true });
}

/**
 * The download of one tab at a time (Web Locks): Cache Storage is shared by every tab of the origin, so without this
 * two tabs of the same session would fetch the same ~250 MiB twice. The second tab does not queue behind the first: it
 * reports what is already cached and re-checks when the player comes back to it (`ifAvailable`).
 */
export const DOWNLOAD_LOCK = 'stronghold-resources-preload';

/** Run `job` while holding the download lock; `{ busy: true }` when another tab has it. Unsupported ⇒ just run it. */
async function withDownloadLock(job) {
  const locks = globalThis.navigator?.locks;
  if (!locks || typeof locks.request !== 'function') return job();
  return locks.request(DOWNLOAD_LOCK, { ifAvailable: true }, async (lock) => (lock ? job() : { busy: true }));
}

/** Another tab owns the download: show what is cached and look again when this tab becomes visible. */
function watchOtherTab(store) {
  if (downloadBlocked()) { if (current) set({ phase: 'paused' }); return Promise.resolve(); }
  cancelOtherTabWatch?.();
  if (globalThis.document?.addEventListener) {
    const recheck = () => {
      if (document.visibilityState !== 'visible' || downloadBlocked()) return;
      cancelOtherTabWatch?.();
      void start();
    };
    cancelOtherTabWatch = () => { document.removeEventListener('visibilitychange', recheck); cancelOtherTabWatch = null; };
    document.addEventListener('visibilitychange', recheck);
  }
  return store.status({ verifyCache: false }).then((st) => set({
    ...counters(st), phase: 'foreign', error: false,
    message: selectionComplete(st) ? t('所选资源已齐全。') : t('另一个标签页正在预载⋯回到这个标签页时会自动继续。'),
  }));
}

function scheduleBackgroundCheck() {
  cancelBackgroundCheck?.();
  cancelBackgroundCheck = null;
  if (!backgroundCheckNeeded || state.error || downloadBlocked() || checkBlockers.size) return;
  cancelBackgroundCheck = idleResourceCheck({
    allowed: () => !downloadBlocked() && !checkBlockers.size && !activeRun && !transferPromise,
    interrupt: () => { if (activeCheck === 'background') controller?.abort(); },
    run: async () => {
      try { await start({ verifyCache: true, background: true }); }
      catch (err) { console.warn('[resources] background check failed', err); return true; }
      return !backgroundCheckNeeded;
    },
  });
}

function start(options = {}) {
  if (combatPaused || downloadBlocked() && !options.checkOnly) {
    if (current && manualPaused) set({ phase: 'paused', message: manualMessage() });
    else if (current && combatPaused) set({ phase: 'paused', message: combatMessage() });
    return Promise.resolve();
  }
  if (transferPromise) return transferPromise.catch(() => {});
  if (activeRun) return activeRun;
  runRevision++;
  if (!options.background) cancelBackgroundCheck?.();
  controller = new AbortController();
  const signal = controller.signal;
  activeRun = startDownload(signal, options).catch(err => {
    // A pause can arrive during initial manifest/cache verification, before the inner download catch.
    if (err?.name === 'AbortError') { set({ phase: 'paused', message: current ? manualMessage() : t('已停止预载。') }); return; }
    throw err;
  }).finally(() => {
    activeRun = null; controller = null; activeCheck = null;
    scheduleBackgroundCheck();
  });
  return activeRun;
}

async function startDownload(signal, { verifyCache = false, background = false, checkOnly = false } = {}) {
  if (!background) set({ phase: 'checking', message: t('正在检查已保存的资源…'), error: false, packProgress: null });
  const checkStart = performance.now();
  const ctx = await resourceContext();
  const manifestReady = performance.now();
  if (downloadBlocked() && !checkOnly || signal.aborted) { set({ phase: 'paused' }); return; }
  if (ctx.error || ctx.unsupported || ctx.empty) {
    const message = ctx.error || ctx.unsupported || t('服务器没有可预载的资源');
    set({ phase: 'error', message, error: true, supported: !ctx.unsupported });
    return;
  }
  const store = ctx.store;
  set({ supported: true, version: store.manifest.version });
  // registering an already-registered worker is a cheap no-op, so every start can retry a failed one. A failure here
  // does NOT stop the download (the page fills Cache Storage itself) — it only means nothing can be served offline.
  ensureWorker().catch((err) => {
    console.warn('[resources] service worker not registered — the cached assets cannot be served without the network', err);
    set({ worker: t('预载服务未启用（{0}），资源仍会下载，但不会从本机缓存读取。', { 0: err?.message || err }) });
  });
  // Full verification/repair must hold the same lock as SW writes and clear.
  let before;
  if (verifyCache) {
    if (checkBlockers.size) { set({ phase: 'paused' }); return; }
    activeCheck = background ? 'background' : 'manual';
    let result;
    try { result = await withDownloadLock(async () => {
      checkAbort(signal);
      const status = await store.status({ signal, headers: background ? 'unindexed' : 'all', background });
      checkAbort(signal);
      await store.reconcileRuntimeIndex(status, { signal });
      checkAbort(signal);
      if (status.complete) await store.prune(true, { signal });
      return { status };
    }); } finally { activeCheck = null; }
    if (result.busy) { await watchOtherTab(store); return; }
    before = result.status;
    backgroundCheckNeeded = false;
  } else {
    before = await store.status({ verifyCache: false });
  }
  console.info('[resources] preload check timings', { manifestMs: manifestReady - checkStart,
    ...before.checkTimings, background, durationMs: performance.now() - checkStart, cached: before.count, files: before.total });
  if (downloadBlocked() && !checkOnly || signal.aborted) { set({ phase: 'paused' }); return; }
  const ready = selectionComplete(before);
  set({ ...counters(before), phase: ready ? 'ready' : 'download',
    message: ready ? !verifyCache ? t('已读取本机缓存索引，稍后在后台核对缓存。')
      : optional || skins ? t('所选资源已齐全。') : t('必备资源已预载完成；可选资源按需加载。') : '' });
  if (ready) {
    if (!verifyCache) scheduleBackgroundCheck();
    return;
  }
  if (checkOnly) { set({ phase: 'paused', message: manualMessage() }); return; }
  // Downloads already obtain an authoritative missing set; don't add a second
  // full scan here on top of ResourceStore.download().
  const onProgress = (p) => {
    if (p.phase === 'transport') {
      set({ ...(p.status ? counters(p.status) : {}), packProgress: p.progress });
      return;
    }
    if (p.phase === 'transport-done') {
      set({ packProgress: null });
      return;
    }
    set({ packProgress: null });
    // "整理" instead of "下载" when the files came out of an older cache: nothing is being fetched (store.js 的迁移).
    const message = p.adopted > 0 && p.downloaded === 0 ? t('正在整理已保存的资源（无需重新下载）…') : '';
    set({ ...counters(p), phase: 'download', failed: p.failed, error: false, message });
  };
  try {
    let failed = 0;
    // All selected packs first, then per-file gaps in essential-first order.
    const outcome = await withDownloadLock(async () => {
      checkAbort(signal);
      const include = (file) => file.tier === TIER_ESSENTIAL
        || ((optional || skins) && selectedResourceGroup(resourceGroup(file), optional, voiceLang, skins));
      // Build all selected transport plans before the per-file fallback. This
      // prevents a slow essential-file lane from delaying the skin packs.
      const packTiers = optional || skins ? [TIER_ESSENTIAL, TIER_REST] : [TIER_ESSENTIAL];
      await preloadTransportPacks(store, ctx.packs, packTiers, signal, onProgress, include);
      failed += (await store.download({ tiers: [TIER_ESSENTIAL], signal, onProgress, verifyCache: !checkBlockers.size })).failed;
      checkAbort(signal);
      if (optional || skins) {
        failed += (await store.download({ tiers: [TIER_REST], signal, onProgress, includeFile: include, verifyCache: !checkBlockers.size })).failed;
      }
      return { busy: false };
    });
    if (outcome.busy) { await watchOtherTab(store); return; }
    checkAbort(signal);
    const after = await store.status({ verifyCache: false, signal });
    checkAbort(signal);
    set({
      ...counters(after),
      phase: selectionComplete(after) ? 'ready' : 'error',
      failed,
      error: !selectionComplete(after),
      message: !optional && !skins && selectionComplete(after) ? t('必备资源已预载完成；可选资源按需加载。') : after.complete
        ? t('资源已全部预载完成（{0}）。', { 0: formatBytes(after.bytes) })
        : selectionComplete(after) ? t('所选资源已齐全。') : t('已保存 {count}/{total} 个文件；未完成的会在下次开启时重试。', { count: after.count, total: after.total }),
    });
    backgroundCheckNeeded = true;
    scheduleBackgroundCheck();
  } catch (err) {
    if (err?.name === 'AbortError') {
      // Do not begin a cache-key scan while the battle is taking over the page.
      const now = combatPaused || checkBlockers.size ? null : await store.status({ verifyCache: false }).catch(() => null);
      set({ ...(now ? counters(now) : {}), phase: 'paused', message: current ? t('预载已暂停，已保存的资源会保留。') : t('已停止预载。') });
      return;
    }
    const message = err?.name === 'QuotaExceededError' || /quota|空间不足/i.test(String(err?.message || ''))
      ? t('浏览器存储空间不足：已保存的文件保留，可删除本机游戏资源后重试。')
      : t('预载失败：{0}', { 0: err?.message || err });
    const now = await store.status({ verifyCache: false }).catch(() => null);
    set({ ...(now ? counters(now) : {}), phase: 'error', message, error: true });
  }
}

/** Prefer a category pack for a first fill; small updates remain per-file incremental. */
async function preloadTransportPacks(store, packs, tiers, signal, onProgress, includeFile = () => true) {
  if (!Array.isArray(packs) || !packs.length) return;
  const status = await store.status({ verifyCache: false });
  const current = new Map(store.files.map((file) => [store.keyOf(file.url), file]));
  const plans = [];
  for (const pack of packs) {
    checkAbort(signal);
    if (!tiers.includes(pack.tier)) continue;
    const candidates = pack.files.map((entry) => ({ entry, file: current.get(store.keyOf(entry.url)) }))
      .filter(({ entry, file }) => file && file.hash === entry.hash
        && (file.size == null || file.size === entry.size) && file.tier === pack.tier && includeFile(file))
      .map(({ file }) => file);
    const selectedBytes = candidates.reduce((sum, file) => sum + (file.size || 0), 0);
    const missingBytes = candidates.reduce((sum, file) => status.present.has(store.keyOf(file.url)) ? sum : sum + (file.size || 0), 0);
    if (!selectedBytes || missingBytes < selectedBytes * 0.25) continue;
    plans.push({ pack, candidates });
  }
  if (!plans.length) return;

  const [{ fetchTransportPack }, { resourcePath }] = await Promise.all([import('./transport.js'), import('./archive.js')]);
  const controller = new AbortController();
  const abort = () => controller.abort(signal.reason);
  if (signal.aborted) abort();
  else signal.addEventListener('abort', abort, { once: true });
  const loadedByPack = new Map(plans.map(({ pack }) => [pack.id, 0]));
  const totalBytes = plans.reduce((sum, { pack }) => sum + pack.size, 0);
  let activeDownloads = 0;
  let importing = null;
  let lastSpeedAt = performance.now();
  let lastSpeedBytes = 0;
  let transferredBytes = 0;
  let speedBytesPerSecond = 0;
  const publish = (status = null) => {
    const loaded = [...loadedByPack.values()].reduce((sum, value) => sum + value, 0);
    const now = performance.now();
    const elapsed = now - lastSpeedAt;
    if (elapsed >= 250) {
      speedBytesPerSecond = Math.max(0, (transferredBytes - lastSpeedBytes) * 1000 / elapsed);
      lastSpeedAt = now;
      lastSpeedBytes = transferredBytes;
    }
    onProgress?.({ phase: 'transport', status, progress: { downloadedBytes: loaded, totalBytes,
      speedBytesPerSecond, activeDownloads, importing } });
  };
  publish();

  // A one-package handoff keeps extracted payload memory bounded while allowing
  // the next ZIP request/parser to run alongside the current cache import.
  const ready = new AsyncQueue(0);
  const consumer = (async () => {
    for await (const result of ready) {
      checkAbort(controller.signal);
      const total = result.entries.length;
      let done = 0;
      importing = { id: result.pack.id, done, totalFiles: total };
      publish();
      const outcome = await store.importTransportPack(result.entries, { signal: controller.signal,
        onProgress: (progress) => {
          done = progress.done;
          importing = { id: result.pack.id, done, totalFiles: total };
          publish();
        } });
      if (outcome.imported) console.info('[resources] transport pack imported', { id: result.pack.id, imported: outcome.imported });
      importing = null;
      publish(await store.status({ verifyCache: false }));
    }
  })().catch((error) => {
    controller.abort(error);
    ready.close(error);
    throw error;
  });
  // Attach a rejection handler immediately: a quota failure may precede the
  // producer Promise.all settling while fetches are still being aborted.
  void consumer.catch(() => {});

  let nextPlan = 0;
  const worker = async () => {
    while (true) {
      checkAbort(controller.signal);
      const plan = plans[nextPlan++];
      if (!plan) return;
      const { pack, candidates } = plan;
      activeDownloads++;
      publish();
      try {
        const selectedPaths = new Set(candidates.map((file) => resourcePath(file.url)));
        let previousLoaded = 0;
        const payload = await fetchTransportPack(pack, { signal: controller.signal,
          selectedPaths,
          onProgress: (loaded) => {
            transferredBytes += Math.max(0, loaded - previousLoaded);
            previousLoaded = loaded;
            loadedByPack.set(pack.id, loaded);
            publish();
          } });
        const selected = new Map(candidates.map((file) => [store.keyOf(file.url), file]));
        const entries = payload.map(({ row, bytes }) => ({ file: selected.get(store.keyOf(row.url)), bytes }))
          .filter((entry) => entry.file);
        await ready.push({ pack, entries });
      } catch (error) {
        if (controller.signal.aborted) throw error;
        console.warn('[resources] transport pack unavailable; falling back to file downloads', pack.id, error);
      } finally {
        activeDownloads--;
        publish();
      }
    }
  };

  const workers = Array.from({ length: Math.min(2, plans.length) }, () => worker());
  try {
    await Promise.all(workers);
    ready.close();
    await consumer;
  } catch (error) {
    controller.abort(error);
    ready.close(error);
    await Promise.allSettled(workers);
    await consumer.catch(() => {});
    throw error;
  } finally {
    signal.removeEventListener('abort', abort);
    onProgress?.({ phase: 'transport-done' });
  }
}

class AsyncQueue {
  constructor(capacity = 1) {
    this.capacity = capacity;
    this.items = [];
    this.readers = [];
    this.writers = [];
    this.closed = false;
    this.error = null;
  }
  push(value) {
    if (this.closed) return Promise.reject(this.error || new Error('资源分包导入队列已关闭'));
    if (this.readers.length) { this.readers.shift()({ value, done: false }); return Promise.resolve(); }
    if (this.items.length < this.capacity) { this.items.push(value); return Promise.resolve(); }
    return new Promise((resolve, reject) => this.writers.push({ value, resolve, reject }));
  }
  next() {
    if (this.items.length) {
      const value = this.items.shift();
      const writer = this.writers.shift();
      if (writer) { this.items.push(writer.value); writer.resolve(); }
      return Promise.resolve({ value, done: false });
    }
    if (this.writers.length) {
      const writer = this.writers.shift();
      writer.resolve();
      return Promise.resolve({ value: writer.value, done: false });
    }
    if (this.error) return Promise.reject(this.error);
    if (this.closed) return Promise.resolve({ value: undefined, done: true });
    return new Promise((resolve) => this.readers.push(resolve));
  }
  close(error = null) {
    if (this.closed) return;
    this.closed = true;
    this.error = error;
    for (const writer of this.writers.splice(0)) writer.reject(error || new Error('资源分包导入队列已关闭'));
    for (const reader of this.readers.splice(0)) error
      ? reader(Promise.reject(error))
      : reader({ value: undefined, done: true });
  }
  [Symbol.asyncIterator]() { return this; }
}

/** Stop downloading (keeps what is cached). */
export function pauseResources() {
  manualPaused = true;
  resumeAfterCombat = false;
  set({ manualPaused });
  cancelBackgroundCheck?.();
  cancelOtherTabWatch?.();
  archiveController?.abort();
  if (controller) {
    controller.abort();
    set({ message: t('正在暂停…') });
  }
  else if (current && !state.archive) set({ phase: 'paused', message: manualMessage() });
}

/** ZIP support stays out of the initial module graph. An import can be started before enabling network preloading. */
export async function importResources(file, { onImported } = {}) {
  const outcome = await transferArchive('import', file);
  // Persist the UI setting after a successful import, then enable/resume the selected incremental downloads.
  onImported?.();
  backgroundCheckNeeded = true;
  manualPaused = false;
  set({ manualPaused });
  if (current && combatPaused) resumeAfterCombat = true;
  const run = current ? start() : syncResources(true);
  void run.catch((err) => console.warn('[resources] enable after import failed', err));
  return outcome;
}

export function exportResources() {
  return transferArchive('export');
}

function transferArchive(kind, file) {
  cancelBackgroundCheck?.();
  if (transferPromise) return Promise.reject(new Error('资源包正在处理中'));
  // Stop the whole two-tier run, not just the currently active store.download() call.
  controller?.abort();
  archiveController = new AbortController();
  const signal = archiveController.signal;
  set({ archive: kind, archivePhase: '', archivePercent: 0, archiveGroup: '',
    message: kind === 'import' ? t('正在准备导入资源包…') : t('正在准备导出资源包…'), error: false });
  transferPromise = (async () => {
    if (activeRun) await activeRun;
    const ctx = await resourceContext();
    if (!ctx.store) throw new Error(ctx.error || ctx.unsupported || '服务器没有可预载的资源');
    checkAbort(signal);
    const outcome = await withDownloadLock(async () => {
      if (kind === 'export') set(counters(await ctx.store.status({ verifyCache: false, signal })));
      const archive = await import('./archive.js');
      checkAbort(signal);
      let lastTime = -Infinity;
      let lastPhase = '';
      const onProgress = (p) => {
        const now = performance.now();
        // Keep hashing/cache writes running at full speed. UI and category aggregation run at most twice a second;
        // phase boundaries and completion always publish immediately, without timers that could outlive the job.
        if (p.phase === lastPhase && p.done < p.total && now - lastTime < 500) return;
        lastTime = now;
        lastPhase = p.phase;
        const percent = p.total > 0 ? Math.min(100, Math.floor(p.done * 100 / p.total)) : 100;
        const status = p.getStatus?.();
        set({ ...(status ? counters(status) : {}), archivePhase: p.phase, archivePercent: percent,
          archiveGroup: p.file ? resourceGroup(p.file) : '',
          message: t('{0}资源包：{percent}%', { 0: p.phase === 'export' ? t('正在导出') : p.phase === 'verify' ? t('正在校验') : t('正在导入'), percent }) });
      };
      return kind === 'import'
        ? archive.importResourceZip(ctx.store, file, { signal, onProgress,
          onDiagnostics: (timings) => console.info('[resources] ZIP import timings', timings) })
        : archive.exportResourceZip(ctx.store, { signal, onProgress });
    });
    if (outcome.busy) throw new Error('另一个标签页正在处理资源，请暂停后重试');
    checkAbort(signal);
    const status = kind === 'import' ? outcome : await ctx.store.status({ verifyCache: false, signal });
    const missing = resourceSelection(status, optional, voiceLang, skins).selectedMissing;
    set({ ...counters(status), failed: 0, phase: selectionComplete(status) ? 'ready' : 'paused',
      message: kind === 'export'
        ? t('已导出 {count} 个资源文件。', { count: outcome.count })
        : t('已导入 {imported} 个资源文件，跳过 {skippedPackage} 个不适用的资源；{2}', { imported: outcome.imported, skippedPackage: outcome.skippedPackage, 2: missing === 0 ? t('所选资源已齐全。') : t('所选资源还需下载 {missing} 个文件。', { missing }) }) });
    if (kind === 'import') {
      await ensureWorker().catch((err) => set({ worker: t('预载服务未启用（{0}）', { 0: err?.message || err }) }));
    }
    checkAbort(signal);
    return outcome;
  })().catch(async (err) => {
    const ctx = await resourceContext();
    // Cancellation/errors must also release the manager without waiting for a
    // full response scan. Successful writes have already flushed their index.
    const status = await ctx.store?.status({ verifyCache: false }).catch(() => null);
    const aborted = err?.name === 'AbortError';
    set({ ...(status ? counters(status) : {}), phase: aborted ? 'paused' : 'error', error: !aborted,
      message: aborted ? t('资源包处理已取消，已保存的资源保留。')
        : isQuotaError(err) || /空间不足/i.test(String(err?.message || '')) ? t('浏览器存储空间不足，已保存的资源保留，可清理后重试。')
          : t('资源包{0}失败：{1}', { 0: kind === 'import' ? t('导入') : t('导出'), 1: err?.message || err }) });
    throw err;
  }).finally(() => {
    archiveController = null;
    transferPromise = null;
    set({ archive: '', archivePhase: '', archiveGroup: '' });
  });
  return transferPromise;
}

/**
 * Delete every cached resource (all versions) and stop.
 */
export async function clearResources() {
  manualPaused = true;
  resumeAfterCombat = false;
  set({ manualPaused });
  cancelBackgroundCheck?.();
  cancelOtherTabWatch?.();
  controller?.abort();
  archiveController?.abort();
  if (activeRun) await activeRun;
  if (transferPromise) { try { await transferPromise; } catch { /* cancelled */ } }
  const ctx = await resourceContext();
  // a run that was mid-file finishes (or aborts) before the caches go away, so nothing lands after the clear
  if (ctx.store?.running) { try { await ctx.store.running; } catch { /* aborted — nothing to keep */ } }
  const outcome = await withDownloadLock(async () => {
    if (ctx.store) await ctx.store.clear();
    else if (globalThis.caches) {
      const names = await globalThis.caches.keys();
      await Promise.all(names.filter((n) => n.startsWith(CACHE_PREFIX)).map((n) => globalThis.caches.delete(n)));
    }
    return { busy: false };
  });
  if (outcome.busy) {
    set({ message: t('另一个标签页正在处理资源，请暂停后再清理。') });
    return;
  }
  set({
    done: 0, tier1Done: 0, tier2Done: 0, bytes: 0, failed: 0, complete: false, error: false, cacheVerified: true,
    phase: current ? 'paused' : 'off',
    message: t('已删除本机保存的游戏资源。'),
    selectionComplete: false,
    ...resourceSelection({ groups: state.groups.map((g) => ({ ...g, present: 0, bytes: 0 })) }, optional, voiceLang, skins),
  });
}

/** Opening the manager is an index-only read, including when preload is off. */
export async function inspectResources() {
  if (combatPaused) { if (current && !state.archive) set({ phase: 'paused' }); return; }
  if (activeRun || transferPromise) return;
  const revision = runRevision;
  const ctx = await resourceContext();
  if (!ctx.store) {
    set({ phase: 'error', supported: !ctx.unsupported, error: true, message: ctx.error || ctx.unsupported || t('服务器没有可预载的资源') });
    contextPromise = null;
    return;
  }
  try {
    const status = await ctx.store.status({ verifyCache: false });
    if (revision !== runRevision || activeRun || transferPromise) return;
    set({ ...counters(status), version: ctx.manifest.version, supported: true,
      phase: current && (combatPaused || manualPaused) ? 'paused' : selectionComplete(status) ? 'ready' : 'paused',
      message: current && !manualPaused && !checkBlockers.size
        ? t('已读取本机缓存索引，稍后在后台核对缓存。') : t('已读取本机缓存索引。'), error: false });
    scheduleBackgroundCheck();
  } catch (err) {
    if (revision !== runRevision) return;
    set({ phase: 'error', error: true, message: t('无法读取本机资源缓存：{0}', { 0: err?.message || err }) });
  }
}
