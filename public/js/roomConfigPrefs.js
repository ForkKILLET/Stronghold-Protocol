import { normalizePrepMultiplier } from '../../shared/prepTime.js';
import { normalizeBattleSpeed, normalizeHiddenCoreRule, normalizePauseMode } from '../../shared/roomOptions.js';
import { loadPref, savePref } from './store.js';

function normalizeRoomConfig(mode, value) {
  const battleSpeed = normalizeBattleSpeed(value?.battleSpeed);
  if (mode === 'solo') return { battleSpeed };
  return {
    battleSpeed,
    prepMultiplier: normalizePrepMultiplier(value?.prepMultiplier),
    pauseMode: normalizePauseMode(value?.pauseMode, 'veto'),
    hiddenCoreRule: normalizeHiddenCoreRule(value?.hiddenCoreRule),
    aiTakeoverEnabled: typeof value?.aiTakeoverEnabled === 'boolean' ? value.aiTakeoverEnabled : null,
  };
}

export function loadRoomConfig(mode) {
  return normalizeRoomConfig(mode, loadPref(`lobby.roomConfig.${mode}`, null));
}

export function rememberRoomConfig(mode, options) {
  savePref(`lobby.roomConfig.${mode}`, normalizeRoomConfig(mode, { ...loadRoomConfig(mode), ...options }));
}
