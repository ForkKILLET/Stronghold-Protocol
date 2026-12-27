// public/js/screens/game/overlays.js — the match-ended plate and the global pause plate.

import { Button, MicroLabel, html } from '../../ui/components.js';
import { emptyMatch, store } from '../../store.js';
import { localAsset } from '../../data.js';
import { t } from '../../../../shared/i18n.js';

/** The room went back to its lobby without a result (match aborted): offer the way back. */
export function MatchEnded() {
  return html`<div class="awayov" role="dialog" aria-label=${t('模拟已结束')}>
    <div class="awayov__box brackets">
      <${MicroLabel} tone="mint">SIMULATION CLOSED</${MicroLabel}>
      <h2>${t('本局模拟已结束')}</h2>
      <p class="t-lo">${t('同盟已返回等待室')}</p>
      <${Button} variant="primary" size="lg" icon="chevronLeft" onClick=${() => store.set({ match: emptyMatch() })}>${t('返回同盟')}<//>
    </div>
  </div>`;
}

/** Global pause (m.public.paused): resume / veto sends g.pause off. */
export function PausedOverlay({ canResume, busy, onResume, onExit, reject = false, pub = null }) {
  const plate = localAsset('ui/battle', 'matte_pause');
  const name = pub?.pausedBy ? pub.players?.find(p => p.playerId === pub.pausedBy)?.name : null;
  return html`<div class="pauseov" role="dialog" aria-label=${t('暂停中')} data-testid="paused">
    <div class="pauseov__box">
      <div class="pauseov__plate" style=${plate ? `--pause-plate:url("${plate}")` : ''}>
        <span class="pauseov__micro">PAUSED</span>
        <h2>${t('暂停中')}</h2>
      </div>
      ${name ? html`<p class="pauseov__note pauseov__initiator">${t('由 {name} 发起暂停', { name })}</p>` : null}
      <p class="pauseov__note">${t('模拟已暂停，计时与游戏操作均已停止')}</p>
      <div class="pauseov__btns">
        ${onExit ? html`<${Button} variant="danger" size="lg" icon="exit" onClick=${onExit}>${t('放弃模拟')}<//>` : null}
        ${canResume ? html`<${Button} variant="primary" size="lg" icon="play" loading=${busy} onClick=${onResume} data-autofocus>${reject ? t('拒绝暂停') : t('继续作战')}<//>` : null}
      </div>
    </div>
  </div>`;
}
