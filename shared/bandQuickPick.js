// Strategy draft preferences and candidate rules shared by the browser and match host.
export const MAX_BAND_FAVORITES = 128;
export const isBandId = (id) => typeof id === 'string' && /^[A-Za-z0-9_.:-]{1,64}$/.test(id);

export function cleanBandFavorites(value) {
  if (!Array.isArray(value)) return [];
  return [...new Set(value.slice(0, MAX_BAND_FAVORITES).filter(isBandId))];
}

/** A confirmed pick always excludes a strategy. Only the favorites path also respects others' live previews. */
export function quickBandExclusions(picks, focus, playerId, favorites) {
  const blocked = new Set(picks.values());
  if (favorites) for (const [id, band] of focus) {
    if (id !== playerId && !picks.has(id)) blocked.add(band);
  }
  return blocked;
}

export function quickBandAllowed(bandId, bonds, unavailable, bannedCoreBonds) {
  return !unavailable.has(bandId) && !(Array.isArray(bonds) && bonds.some(id => bannedCoreBonds.has(id)));
}
