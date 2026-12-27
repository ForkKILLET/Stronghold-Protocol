// Explicit allowlist: browser preferences only. Account data, identity, caches, local history,
// and pending battle uploads are deliberately outside the file format.
import { DEFAULT_SETTINGS, sanitizeSettings } from './gameLogic/settings.js';
import { sanitizeShortcuts } from './gameLogic/shortcuts.js';
import { N_ } from '../../../shared/i18n.js';

export const LOCAL_SETTINGS_KIND = 'stronghold.local-settings';
export const LOCAL_SETTINGS_MAX = 256 * 1024;
export const LOCAL_GROUPS = [
  { id: 'interface', label: N_('界面'), fields: ['textSize', 'skipStartup'],
    prefs: ['lang', 'screenFit', 'loadout.view', 'pdb.view', 'pdb.tab', 'sweep.tab', 'communication.position'] },
  { id: 'audio', label: N_('声音'), fields: ['bgm', 'sfx', 'voice', 'voiceLang', 'voiceNative', 'voiceSubtitles', 'voiceSubtitleMode', 'voiceOverrides', 'muted'], prefs: [] },
  { id: 'battle', label: N_('战斗显示'), fields: ['damageNumbers', 'officialDamageNumbers', 'ammoEnergyCount', 'bondTimers', 'watchDuringBattle', 'deploymentZoom', 'quality', 'officialFx', 'fpsLimit'],
    prefs: ['gameTools', 'leaderRankAuto', 'leaderRankMode'] },
  { id: 'controls', label: N_('操作'), fields: ['fullscreenWakeLock', 'shopFoldRewardHint'], prefs: ['shortcuts'] },
  { id: 'appearance', label: N_('个性化'), fields: ['otherSkins', 'skinsEnabled', 'uiTheme', 'themeMotion', 'themeOwnUi', 'classicUi', 'shopMarkSkill', 'shopMarkStandIn', 'shopMarkProgress', 'officialRegulationHud', 'arknightsCursor'],
    prefs: ['hub.backdrop', 'lobby.media', 'emoteTheme', 'cosmetics', 'ui-plugins', 'ui-recommend'] },
  { id: 'lobby', label: N_('房间配置'), fields: [], prefs: ['lobby.version', 'lobby.mode', 'lobby.ladderMode', 'lobby.difficulty', 'lobby.soloUnlimited', 'lobby.aiPicksLast', 'lobby.roomConfig.solo', 'lobby.roomConfig.coop', 'lobby.plugins'] },
  { id: 'resources', label: N_('资源与反馈'), fields: ['preload', 'preloadOptional', 'preloadVoiceLang', 'preloadSkins', 'performanceProbe'], prefs: [] },
];
const plain = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const ownKeys = (v, keys) => plain(v) && Object.keys(v).every(k => keys.includes(k));
const str = v => v === null || typeof v === 'string' && v.length <= 128;
const bool = v => v === null || typeof v === 'boolean';
const ids = v => v === null || Array.isArray(v) && v.length <= 160 && v.every(x => typeof x === 'string' && /^[A-Za-z0-9_.:-]{1,128}$/.test(x));
const objectPrefs = {
  screenFit: ['l','r','t','b','ui'],
  'communication.position': ['x','y'],
  gameTools: ['v','pinned'],
  shortcuts: [...Object.keys(sanitizeShortcuts(null)), 'pause'], // allow legacy imports; sanitizeShortcuts migrates custom bindings
  'hub.backdrop': ['theme','dim','blur','overlay','motion'],
  'lobby.media': ['backdrop','music','dim','scene'],
  'lobby.roomConfig.solo': ['battleSpeed'],
  'lobby.roomConfig.coop': ['battleSpeed','prepMultiplier','pauseMode','hiddenCoreRule','aiTakeoverEnabled'],
};
const boolPrefs = ['leaderRankAuto','lobby.soloUnlimited','lobby.aiPicksLast'];
const listPrefs = ['cosmetics','ui-plugins','ui-recommend'];
const pluginList = v => Array.isArray(v) && v.length <= 32 && v.every(p => typeof p === 'string'
  || ownKeys(p, ['id','settings']) && typeof p.id === 'string' && (p.settings === undefined || plain(p.settings)
    && Object.values(p.settings).every(x => ['string','number','boolean'].includes(typeof x))));
const prefValid = (key, v) => v === null || (key === 'lobby.plugins'
  ? pluginList(v) || ownKeys(v, ['v','plugins']) && v.v === 1 && pluginList(v.plugins)
  : Object.hasOwn(objectPrefs, key) ? ownKeys(v, objectPrefs[key]) : boolPrefs.includes(key) ? bool(v) : listPrefs.includes(key) ? ids(v) : str(v));
// Bound nesting and forbid special property names even inside a plugin selection or a voice override.
function safeJson(v, depth = 0) {
  if (depth > 8) return false;
  if (v === null || typeof v === 'boolean' || typeof v === 'number' && Number.isFinite(v)) return true;
  if (typeof v === 'string') return v.length <= 4096;
  if (Array.isArray(v)) return v.length <= 512 && v.every(x => safeJson(x, depth + 1));
  return plain(v) && Object.keys(v).length <= 512 && Object.entries(v).every(([k, x]) =>
    k.length <= 128 && !['__proto__','constructor','prototype'].includes(k) && safeJson(x, depth + 1));
}
const prefix = 'sp.pref.';
function read(storage, key) {
  try { return JSON.parse(storage.getItem(prefix + key)); } catch { return null; }
}

export function makeLocalSettingsBackup(storage, defaults = false) {
  const settings = sanitizeSettings(defaults ? null : read(storage, 'settings'));
  return { kind: LOCAL_SETTINGS_KIND, v: 1, groups: Object.fromEntries(LOCAL_GROUPS.map(g => [g.id, {
    settings: Object.fromEntries(g.fields.map(k => [k, settings[k]])),
    prefs: Object.fromEntries(g.prefs.map(k => {
      const raw = defaults ? null : read(storage, k);
      return [k, safeJson(raw) && prefValid(k, raw) ? k === 'shortcuts' && raw !== null ? sanitizeShortcuts(raw) : raw : null];
    })),
  }])) };
}

export function parseLocalSettingsBackup(text) {
  if (typeof text !== 'string' || new TextEncoder().encode(text).length > LOCAL_SETTINGS_MAX) throw new Error('SIZE');
  const value = JSON.parse(text);
  if (!ownKeys(value, ['kind','v','groups']) || value.kind !== LOCAL_SETTINGS_KIND || value.v !== 1
      || !safeJson(value) || !ownKeys(value.groups, LOCAL_GROUPS.map(g => g.id)) || !Object.keys(value.groups).length) throw new Error('FORMAT');
  for (const [id, group] of Object.entries(value.groups)) {
    const g = LOCAL_GROUPS.find(g => g.id === id);
    if (!ownKeys(group, ['settings','prefs']) || !ownKeys(group.settings, g.fields) || !ownKeys(group.prefs, g.prefs)
        || !Object.entries(group.prefs).every(([k,v]) => prefValid(k,v))) throw new Error('FORMAT');
    for (const [key, raw] of Object.entries(group.settings)) {
      const d = DEFAULT_SETTINGS[key];
      if (Array.isArray(d) ? !Array.isArray(raw) : typeof raw !== typeof d || typeof d === 'object' && !plain(raw)) throw new Error('FORMAT');
    }
  }
  return value;
}

/** Restore only selected groups, preserving unrelated local state and rolling back on a storage write failure. */
export function restoreLocalSettings(storage, backup, selected) {
  const settings = sanitizeSettings(read(storage, 'settings'));
  const updates = new Map();
  for (const g of LOCAL_GROUPS) {
    if (!selected.includes(g.id) || !Object.hasOwn(backup.groups, g.id)) continue;
    const group = backup.groups[g.id];
    for (const key of g.fields) if (Object.hasOwn(group.settings, key)) settings[key] = group.settings[key];
    for (const key of g.prefs) if (Object.hasOwn(group.prefs, key)) {
      const v = group.prefs[key];
      updates.set(prefix + key, v === null ? null : JSON.stringify(key === 'shortcuts' ? sanitizeShortcuts(v) : v));
    }
  }
  updates.set(prefix + 'settings', JSON.stringify(sanitizeSettings(settings)));
  const originals = new Map([...updates.keys()].map(key => [key, storage.getItem(key)]));
  const put = (key, value) => value === null ? storage.removeItem(key) : storage.setItem(key, value);
  try { for (const [key, value] of updates) put(key, value); }
  catch (err) { for (const [key, value] of originals) { try { put(key, value); } catch { /* storage unavailable */ } } throw err; }
}
