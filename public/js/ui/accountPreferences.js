import { ACCOUNT_PREF_KEYS, legacyDiyPrefKeys, validAccountPreference } from '../../../shared/accountPreferences.js';
import { cleanSkins } from '../../../shared/skins.js';
import { cleanPlayerCard } from '../../../shared/playerCard.js';
import { loadPref, savePref, subscribePrefs, store, createStore } from '../store.js';
import { reloadLoadoutPreference, migrateSettings } from './loadoutSync.js';
import { parseStored, parseStoredByChar, parseStoredOps, toStored, toStoredV1 } from './loadoutModel.js';
import { parseStoredOwnership, parseStoredOwnershipChars, toStoredOwnership, toStoredOwnershipV1 } from './ownershipModel.js';
import { parseStoredDiy, toStoredDiy } from './diyModel.js';
import { favoriteOperators } from './gameToolsModel.js';
import { skinsStore } from './skins.js';
import { cardStore } from './playerCard.js';
import { profileStore, userRequest } from './profile.js';

const META = 'accountPreferencesSync';
const PATH = '/api/user/preferences';
export const accountPreferenceStatus = createStore({ status: 'idle' });

function canonical(key, raw) {
  if (key === 'loadout') return raw?.v === 2 ? toStored(parseStoredByChar(raw), parseStoredOps(raw), parseStored(raw)) : toStoredV1(parseStored(raw), parseStoredOps(raw));
  if (key === 'ownership') return raw?.v === 2 ? toStoredOwnership(parseStoredOwnershipChars(raw), raw.notOwned) : toStoredOwnershipV1(parseStoredOwnership(raw));
  if (key === 'skins') return cleanSkins(raw);
  if (key === 'room.card') return cleanPlayerCard(raw);
  if (key === 'cardCounter') return { v: 1, favorites: favoriteOperators(raw) };
  return toStoredDiy(parseStoredDiy(raw));
}
function apply(key, value) {
  savePref(key, value, false);
  if (key === 'skins') skinsStore.set({ entries: cleanSkins(value) });
  else if (key === 'room.card') cardStore.set(cleanPlayerCard(value));
  else if (key !== 'cardCounter') reloadLoadoutPreference(key, value);
}

/**
 * Per-category optimistic synchronization. Pending edits survive a reload; a newer server revision
 * wins a same-category conflict. No category is seeded merely because a new browser has defaults.
 */
export async function installAccountPreferences(user, { previousUserId = null,
  request = userRequest, read = loadPref, write = savePref, hydrate = apply,
  subscribe = subscribePrefs, afterHydrate = migrateSettings, active = () => !!store.get().room?.inMatch,
  currentUser = () => profileStore.get().user?.id, status = value => accountPreferenceStatus.set({ status: value }),
  events = globalThis.window, doc = globalThis.document } = {}) {
  if (!user?.id) return () => {};
  const id = user.id;
  const saved = read(META, null);
  const owner = saved?.owner || previousUserId;
  const sameOwner = !owner || owner === id;
  const meta = { owner: id, revisions: sameOwner ? { ...saved?.revisions } : {}, dirty: sameOwner ? { ...saved?.dirty } : {} };
  const persist = () => write(META, meta, false);
  let stopped = false, busy = false, timer = null;
  let initialized = false;
  const live = () => !stopped && currentUser() === id;
  const revisions = meta.revisions, dirty = meta.dirty;
  const pendingValues = new Map();
  const deferredConflicts = new Set();
  const localValue = key => pendingValues.has(key) ? pendingValues.get(key) : read(key, null);
  const forget = key => { delete dirty[key]; pendingValues.delete(key); };

  // A different account in the same origin must never inherit a previous account's choices.
  if (!sameOwner) {
    for (const key of ACCOUNT_PREF_KEYS.flatMap(legacyDiyPrefKeys)) write(key, null, false);
    for (const key of ACCOUNT_PREF_KEYS) hydrate(key, null);
  }
  persist();
  const schedule = (ms = 500) => {
    if (!live()) return;
    clearTimeout(timer);
    timer = setTimeout(() => { timer = null; void sync(); }, ms);
  };
  const off = subscribe((key, value) => {
    if (!live() || !ACCOUNT_PREF_KEYS.includes(key)) return;
    const cleaned = canonical(key, value);
    if (!validAccountPreference(key, cleaned)) return;
    pendingValues.set(key, cleaned);
    if (!Object.hasOwn(dirty, key)) dirty[key] = revisions[key] ?? null;
    persist();
    status('pending');
    schedule();
  });

  async function sync() {
    if (!live() || busy) return;
    busy = true;
    try {
      // While playing, flush edits but don't pull other devices' choices into a running match.
      if (!initialized || !active()) {
        const result = await request(PATH);
        if (!live()) return;
        if (result.userId !== id) { status('offline'); return; }
        deferredConflicts.clear();
        for (const key of ACCOUNT_PREF_KEYS) {
          const remote = result.preferences?.[key];
          const revision = remote?.revision || 0;
          let local = localValue(key);
          if (!remote && local === null && !initialized) {
            // Seed the season key once. Keep a pending patch edit unless another device superseded it.
            for (const alias of legacyDiyPrefKeys(key)) {
              const old = result.preferences?.[alias];
              const browser = read(alias, null);
              const pendingEdit = Object.hasOwn(dirty, alias) && (dirty[alias] ?? 0) === (old?.revision ?? 0);
              for (const candidate of pendingEdit ? [browser, old?.value] : [old?.value, browser]) {
                if (!validAccountPreference(alias, candidate)) continue;
                local = canonical(key, candidate);
                break;
              }
              if (local !== null) { hydrate(key, local); break; }
            }
          }
          const pending = Object.hasOwn(dirty, key);
          if (remote && (!pending || dirty[key] !== revision)) {
            if (!validAccountPreference(key, remote.value)) continue;
            forget(key);
            revisions[key] = revision;
            if (JSON.stringify(local) !== JSON.stringify(remote.value)) hydrate(key, remote.value);
          } else if (!remote && local !== null && (!initialized || pending)) {
            // First visit: only explicit existing data is migrated, not module defaults.
            dirty[key] = 0;
          }
          revisions[key] = revision;
        }
        for (const key of Object.keys(dirty)) if (!ACCOUNT_PREF_KEYS.includes(key)) forget(key);
        initialized = true;
        persist();
        void afterHydrate();
      }
      for (const key of ACCOUNT_PREF_KEYS) {
        if (!live() || !Object.hasOwn(dirty, key) || deferredConflicts.has(key)) continue;
        const value = canonical(key, localValue(key));
        const revision = revisions[key] || 0;
        if (!validAccountPreference(key, value)) { forget(key); persist(); continue; }
        try {
          const result = await request(PATH, { userId: id, key, revision, value });
          if (!live()) return;
          revisions[key] = result.revision;
          if (JSON.stringify(canonical(key, localValue(key))) === JSON.stringify(value)) forget(key);
          else dirty[key] = result.revision;
          persist();
        } catch (err) {
          if (err.userCode !== 'PREFERENCE_CONFLICT') throw err;
          const remote = err.result?.current;
          if (remote && validAccountPreference(key, remote.value)) {
            // Defer remote changes while in a match; the next lobby pull resolves the conflict.
            if (active()) { deferredConflicts.add(key); continue; }
            forget(key); revisions[key] = remote.revision;
            hydrate(key, remote.value); persist();
          } else throw err;
        }
      }
      status(Object.keys(dirty).length ? 'pending' : 'synced');
    } catch {
      if (live()) status('offline');
    } finally {
      busy = false;
      if (live() && Object.keys(dirty).some(key => !deferredConflicts.has(key))) schedule(5000);
    }
  }
  const wake = () => { if (!doc?.hidden) schedule(100); };
  events?.addEventListener('online', wake);
  events?.addEventListener('focus', wake);
  doc?.addEventListener('visibilitychange', wake);
  await sync();
  const interval = events ? setInterval(wake, 30000) : null;
  return () => {
    stopped = true; clearTimeout(timer); clearInterval(interval); off();
    events?.removeEventListener('online', wake); events?.removeEventListener('focus', wake);
    doc?.removeEventListener('visibilitychange', wake);
  };
}
