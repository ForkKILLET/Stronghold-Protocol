// The fork's account card includes the chosen portrait skin in card.charId. Preserve that published choice;
// if the room snapshot has not arrived yet, the match player's published outfit can dress the fallback operator.
import { seatCardAppearance } from './seatArt.js';
import { useCardOptions } from './playerCard.js';
import { useStore } from '../store.js';
import { settingsStore } from './settingsStore.js';

export function entryCardAppearance(player, seats, ctx, { myId = null, otherSkins = true } = {}) {
  const seat = Array.isArray(seats) ? seats.find(s => s?.playerId === player.playerId) : null;
  const appearance = seatCardAppearance({ ...(seat || player), isBot: false }, ctx);
  if (!appearance || seat || appearance.picked || player.isBot || (!otherSkins && player.playerId !== myId)) return appearance;
  return { ...appearance, skinId: player.skins?.[appearance.chess.charId] || null };
}

export function useEntryCardOptions(version, myId) {
  const portraits = useCardOptions(version);
  const otherSkins = useStore(s => s.otherSkins !== false, Object.is, settingsStore);
  return { portraits, own: { myId, otherSkins } };
}
