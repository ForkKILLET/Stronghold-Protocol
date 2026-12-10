// Account-scoped choices, independent of the current room and its validation/locking rules.
import { DEFAULT_VERSION, VERSIONS, versionSlug } from './versions.js';
import { isPotential, isCultivate } from './potential.js';
import { cleanSkins } from './skins.js';
import { cleanPlayerCard } from './playerCard.js';

export const ACCOUNT_PREF_KEYS = Object.freeze([
  'loadout', 'ownership', 'skins', 'room.card', 'cardCounter',
  ...VERSIONS.filter(v => v.family === 'covenant').map(v => v.id === DEFAULT_VERSION ? 'diy' : 'diy.' + versionSlug(v)),
]);
export const ACCOUNT_PREF_MAX = 64 * 1024;
const plain = v => v !== null && typeof v === 'object' && Object.getPrototypeOf(v) === Object.prototype;
const only = (v, keys) => plain(v) && Object.keys(v).every(k => keys.includes(k));
const safeId = v => typeof v === 'string' && /^[A-Za-z0-9_\-.:]{1,64}$/.test(v) && !['__proto__', 'prototype', 'constructor'].includes(v);
const safeMap = v => plain(v) && Object.keys(v).every(safeId);
const mapOf = (v, max, check) => safeMap(v) && Object.keys(v).length <= max && Object.values(v).every(check);
const int = (v, min, max) => Number.isInteger(v) && v >= min && v <= max;
const isLoadoutEntries = v => mapOf(v, 160, e => only(e, ['skill', 'module']) && Object.keys(e).length > 0
  && (e.skill === undefined || int(e.skill, 0, 9)) && (e.module === undefined || safeId(e.module)));
const isLoadoutOps = v => mapOf(v, 256, e => only(e, ['potential', 'cultivate']) && Object.keys(e).length > 0
  && (e.potential === undefined || isPotential(e.potential)) && (e.cultivate === undefined || isCultivate(e.cultivate)));
const isNotOwnedList = v => Array.isArray(v) && v.length <= 160 && v.every(safeId);
const isDiyPicks = v => mapOf(v, 12, e => e === null || only(e, ['charId','skillIndex','uniEquipId']) && safeId(e.charId)
  && (e.skillIndex == null || int(e.skillIndex, 0, 9)) && (e.uniEquipId == null || safeId(e.uniEquipId)));
const matches = (v, clean) => plain(v) && Object.keys(v).length === Object.keys(clean).length && Object.keys(clean).every(k => v[k] === clean[k]);

/** Validate the persisted formats, not the choices' legality in a particular season or plugin set. */
export function validAccountPreference(key, v) {
  if (!ACCOUNT_PREF_KEYS.includes(key) || !plain(v)) return false;
  if (key === 'loadout') return only(v, ['v', 'byChar', 'entries', 'ops'])
    && (v.v === 2 ? safeMap(v.byChar) && isLoadoutEntries(v.byChar) : v.v === 1 && v.entries !== undefined)
    && (v.entries === undefined || safeMap(v.entries) && isLoadoutEntries(v.entries))
    && (v.ops === undefined || safeMap(v.ops) && isLoadoutOps(v.ops));
  if (key === 'ownership') return only(v, ['v', 'notOwned', 'notOwnedChars'])
    && (v.v === 2 ? isNotOwnedList(v.notOwnedChars) && v.notOwnedChars.every(safeId) : v.v === 1 && v.notOwned !== undefined)
    && (v.notOwned === undefined || isNotOwnedList(v.notOwned) && v.notOwned.every(safeId));
  if (key === 'skins') return matches(v, cleanSkins(v));
  if (key === 'room.card') return matches(v, cleanPlayerCard(v));
  if (key === 'cardCounter') return only(v, ['v', 'favorites']) && v.v === 1
    && Array.isArray(v.favorites) && v.favorites.length <= 160 && v.favorites.every(id => typeof id === 'string' && /^char_[a-zA-Z0-9_]{1,59}$/.test(id));
  return only(v, ['v', 'picks']) && v.v === 1 && isDiyPicks(v.picks);
}
