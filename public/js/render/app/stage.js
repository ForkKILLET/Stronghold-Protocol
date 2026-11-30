import { GEO } from '../../../../shared/constants.js';

// Presentation grids retain Regulation's native right preview and single-row unite bench. Simulation,
// preparation input and replay coordinates stay canonical; the displayed battle road cells keep their coordinates.
const fields = {
  normal: { layout: 'normal-right-preview', rect: GEO.NORMAL_RECT, cache: new WeakMap() },
  unite: { layout: 'unite-single-bench', rect: GEO.UNITE_RECT, cache: new WeakMap() },
  boss: { layout: null, rect: GEO.BOSS_RECT, cache: new WeakMap() },
};

export function presentationStage(stage, kind) {
  if (!stage || stage.arenaView) return stage;
  const field = ['bossPrep', 'boss', 'hidden'].includes(kind) ? 'boss' : kind === 'unite' ? 'unite' : 'normal';
  const { rect, cache, layout: presentationLayout } = fields[field];
  if (cache.has(stage)) return cache.get(stage);
  const layout = presentationLayout && stage.renderLayouts?.[field];
  const inField = ([row, col]) => row >= rect.r0 && row <= rect.r1 && col >= rect.c0 && col <= rect.c1;
  const devices = (stage.devices || []).filter(d => {
    // The generated cannon unload route starts at the same fixed landing tile the simulator uses.
    if (d.role === 'cannon' && d.cannon?.route?.start) return inField(d.cannon.route.start);
    // Regulation's native sub-fields only place the wind machines that serve that field.
    // In 盟约, the machines under the bench are visible scenery (playtest #5).
    if (d.role === 'turret' || (d.role === 'blower' && stage.renderLayouts)) return d.rangeTiles?.some(inField);
    if (!layout) return true;
    return field === 'unite' ? d.pos?.[0] >= 8 : d.pos?.[0] <= 6 || d.pos?.[1] <= 10;
  });
  let out = devices.length === (stage.devices || []).length ? stage : { ...stage, devices };
  if (layout) {
    out = { ...stage, rows: layout.rows.map((row, r) => r <= 6 ? stage.rows[r] : row),
      tiles: { ...stage.tiles, ...layout.tiles }, presentationLayout, devices };
    if (field === 'normal') out.config = { ...stage.config, ...layout.config };
  }
  cache.set(stage, out);
  return out;
}
