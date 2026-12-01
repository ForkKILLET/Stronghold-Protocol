import { versionById } from './versions.js';

export const BATTLE_SPEEDS = Object.freeze([1, 2, 3, 4]);
export const isBattleSpeed = (v) => v == null || BATTLE_SPEEDS.includes(v);
export const normalizeBattleSpeed = (v) => BATTLE_SPEEDS.includes(v) ? v : 2;

export const PAUSE_MODES = Object.freeze(['vote', 'veto']);
export const isPauseMode = (v) => v === undefined || PAUSE_MODES.includes(v);
export const normalizePauseMode = (v, fallback = 'vote') => PAUSE_MODES.includes(v) ? v : fallback;

export const HIDDEN_CORE_RULES = Object.freeze(['layers', 'peak', 'none']);
export const isHiddenCoreRule = (v) => v === undefined || HIDDEN_CORE_RULES.includes(v);
export const normalizeHiddenCoreRule = (v, fallback = 'layers') => HIDDEN_CORE_RULES.includes(v) ? v : fallback;
export const allowsHiddenCoreRule = (mode, version) => mode === 'coop' && versionById(version)?.family === 'regulation';
