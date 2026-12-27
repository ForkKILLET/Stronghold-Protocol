// Pre-game pause ownership stays with the same participant/vote protocol as combat.
import { useEffect, useState } from '../../vendor/hooks.module.js';
import { html } from './components.js';
import { useStore } from '../store.js';
import { PauseButton } from './hud.js';
import { PausedOverlay } from '../screens/game/overlays.js';
import { actions } from './gameActions.js';
import { shortcutFor } from './gameLogic.js';
import { shortcutsStore } from './settings.js';

/** Keep the control in its header slot, with the pause mask beside the header at page level. */
export function DraftPause({ pub, standalone, renderControl }) {
  const myId = useStore(s => s.me.playerId);
  const [busy, setBusy] = useState(false);
  const participant = pub.players?.find(p => p.playerId === myId);
  const requested = !!pub.pauseRequests?.includes(myId);
  const toggle = async () => { if (busy) return; setBusy(true); try { await actions.pause(pub.paused ? false : !requested); } finally { setBusy(false); } };
  useEffect(() => {
    const onKey = e => {
      if (e.defaultPrevented || !standalone || !participant?.alive || participant.connected === false || busy
        || shortcutFor(e, shortcutsStore.get()) !== 'togglePause'
        || document.querySelector('.modal, .guide, .st, .lo')) return;
      e.preventDefault();
      void toggle();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [pub.paused, requested, busy, participant?.alive, participant?.connected, standalone]);
  const control = participant?.alive ? html`<div class="draft-pause"><${PauseButton} paused=${pub.paused} requested=${requested}
    mode=${pub.pauseMode} votes=${pub.pauseRequests?.length || 0} required=${pub.pauseRequired?.length || 1} busy=${busy} onToggle=${toggle} /></div>` : null;
  return html`
    ${renderControl(control)}
    ${standalone && pub.paused ? html`<${PausedOverlay} pub=${pub} reject=${pub.pauseMode === 'veto' && !requested} canResume=${!!participant?.alive} busy=${busy} onResume=${toggle} />` : null}`;
}
