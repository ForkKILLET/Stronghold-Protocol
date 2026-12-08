import { useReplayVersion } from '../ui/replayVersion.js';
import { PageHeader } from '../ui/pageHeader.js';
import {profileStore,ProfileEditor,ProfileRecovery,ProfileVisibility,userRequest,openProfile,initProfile} from '../ui/profile.js';
import {publicDoctorStore,doctorLink,ensureDoctorStyles} from '../ui/doctorLinks.js';
import {copyText} from '../ui/clipboard.js';
import {archivedCombatReader,mergeCombatReader} from '../battle/combatHistory.js';
import {syncArchivedCombat} from '../battle/combatSync.js';
import {AchievementContent} from '../ui/achievements.js';
import {achievementStats} from '../../../shared/achievementStats.js';
import {mergeAccountHistory} from '../../../shared/userStats.js';
// Unified doctor archive, using the original full-screen statistics layout (PR #323 by @2321Robin).
// Account totals come from all private server settlements. Paginated history combines those rows
// with device records by matchId; local details supplement the authoritative own-player result.
// Old/unmatched device rows stay visible but never silently enter account totals. Profile editing,
// recovery and local import/export share the same overlay. Legacy statistics remain available when
// account storage is disabled. Game data and replay assets load only while the archive is open.

import { useEffect, useMemo, useRef, useState } from '../../vendor/hooks.module.js';
import { DIFFICULTIES, DIFFICULTY_NAMES, DIFFICULTY_COLORS } from '../../../shared/constants.js';
import { html, Icon, MicroLabel, Spinner, Button, Modal, confirmDialog } from '../ui/components.js';
import { useGameData, makeLookups, BandIcon, BondGlyph, Img } from '../ui/gameComponents.js';
import { useArchiveBands } from '../ui/archiveBands.js';
import { data, useData } from '../data.js';
import { fmtNum } from '../ui/gameLogic.js';
import { titleIconUrl } from '../ui/assetUrls.js';
import { useDocClass } from '../ui/device.js';
import { useCover } from '../ui/cover.js';
import { useStore, selectRoute, loadPref, savePref } from '../store.js';
import { ResultView } from './result.js';
import { toast, toastError } from '../ui/toasts.js';
import {
  loadStats, cachedAccountStats, peekStatsRecords, saveStats, emptyStats, importStats, exportStats, aggregateStats, countsTowardStats, selfRowOf, roundsOf, isModdedRecord,
  recordToResult, MAX_RECORDS, FULL_KEEP, IMPORT_MAX_CHARS,
  trophyMedalOf, strategyBadgeIds, bondMemberChess, highestBondRecord, achievementRecords, recordVersion, recordsOfVersion, recordsOfSeason,
} from '../ui/stats.js';
import { t, N_ } from '../../../shared/i18n.js';
import { scriptOf } from '../../../shared/i18nPacks.js';
import { VersionTag } from '../ui/pluginTag.js';
import { contentSet, lobbyPreview, retryContentSet } from '../content.js';
import { DEFAULT_VERSION, inPeriodOrder, roomPluginCs, shownVersion, seasonOf, versionContentStatus, versionLabel, welcomeVersion } from '../versions.js';
import { VERSIONS } from '../../../shared/versions.js';
import { Select } from '../ui/select.js';

const cx = (...p) => p.flat().filter(Boolean).join(' ');

/** Rows of 对局记录 shown at first and added by each 显示更多. */
export const HISTORY_PAGE = 50;

const statsStore = profileStore;

/** Open the stats viewer (title screen / lobby / room entry points). */
export function openStats(tab = 'overview') {
  publicDoctorStore.set({open:false});
  data.load('config');
  data.load('bands');
  data.load('assets');
  openProfile(typeof tab === 'string' ? tab : 'overview');
}
export const closeStats = () => statsStore.set({ open: false });
/**
 * Whether 统计数据 is open (the lobby's 成就统计 card reads the records again when it closes; main.js floats the room's
 * version vote above it, ui/versionVote.js CoveredVersionVote).
 */
export const useStatsOpen = () => useStore((s) => s.open, Object.is, statsStore);

const TABS = [
  { id: 'overview', name: N_('总览'), micro: 'OVERVIEW' },
  { id: 'achievements', name: N_('成就'), micro: 'ACHIEVEMENTS' },
  { id: 'bands', name: N_('策略'), micro: 'STRATEGIES' },
  { id: 'totals', name: N_('战斗累计'), micro: 'COMBAT TOTALS' },
  { id: 'history', name: N_('对局记录'), micro: 'HISTORY' },
  { id: 'profile', name: N_('个人资料'), micro: 'IDENTITY' },
  { id: 'privacy', name: N_('公开设置'), micro: 'VISIBILITY' },
  { id: 'manage', name: N_('档案管理'), micro: 'ARCHIVE' },
];

const pct = (n, d) => (d > 0 ? `${Math.round((n / d) * 100)}%` : '—');
export const dateTime = (ms) => {
  if (!ms) return '—';
  const d = new Date(ms);
  const p = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())} ${p(d.getHours())}:${p(d.getMinutes())}`;
};
/** Time played: minutes up to 99, then hours with one decimal. */
function playedText(ms) {
  const mins = Math.round((ms || 0) / 60000);
  return mins < 100 ? t('{n} 分', { n: fmtNum(mins) }) : t('{n} 小时', { n: (mins / 60).toFixed(1) });
}
const difficultyName = (d) => (DIFFICULTY_NAMES[d] ? t(DIFFICULTY_NAMES[d]) : t('未知'));

/** Save `text` as a download. Silent no-op when the browser refuses downloads. */
function downloadText(filename, text) {
  try {
    const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 4000);
  } catch { /* ignore */ }
}

/** Read a picked file as text (`File.text()`, with a FileReader fallback for older Safari). */
function readFileText(file) {
  if (typeof file?.text === 'function') return file.text();
  return new Promise((resolve, reject) => {
    const fr = new FileReader();
    fr.onload = () => resolve(String(fr.result ?? ''));
    fr.onerror = () => reject(fr.error || new Error('read failed'));
    fr.readAsText(file);
  });
}

/** `stronghold-stats-20261008-2130.json` */
function exportFilename(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `stronghold-stats-${now.getFullYear()}${p(now.getMonth() + 1)}${p(now.getDate())}-${p(now.getHours())}${p(now.getMinutes())}.json`;
}

/** One labelled number card. */
export function StatCard({ label, micro, value, tone }) {
  return html`<div class=${cx('st-card', tone && `st-card--${tone}`)}>
    <${MicroLabel} tone=${tone === 'gold' ? 'gold' : 'mint'}>${micro}<//>
    <b class="st-card__num num">${value}</b>
    <span class="st-card__label">${label}</span>
  </div>`;
}

function Section({ title, micro, children, class: cls }) {
  return html`<section class=${cx('st-sec', cls)}>
    <h3 class="st-sec__h"><span>${title}</span><${MicroLabel}>${micro}<//></h3>
    ${children}
  </section>`;
}

/** 总览: cards, the per-difficulty table, the six titles, and the line about what counts. */
export function Overview({ agg, gd, account }) {
  const rows = DIFFICULTIES.filter((d) => agg.byDifficulty[d]).concat(Object.keys(agg.byDifficulty).filter((d) => !DIFFICULTIES.includes(d)));
  const titles = (Array.isArray(gd.config?.titles) ? gd.config.titles : []).map((x) => ({ ...x, count: agg.titles[x.id]?.count || 0 }));
  return html`<${Section} title=${t('总览')} micro="OVERVIEW">
    <div class="st-cards">
      <${StatCard} micro="GAMES" value=${fmtNum(agg.count)} label=${t('总局数')} />
      <${StatCard} micro="WINS" value=${fmtNum(agg.wins)} label=${t('胜场')} tone="mint" />
      <${StatCard} micro="WIN RATE" value=${pct(agg.wins, agg.count)} label=${t('胜率')} tone="gold" />
      <${StatCard} micro="HIDDEN CORE" value=${agg.missingFrame?'—':fmtNum(agg.hidden.reached)} label=${t('到达隐秘核心')} />
      <${StatCard} micro="HIDDEN CLEAR" value=${agg.missingFrame?'—':fmtNum(agg.hidden.cleared)} label=${t('通关隐秘核心')} />
      <${StatCard} micro="BEST ROUND" value=${fmtNum(agg.rounds.max)} label=${t('最远回合')} />
      <${StatCard} micro="TIME PLAYED" value=${agg.missingFrame?'—':playedText(agg.duration.totalMs)} label=${t('累计时长')} />
    </div>
    <p class="st-split"><span>${t('单人')} <b class="num">${fmtNum(agg.byMode.solo.games)}</b></span><span>${t('同盟')} <b class="num">${fmtNum(agg.byMode.coop.games)}</b></span></p>
    ${rows.length ? html`<div class="st-tablewrap"><table class="st-table">
      <thead><tr><th>${t('难度')}</th><th class="num">${t('局数')}</th><th class="num">${t('胜场')}</th><th class="num">${t('胜率')}</th><th class="num">${t('隐秘核心通关')}</th></tr></thead>
      <tbody>
        ${rows.map((d) => {
          const v = agg.byDifficulty[d];
          return html`<tr key=${d}>
            <td class="st-diff" style=${`--d-color:${DIFFICULTY_COLORS[d] || 'var(--text-lo)'}`}>${difficultyName(d)}</td>
            <td class="num">${fmtNum(v.games)}</td>
            <td class="num">${fmtNum(v.wins)}</td>
            <td class="num">${pct(v.wins, v.games)}</td>
            <td class="num">${agg.missingFrame?'—':fmtNum(v.hiddenCleared)}</td>
          </tr>`;
        })}
      </tbody>
    </table></div>` : null}
    ${titles.length ? html`<h4 class="st-sub">${t('称号')}</h4>
      <div class="st-titles">
        ${titles.map((x) => html`<div key=${x.id} class=${cx('st-title', !x.count && 'is-none')} title=${x.text || ''}>
          <${Img} src=${titleIconUrl(gd.m, x.picId)} class="st-title__icon" fallback=${html`<${Icon} name="crown" />`} />
          <div class="st-title__text"><span>${x.name}</span><b class="num">${fmtNum(x.count)}</b></div>
        </div>`)}
      </div>` : null}
    <p class="st-rule"><${Icon} name="info" />${account?t('累计统计仅包含已保存的本人结算，旧记录与中途退出记录可在对局记录查看。'):t('计入统计：打到结算的对局，以及中途退出前至少清完 1 个回合的对局；更早退出的对局只留在对局记录里。')}${agg.excluded
      ? html` <b>${t('另有 {n} 局未计入统计', { n: agg.excluded })}</b>` : null}</p>
  <//>`;
}

/** 策略: per-band used / passed / pass rate, most used first (the user's headline ask). */
export function Bands({ agg, gd, version = null }) {
  const rows = Object.entries(agg.bands).sort((a, b) => (b[1].games - a[1].games) || (b[1].wins - a[1].wins));
  const lookupBand = useArchiveBands(rows.map(([id]) => id), gd, version);
  return html`<${Section} title=${t('策略')} micro="STRATEGIES">
    ${rows.length ? html`<div class="st-tablewrap"><table class="st-table">
      <thead><tr><th>${t('策略')}</th><th class="num">${t('使用局数')}</th><th class="num">${t('通过局数')}</th><th class="st-rate">${t('通过率')}</th></tr></thead>
      <tbody>
        ${rows.map(([bandId, v]) => {
          const band = lookupBand(bandId);
          const rate = v.games > 0 ? Math.round((v.wins / v.games) * 100) : 0;
          return html`<tr key=${bandId}>
            <td><span class="st-band">${band ? html`<${BandIcon} bandId=${band.bandId} rec=${band} size="xs" />${band.name}` : bandId}</span></td>
            <td class="num">${fmtNum(v.games)}</td>
            <td class="num">${fmtNum(v.wins)}</td>
            <td class="st-rate"><span class="st-bar" aria-hidden="true"><i style=${`width:${rate}%`}></i></span><b class="num">${pct(v.wins, v.games)}</b></td>
          </tr>`;
        })}
      </tbody>
    </table></div>` : html`<p class="st-empty">${t('还没有记录 —— 完成一局对局后，这里会开始积累。')}</p>`}
  <//>`;
}

const SUM_ROWS = [
  ['kills', N_('击倒敌人')], ['bossDamage', N_('领袖伤害')], ['dmgDealt', N_('造成伤害')], ['activatedLayers', N_('盟约层数')],
  ['merges', N_('晋升次数')], ['itemsEquipped', N_('配发装备')], ['gold', N_('消耗资金')], ['perfectRounds', N_('完美作战')],
  ['refreshes', N_('刷新次数')], ['leaks', N_('未击倒')], ['lpLost', N_('损失生命')],
];

/** 战斗累计: the self player's sums over the settled matches. */
export function CombatSums({ agg }) {
  const rows = SUM_ROWS.filter(([k]) => Number.isFinite(agg.sums[k]));
  return html`<${Section} title=${t('战斗累计')} micro="COMBAT TOTALS">
    ${rows.length ? html`<div class="st-sums">
      ${rows.map(([k, label]) => html`<div key=${k} class="st-sum"><span>${t(label)}</span><b class="num">${fmtNum(agg.sums[k])}</b></div>`)}
    </div>` : html`<p class="st-empty">${t('还没有记录 —— 完成一局对局后，这里会开始积累。')}</p>`}
  <//>`;
}

/**
 * The version filter (see the header): the version shown, every version with records (oldest period first), 全部版本 — only once records of
 * another version exist or the server enables versions.
 */
function VersionFilter({ records, value, shown }) {
  const enabled = useStore((s) => Array.isArray(s.versions));
  const have = new Set((records || []).map(recordVersion));
  have.add(shown);
  if (!enabled && have.size < 2) return null;
  const options = [...inPeriodOrder(VERSIONS.filter((v) => have.has(v.id))).map((v) => ({ value: v.id, label: versionLabel(v.id) })), { value: 'all', label: t('全部版本') }];
  return html`<div class="st-verfilter" data-testid="stats-version">
    <span class="st-verfilter__k">${t('版本')}</span>
    <${Select} label=${t('版本')} value=${value} options=${options} onChange=${id => statsStore.set({ version: id === shown ? null : id })} />
  </div>`;
}

/**
 * Can this page show `version`'s data outside a room? 第二期下半 always (its own /data/ files); another version only when
 * this server offers it (welcome.versions: content.js loads a version set from there).
 * @param {any} s the app store's state @param {string} version
 */
const versionOffered = (s, version) => version === DEFAULT_VERSION || !!welcomeVersion(s, version);

/** One 对局记录 row: what it was, who won, whether it counted and whether the settlement can be re-viewed. */
export function ReplayStatus({available,pinned=false,shared=false,unavailableLabel,marksOnly=false}){
  if(marksOnly&&(!available||(!pinned&&!shared)))return null;
  return html`<span class=${cx('st-replay-status',!available&&'is-unavailable')} aria-label=${!available?(unavailableLabel || t('无回放')):undefined}>
    ${marksOnly?null:available?html`<${Icon} name="play" title=${t('回放')} />`:html`<span>—</span>`}<span class="st-replay-marks">
      ${available&&pinned?html`<${Icon} name="pin" title=${t('固定')} />`:null}
      ${available&&shared?html`<${Icon} name="eye" title=${t('公开')} />`:null}
    </span></span>`;
}
export function HistoryMenu({rec,busy,locked,onPlay,onOpen,view=false,readOnly=false,onPin,onShare,publicId,allowSharing,quota,showPlay=true,onPrivacy,onOpenChange}){
  const [open,setOpenState]=useState(false);
  const setOpen=value=>{setOpenState(value);onOpenChange?.(value);};
  useEffect(()=>()=>onOpenChange?.(false),[onOpenChange]);
  const available=!!rec.replay?.available;
  return html`<${Button} class="st-history-menu-trigger" size="sm" square=${true} variant="secondary" icon="dots" aria-label=${t('对局操作')} disabled=${!available&&!view} onClick=${()=>setOpen(true)} />
    <${Modal} open=${open} title=${t('对局操作')} micro="MATCH ACTIONS" utility=${true} onClose=${()=>setOpen(false)}>
      ${available&&!readOnly?html`<p class="profile-note">${!allowSharing?t('回放公开总开关已关闭，此回放不会对外提供。'):rec.replay.shared?t('此回放已公开，可通过链接观看。'):t('此回放仅本人可见。')}</p>`:null}
      <div class="doctor-replay-menu">
       ${available&&showPlay?html`<${Button} variant="secondary" icon="play" disabled=${busy||locked} onClick=${()=>{setOpen(false);onPlay(rec);}}>${t('播放回放')}<//>`:null}
       ${view?html`<${Button} variant="secondary" icon="chart" onClick=${()=>{setOpen(false);onOpen(rec);}}>${t('查看结算')}<//>`:null}
       ${available&&!readOnly?html`<${Button} variant="secondary" icon="pin" aria-pressed=${rec.replay.pinned} disabled=${busy||(!rec.replay.pinned&&quota?.pinned>=quota?.pinLimit)} onClick=${()=>onPin(rec)}>${rec.replay.pinned?t('取消固定'):t('固定')}<//>
       ${publicId?html`<${Button} variant="secondary" icon="eye" disabled=${busy} onClick=${()=>onShare(rec)}>${rec.replay.shared?t('设为私密'):t('设为公开')}<//>
        <${Button} variant="secondary" icon="copy" disabled=${!allowSharing||!rec.replay.shared} onClick=${async()=>{const ok=await copyText(doctorLink(publicId,rec.matchId));toast(ok?t('已复制回放链接'):t('复制失败，请手动复制'),ok?'success':'warn');}}>${t('复制回放链接')}<//>
        ${!allowSharing?html`<${Button} variant="secondary" icon="settings" onClick=${()=>{setOpen(false);if(onPrivacy)onPrivacy();else profileStore.set({tab:'privacy'});}}>${t('公开设置')}<//>`:null}`:null}`:null}</div>
      ${available&&!readOnly?html`<p class="profile-note">${t('公开不会自动固定回放；若需长期分享，请先固定。')}</p>`:null}
    <//>`;
}
function HistoryRow({ rec, gd, onOpen, onPlay, onPin, onShare, publicId, allowSharing, busy, locked, quota }) {
  const self = selfRowOf(rec);
  const quit = rec.end === 'quit';
  const counted = countsTowardStats(rec);
  const won = self ? !!self.victory : !!rec.victory;
  const band = useArchiveBands([self?.bandId], gd, recordVersion(rec))(self?.bandId);
  const rounds = roundsOf(rec);
  const known = Number.isFinite(self?.roundsPassed) || Number.isFinite(rec.roundsPassed);
  // another version's settlement needs its data on the page (see the header): offered as a switch outside a room
  const version = recordVersion(rec);
  const shown = useStore(shownVersion);
  const inRoom = useStore((s) => !!s.room);
  const offered = useStore((s) => versionOffered(s, version));
  const other = version !== shown;
  // a quit has nothing settled; a compacted record no rows left; another version needs the lobby and this server's offer
  const view = !quit && !rec.compact && !(other && (inRoom || !offered));
  const open = () => onOpen(rec);
  return html`<tr class=${cx(quit ? 'is-quit' : won ? 'is-win' : 'is-lose', !counted && 'is-excluded', view && 'is-clickable')} data-version=${version}
      title=${!quit && !rec.compact && other ? (inRoom ? t('同盟中的数据由房间的版本决定，离开同盟后才能回看「{version}」的结算', { version: versionLabel(version) })
        : !offered ? t('这台服务器没有提供「{version}」，不能回看该局结算', { version: versionLabel(version) }) : t('切换到「{version}」查看', { version: versionLabel(version) }))
        : view ? t('点击查看该局结算') : !counted ? t('没有清完第一个回合就退出，不计入统计') : quit ? t('中途退出的对局没有结算可看') : t('较早的对局只保留汇总，不能回看结算')}
      tabIndex=${view ? 0 : undefined}
      onClick=${view ? open : undefined} onKeyDown=${view ? (e) => { if (e.target===e.currentTarget && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); open(); } } : undefined}>
    <td class="st-t">${dateTime(rec.t)}${rec.deviceOnly?html`<em class="st-chip">${t('仅此设备')}</em>`:null}</td>
    <td>${difficultyName(rec.difficulty)}</td>
    <td>${rec.roomMode === 'solo' ? t('单人') : rec.roomMode === 'coop' ? t('同盟') : '—'}</td>
    <td><span class="st-band">${band ? html`<${BandIcon} bandId=${band.bandId} rec=${band} size="xs" />${band.name}` : self?.bandId || '—'}</span></td>
    <td class="st-res">${quit ? html`<span class="t-quit">${t('中途退出')}</span>` : html`<span class=${won ? 't-win' : 't-lose'}>${won ? t('胜') : t('负')}</span>`}
      ${!counted ? html`<em class="st-chip">${t('不计入统计')}</em>` : null}
      <${VersionTag} version=${rec.version ?? null} compact=${true} class="st-chip" />${isModdedRecord(rec) ? html`<em class="st-chip">${t('非官方')}</em>` : null}</td>
    <td class="num st-round">${known ? fmtNum(rounds) : '—'}</td>
    <td><${ReplayStatus} available=${!!rec.replay?.available} pinned=${rec.replay?.pinned} shared=${allowSharing&&rec.replay?.shared} /></td>
    <td class="st-history-actions" onClick=${e=>e.stopPropagation()}><${HistoryMenu} rec=${rec} view=${view} onOpen=${onOpen} onPlay=${onPlay} busy=${busy} locked=${locked || (other && (inRoom || !offered))}
      onPin=${onPin} onShare=${onShare} publicId=${publicId} allowSharing=${allowSharing} quota=${quota} /></td>
  </tr>`;
}

/** 对局记录: every stored match, newest first, HISTORY_PAGE rows at a time. */
function History({ records, gd, onOpen, more, loading, onMore, onPlay, onPin, onShare, publicId, allowSharing, busy, locked, quota, deviceOnly=false }) {
  const [shown, setShown] = useState(HISTORY_PAGE);
  useEffect(() => setShown(HISTORY_PAGE), [deviceOnly]);
  const filtered=deviceOnly?records.filter(r=>r.deviceOnly):records;
  const rows = filtered.slice(0, shown);
  return html`<${Section} title=${t('对局记录')} micro=${`HISTORY · ${filtered.length}`}>
    ${quota?html`<div class="doctor-history-tools"><span class="st-replay-quota">${t('已保存 {n}/{limit} 个回放',{n:quota.saved,limit:quota.limit})} · ${t('已固定 {n}/{limit}',{n:quota.pinned,limit:quota.pinLimit})}</span></div>`:null}
    ${quota?html`<p class="st-hint">${locked?t('请先结束当前对局，再播放回放。'):t('新回放会替换最旧的未固定回放；对局记录始终保留。')}</p>`:null}
    ${rows.length ? html`<div class="st-tablewrap"><table class="st-table st-table--history st-table--actions">
      <thead><tr><th>${t('时间')}</th><th>${t('难度')}</th><th>${t('模式')}</th><th>${t('策略')}</th><th>${t('结果')}</th><th class="num st-round">${t('回合')}</th><th>${t('回放')}</th><th class="st-history-actions" aria-label=${t('对局操作')}></th></tr></thead>
      <tbody>${rows.map((r) => html`<${HistoryRow} key=${r.id} rec=${r} gd=${gd} onOpen=${onOpen} onPlay=${onPlay} onPin=${onPin} onShare=${onShare} publicId=${publicId} allowSharing=${allowSharing} busy=${busy} locked=${locked} quota=${quota} />`)}</tbody>
    </table></div>
    ${filtered.length > shown ? html`<div class="st-more"><${Button} size="sm" variant="secondary" onClick=${() => setShown(shown + HISTORY_PAGE)}>${t('显示更多（还有 {n} 局）', { n: filtered.length - shown })}<//></div>` : null}
    ${more&&!deviceOnly?html`<div class="st-more"><${Button} size="sm" variant="secondary" disabled=${loading} onClick=${onMore}>${t('加载更早的对局')}<//></div>`:null}
    <p class="st-hint">${t('点击一行，回看该局结算；中途退出的对局只留记录。')}</p>`
      : html`<p class="st-empty">${t('还没有记录 —— 完成一局对局后，这里会开始积累。')}</p>`}
  <//>`;
}

/** A stored match re-viewed as its settlement screen: the full game data is loaded now (the lobby alone never loads it). */
function Replay({ rec, actions, offline }) {
  const versionState = useReplayVersion(rec);
  const gd = useGameData();
  const res = useMemo(() => recordToResult(rec), [rec]);
  const readMetrics=matchKey=>{let storage;try{storage=globalThis.localStorage;}catch{/* unavailable */}return archivedCombatReader(storage,{matchId:rec.matchId,matchKey});};
  const [metrics,setMetrics]=useState(()=>readMetrics()),[metricsLoading,setMetricsLoading]=useState(false);
  const flight=useRef(null);
  const metricsLoaded=useRef(false);
  useEffect(()=>()=>flight.current?.abort(),[]);
  const loadMetrics=async()=>{
    if(metricsLoaded.current||flight.current||!rec.matchId||offline)return;
    const controller=new AbortController();flight.current=controller;setMetricsLoading(true);
    try{
      const options={signal:AbortSignal.any([controller.signal,AbortSignal.timeout(30000)])};
      let local=metrics;
      const {combat}=await userRequest('/api/user/combat?matchId='+encodeURIComponent(rec.matchId),undefined,options);
      if(!controller.signal.aborted)setMetrics(mergeCombatReader(local,combat));
      if(local.legacy && rec.replay?.available && combat.coverage.status!=='complete') {
        const {replay}=await userRequest('/api/user/replay?matchId='+encodeURIComponent(rec.matchId),undefined,options);
        const matchKey=replay.events.find(e=>e.kind==='view'&&e.key==='public'&&e.full?.combatHistoryKey)?.full.combatHistoryKey;
        local={...readMetrics(matchKey),legacy:false};
        if(!controller.signal.aborted)setMetrics(local);
      }
      if(!controller.signal.aborted) {
        setMetrics(mergeCombatReader(local,combat));metricsLoaded.current=true;
        syncArchivedCombat({matchId:rec.matchId,local,combat});
      }
    }catch{if(!controller.signal.aborted)setMetrics(current=>({...current,offline:true}));}
    finally{if(!controller.signal.aborted)setMetricsLoading(false);flight.current=null;}
  };
  if (versionState.error) return html`<p class="st-note is-warn" role="alert">${versionState.error}${versionState.retry?html`<${Button} size="sm" variant="secondary" onClick=${versionState.retry}>${t('重试')}<//>`:null}</p>`;
  if (!gd.ready || !versionState.ready) return html`<div class="st-loading"><${Spinner} size="md" /></div>`;
  return html`<${ResultView} res=${res} pub=${null} myId=${rec.selfId} quiet=${true} actions=${actions} metricsRunner=${metrics} metricsLoading=${metricsLoading} onMetricsOpen=${loadMetrics} content=${rec.content ? { cs: rec.content.cs, vanilla: false, plugins: rec.content.plugins } : null} />`;
}

/** The overlay, rendered while open (its data hooks run only then). */
function StatsScreen({ tab }) {
  const ready = useData('config', 'bands', 'assets', 'chess', 'bonds', 'items', 'backups');
  const gd = useMemo(() => makeLookups(ready), [ready, data.locale(), data.contentId()]);
  const [stats, setStats] = useState(() => loadStats());
  const [replay, setReplay] = useState(null);
  const [replayMenuOpen,setReplayMenuOpen]=useState(false);
  const [playback,setPlayback]=useState(null),[replayBusy,setReplayBusy]=useState(false);
  const playbackRef=useRef(null);playbackRef.current=playback;
  const mounted=useRef(true),replayFlight=useRef(false);
  useEffect(()=>()=>{mounted.current=false;},[]);
  const profile=useStore(s=>s,Object.is,profileStore);
  const [account,setAccount]=useState(()=>(()=>{const c=cachedAccountStats(loadPref('doctorStats',null),profile.user?.id);return c?.withModded?null:c;})());
  const [loading,setLoading]=useState(false);
  const [withModded,setWithModded]=useState(false);
  const [deviceOnly,setDeviceOnly]=useState(false);
  const [offline,setOffline]=useState(profile.status==='offline');
  const requestRef=useRef(false);
  const accountRef=useRef(account);accountRef.current=account;
  const fetchAccount=async(more=false)=>{
    if(!profile.enabled||!profile.user||requestRef.current)return;
    requestRef.current=true;setLoading(true);
    try{
      const page=await userRequest('/api/user/stats?modded='+(withModded?'1':'0')+(more?'&before='+accountRef.current.next:''));
      if(page.userId!==profile.user.id){await initProfile();throw new Error('Profile changed');}
      const next={...(more?{...accountRef.current,...page,records:[...accountRef.current.records,...page.records]}:page),withModded};
      setAccount(next);setOffline(false);profileStore.set({status:'saved'});
      savePref('doctorStats',{userId:profile.user.id,data:{...next,records:next.records.slice(0,200),next:next.records.length>200?null:next.next}});
    }catch{setOffline(true);}
    finally{requestRef.current=false;setLoading(false);}
  };
  useEffect(()=>{fetchAccount();},[withModded]);
  const boxRef = useRef(null);
  useCover(!playback, 'full', boxRef);
  const fileRef = useRef(null);
  const replayRef = useRef(null);
  replayRef.current = replay;
  const inMatch = useStore((s) => selectRoute(s) === 'game');
  useDocClass('sp-stats-open');

  // a match starting (the host pressed 开始) takes the player to its briefing: the overlay must not sit on top of it
  const matchAtOpen=useRef(inMatch);
  useEffect(() => { if (!matchAtOpen.current && inMatch) closeStats();matchAtOpen.current=inMatch; }, [inMatch]);
  useEffect(() => {
    const onKey = (e) => {
      if(publicDoctorStore.get().open||boxRef.current?.querySelector('.combat-metrics'))return;
      if (e.key !== 'Escape' || document.querySelector('.modal,.game-select-popover,.st--playback .team.has-fly')) return; // a confirm dialog on top takes the Esc
      e.preventDefault(); e.stopPropagation(); e.stopImmediatePropagation();
      if(playbackRef.current)setPlayback(null);else if (replayRef.current) setReplay(null); else closeStats();
    };
    window.addEventListener('keydown', onKey, true);
    const timer = setTimeout(() => boxRef.current?.focus?.(), 30);
    return () => { window.removeEventListener('keydown', onKey, true); clearTimeout(timer); };
  }, []);

  const records=useMemo(()=>profile.enabled?mergeAccountHistory(stats.newer?[]:stats.records,account?.records||[],account?.matchIds||[]):stats.records,[stats,account,profile.enabled]);
  const shownVersionId = useStore(shownVersion);
  const filterVersion = profile.version || shownVersionId;
  const filteredRecords = recordsOfVersion(records, filterVersion);
  const scopedAccount = filterVersion === 'all' ? account : account?.byVersion?.[filterVersion] || (filterVersion === DEFAULT_VERSION && !account?.byVersion ? account : null);
  const agg = profile.enabled?(scopedAccount?.aggregate || aggregateStats([])):aggregateStats(recordsOfVersion(stats.records,filterVersion),{modded:withModded});
  const achievement = profile.enabled ? scopedAccount?.achievements : achievementStats(recordsOfVersion(stats.records,filterVersion),{hiddenLayers:id=>!!gd.bond(id)?.noStack,modded:withModded});
  const reload = () => setStats(loadStats());

  const doExport = () => {
    try {
      const payload = exportStats(stats);
      downloadText(exportFilename(), JSON.stringify(payload));
      toast(t('已导出 {n} 条对局记录', { n: payload.records.length }), 'success');
    } catch (err) {
      toastError(err);
    }
  };
  const doFile = async (e) => {
    const file = e.currentTarget.files?.[0];
    e.currentTarget.value = ''; // allow re-picking the same file
    if (!file) return;
    if (file.size > IMPORT_MAX_CHARS) { toast(t('文件过大，无法导入'), 'error'); return; }
    try {
      const raw = JSON.parse(await readFileText(file));
      const { stats: merged, added, skipped, dropped } = importStats(raw, loadStats());
      if (added && !saveStats(merged)) { toast(t('无法写入本机存储，可能已满'), 'error'); return; }
      reload();
      const tail = (skipped ? t('（跳过重复 {skipped} 条）', { skipped }) : '') + (dropped ? t('（{n} 条无法读取）', { n: dropped }) : '');
      toast(added ? t('已导入 {added} 条记录{tail}', { added, tail }) : t('没有新记录（全部与现有数据重复）'), 'success');
    } catch (err) {
      toast(err?.code === 'stats-newer-version' ? t('导入失败：这份文件由更新版本的客户端导出，请先升级客户端') : t('导入失败：不是有效的统计导出文件'), 'error');
    }
  };
  const doClear = async () => {
    const ok = await confirmDialog({
      utility: true,
      title: t('清空统计数据'), micro: 'CLEAR STATISTICS', danger: true, okText: t('清空'),
      text: t('将删除本机保存的 {n} 条对局记录，无法恢复。', { n: stats.records.length }),
    });
    if (!ok) return;
    if (!saveStats(emptyStats())) { try { globalThis.localStorage?.removeItem('sp.pref.stats'); } catch { /* ignore */ } }
    reload();
    toast(t('已清空本机统计数据'), 'success');
  };

  const playReplay=async rec=>{
    if(replayFlight.current||inMatch||offline)return;
    replayFlight.current=true;setReplayBusy(true);
    try{
      const [{replay:body},{ReplayScreen}]=await Promise.all([userRequest('/api/user/replay?matchId='+encodeURIComponent(rec.matchId),undefined,{timeoutMs:30000}),import('./replay.js')]);
      if(mounted.current&&profileStore.get().user?.id===profile.user?.id)setPlayback({body,Screen:ReplayScreen,selfId:rec.selfId});
    }catch(e){toast(e.userCode==='REPLAY_NOT_FOUND'?t('该回放已被替换，请刷新记录。'):t('回放读取失败，请稍后重试。'),'error');}
    finally{replayFlight.current=false;if(mounted.current)setReplayBusy(false);}
  };
  const updateReplay=(rec,result)=>{
    const next={...accountRef.current,replays:result.replays,records:accountRef.current.records.map(r=>r.id===rec.matchId?{...r,replay:result.replay}:r)};
    accountRef.current=next;setAccount(next);
    setReplay(current=>current?.matchId===rec.matchId?{...current,replay:result.replay}:current);
    savePref('doctorStats',{userId:profile.user.id,data:{...next,records:next.records.slice(0,200)}});
  };
  const pinReplay=async rec=>{
    if(replayFlight.current||offline)return;
    replayFlight.current=true;setReplayBusy(true);
    try{
      const result=await userRequest('/api/user/replay/pin',{matchId:rec.matchId,pinned:!rec.replay.pinned});
      if(mounted.current&&profileStore.get().user?.id===profile.user?.id)updateReplay(rec,result);
    }catch(e){toast(e.userCode==='REPLAY_PIN_LIMIT'?t('固定名额已满，请先取消固定其他回放。'):t('操作失败，请刷新后重试。'),'error');}
    finally{replayFlight.current=false;if(mounted.current)setReplayBusy(false);}
  };
  const shareReplay=async rec=>{
    if(replayFlight.current||offline)return;
    replayFlight.current=true;setReplayBusy(true);
    try{
      const result=await userRequest('/api/user/replay/share',{matchId:rec.matchId,shared:!rec.replay.shared});
      if(mounted.current&&profileStore.get().user?.id===profile.user?.id)updateReplay(rec,result);
    }catch{toast(t('操作失败，请刷新后重试。'),'error');}
    finally{replayFlight.current=false;if(mounted.current)setReplayBusy(false);}
  };
  if(playback)return html`<${playback.Screen} replay=${playback.body} selfId=${playback.selfId} onBack=${()=>setPlayback(null)} />`;

  if (replay) return html`<div class=${cx('st','st--replay',replayMenuOpen&&'is-replay-menu-open')} ref=${boxRef} tabindex="-1" role="dialog" aria-modal="true" aria-label=${t('博士档案')}>
    <${PageHeader} onBack=${() => setReplay(null)} backTitle=${t('返回统计')} title=${t('对局记录')} micro="MATCH RECORD" />
    <${Replay} rec=${replay} offline=${offline} actions=${replay.replay?.available?html`
      <${Button} class="st-replay-play" variant="secondary" size="sm" icon="play" title=${t('播放回放')} aria-label=${t('播放回放')} disabled=${replayBusy||inMatch||offline} onClick=${()=>playReplay(replay)}>${t('播放回放')}<//>
      <${ReplayStatus} available=${true} pinned=${replay.replay.pinned} shared=${profile.user?.visibility?.replays&&replay.replay.shared} marksOnly=${true} />
      <${HistoryMenu} rec=${replay} onOpenChange=${setReplayMenuOpen} showPlay=${false} busy=${replayBusy||offline} locked=${inMatch} onPin=${pinReplay} onShare=${shareReplay} publicId=${profile.user?.publicId} allowSharing=${profile.user?.visibility?.replays} quota=${account?.replays}
        onPrivacy=${()=>{setReplay(null);profileStore.set({tab:'privacy'});}} />`:null} />
  </div>`;

  const empty = !records.length;
  const tabs=profile.enabled?TABS:TABS.filter(x=>!['profile','privacy'].includes(x.id));
  return html`<div class="st" role="dialog" aria-modal="true" aria-label=${t('博士档案')} tabindex="-1" ref=${boxRef}>
    <div class="st__bg" aria-hidden="true"></div>
    <${PageHeader} onBack=${closeStats} title=${t('博士档案')} micro="DOCTOR ARCHIVE" />
    <header class="st-top doctor-top doctor-top--compact">
      <nav class="st-tabs doctor-tabs" role="tablist" aria-label=${t('博士档案')}>${tabs.map(x=>html`<button key=${x.id} type="button" role="tab" aria-selected=${x.id===tab} data-tab=${x.id} class=${cx('st-tab',x.id===tab&&'is-on')} onClick=${()=>statsStore.set({tab:x.id})}>${t(x.name)}</button>`)}</nav>
      <div class="st-top__right">${profile.enabled?html`<${Button} variant="secondary" size="sm" icon="refresh" disabled=${loading} onClick=${()=>fetchAccount()}>${t('刷新')}<//>`:null}</div>
    </header>
    ${offline?html`<p class="st-note is-warn">${t('暂时无法同步，正在显示已缓存的档案与此设备记录，不影响开始游戏。')}</p>`:null}
    ${agg.missingFrame?html`<p class="st-note">${t('部分早期结算缺少时长与隐秘核心信息，相关汇总暂不显示。')}</p>`:null}
    ${stats.damaged ? html`<p class="st-note is-warn"><${Icon} name="warn" />${t('本机保存的统计数据无法读取，已另存为备份，从现在起重新记录。')}</p>` : null}
    ${stats.dropped ? html`<p class="st-note is-warn"><${Icon} name="warn" />${t('有 {n} 条记录已损坏，已忽略。', { n: stats.dropped })}</p>` : null}
    <main class="st-body" data-tab=${tab}>
      ${!['profile','privacy','manage'].includes(tab)?html`<div class="doctor-filters" role="group" aria-label=${t('筛选')}>
        <${VersionFilter} records=${records} value=${filterVersion} shown=${shownVersionId} />
        <label class=${cx('doctor-filter doctor-modded',withModded&&'is-on',loading&&'is-disabled')}><input type="checkbox" checked=${withModded} disabled=${loading} onChange=${e=>{setAccount(null);setWithModded(e.currentTarget.checked);}} />${t('含插件对局')}</label>
        ${tab==='history'?html`<label class=${cx('doctor-filter',deviceOnly&&'is-on')}><input type="checkbox" checked=${deviceOnly} onChange=${e=>setDeviceOnly(e.currentTarget.checked)} />${t('仅看此设备记录')}</label>`:null}
      </div>`:null}
      ${!ready ? html`<div class="st-loading"><${Spinner} size="md" /></div>`
        : tab==='profile'&&profile.user ? html`<${ProfileEditor} user=${profile.user} />`
        : tab==='privacy'&&profile.user ? html`<${ProfileVisibility} user=${profile.user} />`
        : tab==='manage' ? html`<div class="doctor-management">${profile.enabled?html`<${ProfileRecovery} />`:null}
          <section><h3 class="st-sec__h">${t('此设备的记录')}</h3><p class="profile-note">${t('导入、导出和清空只影响此设备，不修改已保存的档案战绩。')}</p>
          <div class="doctor-actions"><${Button} variant="secondary" size="md" data-testid="stats-export" disabled=${!stats.records.length||stats.newer} onClick=${doExport}>${t('导出')}<//><${Button} variant="secondary" size="md" data-testid="stats-import" disabled=${stats.newer} onClick=${()=>fileRef.current?.click()}>${t('导入')}<//><${Button} variant="danger" size="md" data-testid="stats-clear" disabled=${!stats.records.length||stats.newer} onClick=${doClear}>${t('清空此设备记录')}<//></div>
          <input ref=${fileRef} type="file" accept="application/json,.json" hidden onChange=${doFile} /></section></div>`
        : tab==='history' ? html`<${History} records=${filteredRecords} deviceOnly=${deviceOnly} gd=${gd} onOpen=${setReplay} more=${account?.next} loading=${loading} onMore=${()=>fetchAccount(true)} onPlay=${playReplay} onPin=${pinReplay} onShare=${shareReplay} publicId=${profile.user?.publicId} allowSharing=${profile.user?.visibility?.replays} busy=${replayBusy||offline} locked=${inMatch} quota=${account?.replays} />`
        : stats.newer&&!profile.enabled ? html`<p class="st-empty">${t('检测到更新版本的统计数据，请先升级客户端再查看，以免覆盖数据。')}</p>`
        : tab==='achievements' ? achievement?html`<${AchievementContent} s=${achievement} gd=${gd} />`:html`<div class="st-loading"><${Spinner} size="md" /></div>`
        : !agg.count ? html`<div class="st-empty"><p>${loading?t('正在读取…'):offline&&!account?t('此设备尚无档案缓存，请稍后刷新；已有本机记录仍可查看。'):t('还没有记录 —— 完成一局对局后，这里会开始积累。')}</p>${!empty?html`<${Button} variant="secondary" onClick=${()=>statsStore.set({tab:'history'})}>${t('查看此设备的旧记录')}<//>`:null}</div>`
        : tab==='bands' ? html`<${Bands} agg=${agg} gd=${gd} version=${filterVersion} />`
        : tab==='totals' ? html`<${CombatSums} agg=${agg} />`
        : html`<${Overview} agg=${agg} gd=${gd} account=${profile.enabled} />`}
    </main>
  </div>`;
}

/**
 * 成就统计 (the lobby's achievement card, PR #643 — the event's 卫戍协议：盟约 achievement window, video 1:28–1:43; the
 * lobby's statistics entry by the maintainer's decision of 2026-10-21): one scrolling window under an orange banner — the
 * doctor's line and titles, 卫戍成就 (the peak alliance's match and the single-match records), 盟约记录 and 策略记录. It
 * only reads this browser's records (`peekStatsRecords`: a damaged or newer store is left for 统计数据 to handle) and,
 * like 统计数据 with 「含插件对局」 off, leaves the gameplay-plugin matches out of every block (achievementRecords for the
 * peak and the marks); 查看完整统计 opens 统计数据. The lineup's portraits, 自选 units and gear need chess / backups / items:
 * loaded here, since nothing on the lobby path loads them.
 * In 规程's season the banner is the official 规程 one (owner recording 2026-11-30, video 1 0:05–0:20; §37.399): a dark red
 * band with the season's key art (`bg_season_on`) faint behind it and the 「卫戍协议【规程】」 lockup (`common_title`) at the
 * right — its name as text without the local-client art — over the same dark window; every block below is unchanged
 * (盟约记录 / 策略记录 are already this browser's top three). In both looks with 设置「经典界面」 on or off.
 * @param {{ onClose: () => void }} props
 */
export function AchievementDialog({ onClose }) {
  useEffect(() => { openStats('achievements'); onClose?.(); }, []);
  return null;
}

/** Global stats viewer host — mounted once by main.js; renders nothing (and loads nothing) until opened. */
export function StatsHost() {
  useEffect(ensureDoctorStyles,[]);
  const { open, tab } = useStore((s) => s, Object.is, statsStore);
  if (!open) return null;
  return html`<${StatsScreen} key=${profileStore.get().user?.id||'device'} tab=${tab} />`;
}
