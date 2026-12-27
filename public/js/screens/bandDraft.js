import { PreparationTools } from '../ui/preparationTools.js';
// BAND_DRAFT: compact pre-merge order rows (number, doctor avatar, state and strategy).
// The default strategy, previews, confirmed picks and teammate browsing share a fixed grid/detail layout.
// Picked/previewed teammate strategies can be inspected without changing our authoritative pick;
// doctor avatars keep the existing public-profile entry. Skip and confirm stay beside each other.
// One server-owned turn deadline is shown in StepHeader; solo/soloUntimed do not count down.
// Highlight changes report g.bandFocus. Timeout uses that choice if free, then 华法琳, then the first free strategy.
// 本局信息 reuses MatchInfoDialog; a turn change closes it. The held final screen is inert before BATTLE_CHECK.
// The official corner badge uses strategyBadgeIds (bands victorCount); the detail pane keeps its win count.
// TurnBanner/audio and content/version rules retain their existing behavior.

import { useEffect, useMemo, useRef, useState } from '../../vendor/hooks.module.js';
import { html, Button, Icon, MicroLabel, useTicker, secondsLeft } from '../ui/components.js';
import { useGameData, BandIcon, RichText, PlayerAvatar, LpTower, Sprite } from '../ui/gameComponents.js';
import { StepHeader, ExitModal } from '../ui/matchChrome.js';
import { MatchInfoButton, PreparationMatchInfo } from '../ui/matchInfo.js';
import { actions, act } from '../ui/gameActions.js';
import { bandFavorites, BandFavoriteButton, BandFavoritesDialog } from '../ui/bandFavorites.js';
import { quickBandAllowed, quickBandExclusions, MAX_BAND_FAVORITES } from '../../../shared/bandQuickPick.js';
import { normalizeDraft, sortedPlayers, pregameStepCount, pregameStepIndex } from '../ui/gameLogic.js';
import { useStore, isSpectating } from '../store.js';
import { data } from '../data.js';
import { audio } from '../audio.js';
import { TurnBanner, TURN_BANNER_LATE_MS } from '../ui/turnBanner.js';
import { onBootArt, preloadBootArt } from '../ui/protocolBoot.js';
import { reducedMotion } from '../ui/device.js';
import {useStrategyProgress} from '../ui/draftProgress.js';
export {draftRecords} from '../ui/draftProgress.js';
import {shownVersion} from '../versions.js';
import { modeOffBonds, bandOffBonds, bandOffLine } from '../ui/gameLogic.js';
import { t, tParts } from '../../../shared/i18n.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/** 本局禁用 on a strategy card whose bonds `names` the mode switches off (bandOffBonds); nothing otherwise. */
export function BandOffTag({ names = [] }) {
  return names.length ? html`<span class="dband__off" title=${bandOffLine(names)}>${t('本局禁用')}</span>` : null;
}

/** The detail pane's note for such a strategy: "本局禁用【拉特兰】盟约，此策略效果可能无法发挥" (the bond names struck through). */
export function BandOffNote({ names = [] }) {
  if (!names.length) return null;
  return html`<p class="draft-detail__off" role="note" aria-label=${bandOffLine(names)}><${Icon} name="info" /><span>${tParts('本局禁用{names}盟约，此策略效果可能无法发挥', { names: names.map((n, i) => html`<span key=${i}>${tParts('【{name}】', { name: html`<s class="draft-detail__offname">${n}</s>` })}</span>`) })}</span></p>`;
}

/**
 * Bands selectable in a mode (modeTypeList contains the mode's type; 规程 also turns bands off per mode, `inactiveModeIds`:
 * 30 strategies are not offered in 极速模拟 — the server refuses them, server/match/gamedata.js bandAllowed; GitHub #1048),
 * sorted by sortId.
 * @param {any[]} bands
 * @param {string|null} modeType 'SINGLE'|'MULTI'
 * @param {string|null} [modeId] the room's mode
 */
export function allowedBands(bands, modeType, modeId = null) {
  const sid = (b) => (Number.isFinite(b.sortId) ? b.sortId : 99);
  return (Array.isArray(bands) ? bands : [])
    .filter((b) => b && (!modeType || !Array.isArray(b.modeTypeList) || b.modeTypeList.includes(modeType))
      && !(modeId && Array.isArray(b.inactiveModeIds) && b.inactiveModeIds.includes(modeId)))
    .sort((a, b) => sid(a) - sid(b) || (a.bandId < b.bandId ? -1 : a.bandId > b.bandId ? 1 : 0));
}

/** The official default strategy of an automatic assignment (data/config.json bandDraft.timeoutBandId). */
export const DEFAULT_TIMEOUT_BAND = 'band_bldsk';

/**
 * The strategy the server assigns me when my turn times out (server/match/match/phases.js defaultBand): the official default
 * 「华法琳」 while no teammate holds it, else the first free strategy in draft order (sortId) — never one a teammate
 * already picked (队友已选).
 * @param {any[]} bands allowedBands(...) (sortId order)
 * @param {Map<string, any>} taken teammateBands(...)
 * @param {string} [defaultId]
 * @returns {string|null}
 */
export function timeoutBand(bands, taken, defaultId = DEFAULT_TIMEOUT_BAND) {
  const list = Array.isArray(bands) ? bands : [];
  const has = (id) => !!(taken && typeof taken.has === 'function' && taken.has(id));
  if (defaultId && !has(defaultId) && (!list.length || list.some((b) => b.bandId === defaultId))) return defaultId;
  return list.find((b) => !has(b.bandId))?.bandId || defaultId || null;
}

/**
 * Bands taken by teammates (队友已选): bandId → the picking players (never the viewer).
 * @param {Map<string, string>} picks normalizeDraft(...).picks (playerId → bandId)
 * @param {string} myId
 */
export function teammateBands(picks, myId) {
  const out = new Map();
  for (const [pid, bid] of picks instanceof Map ? picks : []) {
    if (pid === myId || typeof bid !== 'string') continue;
    if (!out.has(bid)) out.set(bid, []);
    out.get(bid).push(pid);
  }
  return out;
}

/**
 * The band the detail pane shows (= the highlighted band a turn that runs out takes): the current one, else my pick,
 * else the band a timeout would give me (timeoutBand: 「华法琳」 while free, else the first free one). When it is my
 * turn and the shown band was taken meanwhile (队友已选), that default instead (confirm would be disabled).
 * @param {string|null} sel
 * @param {{ bands: any[], taken: Map<string, any>, myPick: string|null, myTurn: boolean, defaultId?: string }} o
 */
export function draftSelection(sel, { bands, taken, myPick, myTurn, defaultId = DEFAULT_TIMEOUT_BAND }) {
  if (!Array.isArray(bands) || !bands.length) return sel;
  const free = timeoutBand(bands, taken, defaultId) || bands[0].bandId;
  if (!sel) return myPick || free;
  if (!myPick && myTurn && taken.has(sel)) return free;
  return sel;
}

/**
 * The strategy a turn that runs out assigns me (server Match.timeoutBand): the highlighted band while it is one of
 * the mode's and no teammate holds it, else timeoutBand. Null after my pick.
 * @param {string|null} sel the highlighted band
 * @param {{ bands: any[], taken: Map<string, any>, myPick?: string|null, defaultId?: string }} o
 */
export function autoPickBand(sel, { bands, taken, myPick = null, defaultId = DEFAULT_TIMEOUT_BAND }) {
  if (myPick) return null;
  const list = Array.isArray(bands) ? bands : [];
  const has = (id) => !!(taken && typeof taken.has === 'function' && taken.has(id));
  if (sel && !has(sel) && list.some((b) => b.bandId === sel)) return sel;
  return timeoutBand(list, taken, defaultId);
}

/**
 * The step header's countdown during the draft: the current turn's (m.public.deadline = draft.turnDeadline) with a
 * turn's length as the gauge total — null when the draft is untimed.
 * @param {any} pub m.public
 * @returns {{ deadline: number, total: number|null } | null}
 */
export function draftClock(pub) {
  const d = pub && typeof pub.draft === 'object' ? pub.draft : null;
  if (!d || d.untimed) return null;
  const deadline = Number(pub.deadline) > 0 ? Number(pub.deadline) : Number(d.turnDeadline) || 0;
  if (!(deadline > 0)) return null;
  return { deadline, total: Number(d.turnSeconds) > 0 ? Number(d.turnSeconds) : null };
}

/**
 * The status line of the 本局信息 dialog: what the draft does while the dialog covers it — my pick, else whose turn it is
 * with the turn's seconds left (the step header's number; none when untimed), warning at ≤ 10 s like the countdown.
 * @param {{ myPick?: string|null, pickName?: string|null, myTurn: boolean, turnName?: string|null, secs?: number|null,
 *   waiting?: boolean }} o waiting: teammates still have to pick after my pick
 * @returns {{ text: string, secs: number|null, tone: 'mint'|'gold'|'warn'|'dim' }}
 */
export function draftInfoStatus({ myPick = null, pickName = null, myTurn, turnName = null, secs = null, waiting = false }) {
  if (myPick) return { text: `${t('已选择「{name}」', { name: pickName || '' })}${waiting ? t('，等待其他博士') : ''}`, secs: null, tone: 'mint' };
  const s = Number.isFinite(secs) ? Math.max(0, Math.round(secs)) : null;
  const tone = s != null && s <= 10 ? 'warn' : 'gold';
  if (myTurn) return { text: t('轮到你决策'), secs: s, tone };
  return { text: turnName ? t('{turnName} 决策中', { turnName }) : t('等待轮到你'), secs: s, tone: s != null ? tone : 'dim' };
}

/** 「【effect】 description」 of a strategy (the data's description usually opens with the 【effect】 already). */
function BandText({ band, class: cls }) {
  const text = band.descRaw || band.desc || '';
  const head = band.effectName && !String(text).includes(`【${band.effectName}】`) ? `【${band.effectName}】` : '';
  return html`<p class=${cls}>${head}<${RichText} text=${text} /></p>`;
}

/**
 * One doctor of the draft order: the name card (the 名片干员 art, avatar, name, state), the strategy box (⌛ 决策中 / •••
 * / the pick with 🔍, which opens it) and ✓ outside it; a beam runs along the row when the pick lands (useRise).
 * `arts`: the 名片干员 pictures in order of preference (the outfit's, then the operator's default — an outfit file that fails
 * to load falls back to the default as on the seat cards, §35.51), null for none.
 * @param {{ p: any, i: number, picked: string|null, cur: boolean, self: boolean, arts: (string|null)[]|null, medal: string|null,
 *   gd: any, onPeek: (bandId: string) => void }} props
 */
function OrderRow({ p, i, picked, cur, self, gd, onPeek, preview = null, solo = false }) {
  const pband = picked ? gd.band(picked) : null;
  const viewed = picked || (!self && preview);
  return html`<div class=${cx('dorder', cur && 'is-cur', picked && 'is-done', self && 'is-self')}>
    ${!solo ? html`<span class="dorder__idx num">${i + 1}</span>` : null}
    <${PlayerAvatar} player=${p} self=${self} profileLink=${true} />
    <div class="dorder__text">
      <b class="dorder__name"><span>${p.name || t('博士')}</span>${p.isBot ? html`<span class="dorder__ai">AI</span>` : null}</b>
      <span class="dorder__state">${picked ? html`<span class="t-mint">${pband?.name || t('已选择')}</span>`
        : cur ? html`<span class="t-gold"><${Icon} name="hourglass" />${t('决策中')}</span>`
        : html`<span class="t-dim"><${Icon} name="dots" />${t('等待中')}</span>`}</span>
      ${!picked && preview ? html`<span class="dorder__preview">${t('预选')} · ${gd.band(preview)?.name || preview}</span>` : null}
    </div>
    ${viewed ? html`<button type="button" class=${cx('dorder__box', !picked && 'dorder__preview-icon')} onClick=${() => onPeek(viewed)} title=${t('查看「{name}」', { name: gd.band(viewed)?.name || '' })}>
      <${BandIcon} bandId=${viewed} size="sm" />${picked ? html`<span class="dorder__check"><${Icon} name="check" /></span>` : null}
    </button>` : html`<span class="dorder__box">${cur && self ? html`<${Sprite} k="bandChoose/youturn_finger" class="dorder__finger" fallback=${html`<${Icon} name="chevronLeft" />`} />` : null}</span>`}
  </div>`;
}

/** BAND_DRAFT screen. */
export function BandDraftScreen({ held = null } = {}) {
  // `held`: the draft as it ended, while screens/game.js keeps this screen on 已选定策略 after the draft (heldDraftPub)
  const livePub = useStore((s) => s.match.public);
  const pub = held || livePub;
  const priv = useStore((s) => s.match.private);
  const myId = useStore((s) => s.me.playerId);
  const spectator = useStore((s) => isSpectating(s.room, s.me.playerId));
  const roomSolo = useStore((s) => s.room?.mode === 'solo');
  const gd = useGameData();
  const restoredFocus = pub?.draft?.focus?.[myId] ?? null;
  const [sel, setSel] = useState(restoredFocus);
  const [peek, setPeek] = useState(null);    // a teammate's / my own pick opened from its row (read-only)
  const [busy, setBusy] = useState(null);
  const [favoritesOpen, setFavoritesOpen] = useState(false);
  const prefs = useStore(s => s, Object.is, bandFavorites);
  const online = useStore(s => s.connection.status === 'online');
  const autoAttempt = useRef(null);
  const [exit, setExit] = useState(false);
  const [skipped, setSkipped] = useState(false);
  const [infoOpen, setInfoOpen] = useState(false);

  const mode = gd.config?.modes?.[pub?.modeId];
  const solo = roomSolo || mode?.type === 'SINGLE' || String(pub?.modeId || '').includes('single');
  const bands = useMemo(() => allowedBands(gd.list('bands'), mode?.type || (solo ? 'SINGLE' : 'MULTI'), pub?.modeId || null),
    [gd.ready, mode?.type, solo, pub?.modeId, data.locale(), data.contentId()]);
  const players = sortedPlayers(pub);
  const draft = normalizeDraft(pub?.draft, players);
  const myPick = draft.picks.get(myId) || priv?.bandId || null;
  const inOrder = !spectator && (solo || draft.order.includes(myId));
  const myTurn = inOrder && !myPick && (solo || draft.turnPid === myId);
  const skipsLeft = draft.skipsLeft.has(myId) ? draft.skipsLeft.get(myId) : (skipped ? 0 : 1);
  // the last doctor still to pick cannot skip (no one to pass the turn to)
  const canSkip = !solo && myTurn && skipsLeft > 0 && draft.order.filter((pid) => !draft.picks.has(pid)).length > 1;
  const taken = solo ? new Map() : teammateBands(draft.picks, myId);
  const pickers = new Map(); // bandId → players
  for (const [pid, bid] of draft.picks) {
    const p = players.find((x) => x.playerId === pid);
    if (!pickers.has(bid)) pickers.set(bid, []);
    pickers.get(bid).push(p || { playerId: pid, name: '?' });
  }

  // default selection: my pick, else what a timeout gives me (华法琳 while free); when my turn comes while the selected
  // band has been taken by a teammate meanwhile (队友已选), move the selection back to that default
  const defaultId = gd.config?.bandDraft?.timeoutBandId || DEFAULT_TIMEOUT_BAND;
  const takenKey = [...taken.keys()].sort().join(',');
  useEffect(() => {
    const next = draftSelection(sel, { bands, taken, myPick, myTurn, defaultId });
    if (next !== sel) setSel(next);
  }, [bands.length, myPick, myTurn, takenKey]);
  // "your turn" cue: the sound and the event's 请选择策略 band (ui/turnBanner.js) once its art is in — co-op and solo
  // alike (the maintainer's decision of 2026-10-21, as in PR #643; [ASSUMED] for solo, see the header). The sprites are
  // fetched early (a room entered, the match screen, this screen's mount); a turn whose art is still loading plays the
  // band as soon as it arrives — never blocking input — up to TURN_BANNER_LATE_MS after the turn began, past which the
  // highlighted order row still identifies the current doctor.
  useEffect(() => { preloadBootArt(); }, []);
  const [turnBanner, setTurnBanner] = useState(0);
  useEffect(() => {
    if (!myTurn) return undefined;
    setPeek(null);
    audio.sfx('yourTurn');
    if (reducedMotion()) return undefined;
    const since = Date.now();
    return onBootArt(() => { if (Date.now() - since <= TURN_BANNER_LATE_MS) setTurnBanner((n) => n + 1); });
  }, [myTurn]);
  // the 本局信息 dialog never outlives the turn it was opened in: a turn change (a pick, a skip, a turn that ran out, an
  // AI pick) or my pick closes it, so whoever's turn begins sees the draft
  const turnKey = `${draft.turnPid || ''}|${myPick || ''}`;
  useEffect(() => { setInfoOpen(false); }, [turnKey]);
  // the held screen (inert) keeps no dialog open over it
  useEffect(() => { if (held) { setInfoOpen(false); setExit(false); setFavoritesOpen(false); } }, [!!held]);

  // one countdown (user playtest #4 item 4): the current turn's — m.public.deadline
  const clock = solo ? null : draftClock(pub);
  // the highlighted band is what a turn that runs out takes (Match.timeoutBand): report every change before my pick
  const focusSent = useRef(restoredFocus);
  useEffect(() => {
    // (a spectator seat — community report #26 — is in no draft order: it never reports)
    if (!inOrder || solo || myPick || !sel || focusSent.current === sel || !draft.order.includes(myId)) return;
    focusSent.current = sel;
    act('g.bandFocus', { bandId: sel }, { sfx: false, quiet: true });
  }, [sel, solo, myPick, inOrder]);

  const band = sel ? gd.band(sel) : null;
  const selTaken = !!band && taken.has(band.bandId);
  const offBonds = modeOffBonds(mode);
  const coreBans = new Set((pub?.disabledBonds || []).filter(id => gd.bond(id)?.isCore));
  const randomBlocked = quickBandExclusions(draft.picks, draft.focus, myId, false);
  const favoriteBlocked = quickBandExclusions(draft.picks, draft.focus, myId, true);
  const eligible = (b, blocked) => quickBandAllowed(b.bandId, b.bondIds, blocked, coreBans);
  const quickReady = !held && myTurn && gd.ready && online && !pub?.paused;
  const canRandom = quickReady && bands.some(b => eligible(b, randomBlocked));
  const hasFavorite = new Set(bands.filter(b => eligible(b, favoriteBlocked)).map(b => b.bandId));
  const choices = prefs.bands.filter(id => hasFavorite.has(id));
  const canFavorite = quickReady && choices.length > 0;
  const favoriteKey = choices.join(',');
  const favorites = new Set(prefs.bands);
  const quickPick = async (kind, automatic = false) => {
    if (busy || !(kind === 'random' ? canRandom : canFavorite)) return;
    setBusy(kind);
    try {
      const reply = kind === 'random' ? await actions.bandRandom() : await actions.bandFavorite(prefs.bands, { quiet: automatic });
      if (!reply?.bandId) return;
      focusSent.current = reply.bandId; // the server already published it; do not resend as a manual focus
      setSel(reply.bandId);
      setPeek(null);
      if (kind === 'favorite') setFavoritesOpen(false);
    } finally {
      setBusy(null);
    }
  };
  useEffect(() => {
    if (!myTurn || !online || !prefs.auto) { autoAttempt.current = null; return; }
    if (busy || favoritesOpen || infoOpen || exit || !canFavorite || autoAttempt.current === favoriteKey) return;
    // No tight retry loop if the server saw a newer pick or focus. Another candidate set or turn can try again.
    autoAttempt.current = favoriteKey;
    void quickPick('favorite', true);
  }, [myTurn, online, prefs.auto, busy, favoritesOpen, infoOpen, exit, canFavorite, favoriteKey]);
  const confirm = async () => {
    if (!band || busy || !myTurn || selTaken) return;
    setBusy('pick');
    await actions.band(band.bandId);
    setBusy(null);
  };
  const skip = async () => {
    if (busy || !canSkip) return;
    setBusy('skip');
    if (await actions.bandSkip()) setSkipped(true);
    setBusy(null);
  };
  const pickTile = (id) => { if (myPick) setPeek(id); else { setSel(id); setPeek(null); } audio.sfx('tab', { volume: 0.5 }); };
  const peekBand = (id) => { setPeek(id); audio.sfx('tab', { volume: 0.5 }); };
  const turnName = players.find((p) => p.playerId === draft.turnPid)?.name;
  useTicker(clock ? 250 : 0);
  const turnSecs = clock ? secondsLeft(clock.deadline) : null;
  // 本局信息: the briefing's blocks (built only while the dialog is open) and the draft's state under it
  const infoStatus = infoOpen ? draftInfoStatus({ myPick, pickName: myPick ? gd.band(myPick)?.name : null, myTurn, turnName, secs: turnSecs,
    waiting: !solo && !draft.done }) : null;

  const version=useStore(shownVersion);
  const progress=useStrategyProgress({version,matchId:pub?.matchId,bands});
  const allPicked = !!draft.done || (draft.order.length > 0 && draft.order.every((pid) => draft.picks.has(pid)));
  // Every draft state keeps the same three columns, including after our confirmed pick.
  const view = 'detail';
  const shownBand = peek ? gd.band(peek) : band;
  const rows = solo ? players.filter((p) => p.playerId === myId) : draft.order.map((pid) => players.find((p) => p.playerId === pid)).filter(Boolean);

  // held after the draft (the server is already in BATTLE_CHECK): only to look at — 离开, 本局信息 and the 🔍 boxes would
  // open dialogs the match screen tears down a moment later
  return html`<div class=${cx('screen draft', `draft--${view}`, held && 'is-held')} inert=${held ? true : undefined} aria-busy=${held ? 'true' : undefined}>
    <div class="brief__bg" aria-hidden="true"></div>
    <${StepHeader} step=${pregameStepIndex(gd.config, 'BAND_CHECK')} of=${pregameStepCount(gd.config)} title=${t('选择策略')} micro="STRATEGY // BAND CHECK" pub=${clock ? { ...pub, deadline: clock.deadline } : { ...pub, deadline: 0 }}
      total=${clock ? clock.total : null} onExit=${() => setExit(true)} />
    <main class="draft__main">
      <aside class="draft-order">
        <h3 class="brief-h"><span>${solo ? t('独立模拟') : t('决策顺序')}</span><${MicroLabel}>${solo ? 'FREE PICK' : 'RANDOM ORDER'}<//></h3>
        <div class="draft-order__rows">
          ${rows.map((p, i) => {
            const picked = draft.picks.get(p.playerId) || (p.playerId === myId ? myPick : p.bandId) || null;
            const cur = !picked && !allPicked && (solo || draft.turnPid === p.playerId);
            return html`<${OrderRow} key=${p.playerId} p=${p} i=${i} picked=${picked} cur=${cur} self=${p.playerId === myId}
              preview=${draft.focus.get(p.playerId)} solo=${solo} gd=${gd} onPeek=${peekBand} />`;
          })}
        </div>
        <div class="draft-communication"><${PreparationTools} players=${players} disabled=${!inOrder} /></div>
      </aside>

        <section class="draft-grid" role="group" aria-label=${t('策略')}>
          ${bands.map((b, i) => {
            const isTaken = taken.has(b.bandId);
            const offNames = bandOffBonds(b, offBonds).map((id) => gd.bond(id)?.name || id); // 本局禁用 (still selectable)
            const on = (peek || sel) === b.bandId;
            const mine = myPick === b.bandId;
            const previewed = [...draft.focus].some(([pid, bid]) => pid !== myId && bid === b.bandId && !draft.picks.has(pid));
            const preselected = previewed || (inOrder && !myPick && sel === b.bandId);
            const status = mine ? 'mine' : isTaken ? 'taken' : preselected ? 'preview' : null;
            const badged = progress.badges.has(b.bandId); // (the count is the detail pane's 已通过模拟 N 次)
            return html`<button key=${b.bandId} type="button" aria-pressed=${on ? 'true' : 'false'} data-band=${b.bandId}
                title=${isTaken ? t('已被选择') : offNames.length ? bandOffLine(offNames) : b.name}
                class=${cx('dband', status === 'preview' && previewed && 'is-preview', on && 'is-sel', mine && 'is-mine', isTaken && 'is-taken', offNames.length && 'is-off')} style=${`--n:${Math.min(i, 15)}`}
                disabled=${busy === 'favorite' || busy === 'random'} onClick=${() => pickTile(b.bandId)}>
              <span class="dband__frame"><${BandIcon} bandId=${b.bandId} size="lg" />
              ${badged ? html`<span class="dband__badge" data-testid="band-badge" aria-hidden="true">
                <${Sprite} k="statistics/strategyBadge" class="dband__badge-art" fallback=${html`<span class="dband__medal"><${Icon} name="rook" /></span>`} /></span>` : null}
              </span>
              <span class="dband__name">${b.name}</span>
              <span class="dband__tags">${status ? html`<span class=${`dband__state dband__state--${status}`}>${mine ? t('已选择') : isTaken ? t('已被选择') : t('预选')}</span>` : null}
              <${BandOffTag} names=${offNames} /></span>
            </button>`;
          })}
        </section>
        ${shownBand ? html`<aside class="draft-detail" key="detail" data-stats-source=${progress.source} data-stats-status=${progress.status}>
          <div class="draft-detail__body" key=${shownBand.bandId}>
            <div class="draft-detail__overview">
            <div class="draft-detail__art">
              <span class="draft-detail__corners" aria-hidden="true">${[0, 1, 2, 3].map((i) => html`<${Icon} key=${i} name="plus" />`)}</span>
              <${BandIcon} bandId=${shownBand.bandId} size="xl" />
            </div>
            ${progress.status!=='ready'?html`<span class="draft-detail__stats-status" role="status">${progress.status==='error'?t('统计暂不可用'):t('正在读取统计数据…')}
              ${progress.status==='error'?html`<${Button} size="sm" square icon="refresh" aria-label=${t('重新读取统计')} title=${t('重新读取统计')} onClick=${progress.retry}/>`:null}</span>`:
              progress.won[shownBand.bandId]?html`<span class="draft-detail__medal" title=${progress.source==='server'?t('服务器账户统计'):t('此设备记录')}>${t('已通过模拟{n}次',{n:progress.won[shownBand.bandId]})}</span>`:null}
            <div class="draft-detail__hp"><span>${t('初始生命值')}</span><${LpTower} value=${shownBand.totalHp} size="lg" /></div>
            <span class="draft-tag">STRATEGY</span>
            <h2 class="draft-detail__name">${shownBand.name}</h2>
            </div>
            <${BandOffNote} names=${bandOffBonds(shownBand, offBonds).map((id) => gd.bond(id)?.name || id)} />
            <span class="draft-tag">INTRO</span>
            <div class="draft-detail__eff"><${BandText} band=${shownBand} class="draft-detail__desc" /></div>
          </div>
          <div class="draft-detail__actions">
            <p class=${cx('draft-detail__status', myPick && 't-mint', !myPick && selTaken && 'draft-detail__status--taken')}>
              ${myPick && !peek ? html`<${Icon} name="check" />${t('已选择「{name}」', { name: gd.band(myPick)?.name || '' })}${!solo && !allPicked ? t('，等待其他博士') : ''}`
                : peek ? html`<${Icon} name="search" />${myPick === peek ? t('你选择的策略') : (pickers.get(peek)?.length ? t('{names} 选择的策略', { names: pickers.get(peek).map(x => x.name).join('、') }) : t('查看策略'))}`
                : selTaken ? t('队友已选，请选择其他策略') : !inOrder ? t('观战中') : !myTurn && turnName ? t('{turnName} 正在决策…', { turnName }) : '\u00a0'}
            </p>
            ${inOrder ? html`<div class="draft-quick">
              <${BandFavoriteButton} id=${shownBand.bandId} name=${shownBand.name} selected=${favorites.has(shownBand.bandId)} full=${favorites.size >= MAX_BAND_FAVORITES} />
              <${Button} size="sm" aria-haspopup="dialog" onClick=${() => setFavoritesOpen(true)}>${t('配置最爱策略')}<//>
              <${Button} size="sm" disabled=${!canRandom || !!busy} loading=${busy === 'random'} onClick=${() => quickPick('random')}>${t('随机策略')}<//>
            </div>` : null}
            <div class="draft-detail__btns">
              <${MatchInfoButton} onClick=${() => setInfoOpen(true)} />
              ${!solo ? html`<${Button} variant="secondary" size="lg" icon="chevronRight" class="draft-skip" disabled=${!canSkip || !!busy}
                loading=${busy === 'skip'} title=${skipsLeft > 0 ? t('跳过本轮，稍后再选') : t('跳过次数已用完')} onClick=${skip}>${t('跳过')}<//>` : null}
              <${Button} variant="primary" size="lg" icon="check" class="draft-confirm" disabled=${!!myPick || !!peek || !myTurn || !band || selTaken || !!busy}
                loading=${busy === 'pick'} title=${myPick ? t('已选择') : t('确认选择')} aria-label=${myPick ? t('已选择') : t('确认选择')} onClick=${confirm}><span class="draft-confirm__full">${myPick ? t('已选择') : t('确认选择')}</span><span class="draft-confirm__compact">${myPick ? t('已选择') : t('确认')}</span><//>
            </div>
          </div>
        </aside>` : null}
    </main>
    <${BandFavoritesDialog} open=${favoritesOpen && !held} onClose=${() => setFavoritesOpen(false)}
      bands=${bands} prefs=${prefs} canPick=${canFavorite} busy=${busy} onPick=${() => quickPick('favorite')} />
    <${ExitModal} open=${exit} onClose=${() => setExit(false)} solo=${solo} />
    ${infoOpen && !held ? html`<${PreparationMatchInfo} pub=${pub} priv=${priv} gd=${gd} onClose=${() => setInfoOpen(false)}
      status=${infoStatus ? html`<span class=${cx('minfo-dlg__turn', `is-${infoStatus.tone}`)}>
        <${Icon} name=${infoStatus.tone === 'mint' ? 'check' : 'hourglass'} />${infoStatus.text}${infoStatus.secs != null ? html`<b class="num">${infoStatus.secs}s</b>` : null}
      </span>` : null} />` : null}
    ${turnBanner ? html`<${TurnBanner} key=${turnBanner} onDone=${() => setTurnBanner(0)} />` : null}
  </div>`;
}
