// The ordered list is a device preference, not part of a public match view.
import { html, Button, Modal } from './components.js';
import { createStore, loadPref, savePref } from '../store.js';
import { cleanBandFavorites, MAX_BAND_FAVORITES } from '../../../shared/bandQuickPick.js';
import { t } from '../../../shared/i18n.js';

const PREF = 'bandFavorites';
const saved = loadPref(PREF, null);
export const bandFavorites = createStore({ bands: cleanBandFavorites(saved?.bands), auto: saved?.auto === true });

function update(patch) {
  const next = { ...bandFavorites.get(), ...patch };
  next.bands = cleanBandFavorites(next.bands);
  savePref(PREF, next);
  bandFavorites.set(next);
}

/** Independent control: bookmarking must not change the current preview. */
export function BandFavoriteButton({ id, name, selected, full }) {
  const label = selected ? t('取消收藏 {name}', { name }) : t('收藏 {name}', { name });
  const toggle = () => {
    const { bands } = bandFavorites.get();
    if (bands.includes(id)) update({ bands: bands.filter(b => b !== id) });
    else if (bands.length < MAX_BAND_FAVORITES) update({ bands: [...bands, id] });
  };
  return html`<${Button} size="sm" square icon="star" active=${selected} class="draft-favorite"
    aria-label=${label} title=${label} aria-pressed=${selected ? 'true' : 'false'} disabled=${!selected && full} onClick=${toggle} />`;
}

export function BandFavoritesDialog({ open, onClose, bands, prefs, canPick, busy, onPick }) {
  const ids = prefs.bands;
  const byId = new Map(bands.map(b => [b.bandId, b.name]));
  const move = (i, offset) => {
    const next = ids.slice();
    [next[i], next[i + offset]] = [next[i + offset], next[i]];
    update({ bands: next });
  };
  return html`<${Modal} open=${open} onClose=${onClose} title=${t('最爱策略')} utility closeX class="band-favorites"
      actions=${html`<${Button} size="md" variant="primary" disabled=${!canPick || !!busy} loading=${busy === 'favorite'} onClick=${onPick}>${t('预选最爱策略')}<//>`}>
    <section class="band-favorites__body">
      <label class="band-favorites__auto"><input type="checkbox" checked=${prefs.auto} onChange=${e => update({ auto: e.currentTarget.checked })} />${t('轮到我时自动预选')}</label>
      <p class="t-lo">${t('点击右栏星标收藏当前查看的策略，列表仅保存在此浏览器。')}</p>
      <p class="t-lo">${t('按列表顺序预选首个可用策略，仍需手动确认。')}</p>
      ${ids.length ? html`<ol class="band-favorites__list">${ids.map((id, i) => {
        const name = byId.get(id) || id;
        return html`<li key=${id}>
          <span class="num band-favorites__rank" aria-hidden="true">${i + 1}</span>
          <span class="band-favorites__name" title=${name}>${name}${byId.has(id) ? null : html`<small class="t-lo">${t('本局未提供')}</small>`}</span>
          <span class="band-favorites__controls">
            <${Button} size="sm" square disabled=${i === 0} onClick=${() => move(i, -1)} title=${t('上移 {name}', { name })} aria-label=${t('上移 {name}', { name })}>↑<//>
            <${Button} size="sm" square disabled=${i === ids.length - 1} onClick=${() => move(i, 1)} title=${t('下移 {name}', { name })} aria-label=${t('下移 {name}', { name })}>↓<//>
            <${Button} size="sm" square icon="close" onClick=${() => update({ bands: ids.filter(b => b !== id) })}
              title=${t('移除 {name}', { name })} aria-label=${t('移除 {name}', { name })} />
          </span>
        </li>`;
      })}</ol>` : html`<p class="t-lo">${t('还没有最爱策略')}</p>`}
    </section>
  <//>`;
}
