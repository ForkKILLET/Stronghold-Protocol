import { GEO } from '../../../../shared/constants.js';
import { arenaField, arenaViewOf } from '../arenaView.js';

const fields = {
  normal: { rect: GEO.NORMAL_RECT, cache: new WeakMap() },
  unite: { rect: GEO.UNITE_RECT, cache: new WeakMap() },
  boss: { rect: GEO.BOSS_RECT, cache: new WeakMap() },
};

export function presentationStage(stage, kind, origin = null) {
  if (!stage || stage.arenaView) return stage;
  const view = arenaViewOf(kind, origin);
  if (stage.arena) return arenaField(stage, view);
  const { rect, cache } = fields[view];
  if (cache.has(stage)) return cache.get(stage);
  const inField = ([row, col]) => row >= rect.r0 && row <= rect.r1 && col >= rect.c0 && col <= rect.c1;
  const devices = (stage.devices || []).filter(d => d.role !== 'turret' || d.rangeTiles?.some(inField));
  const out = devices.length === (stage.devices || []).length ? stage : { ...stage, devices };
  cache.set(stage, out);
  return out;
}
