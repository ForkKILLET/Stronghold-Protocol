import { SettingsDataManagement } from './settingsDataManagement.js';
import { Select } from './select.js';
import { PersonalizationSection } from './personalization.js';
import { SettingsBrowser } from './settingsBrowser.js';
// Player settings (BGM/SFX/voice volume, the voice dub 语音语言, mute, damage numbers, the optional 弹药数量 under an ammo
// skill's bar — not in the official HUD, off by default, PR #552 —, the optional 作战统计 panel — off by default,
// PR #618 —, render quality, 文字大小, the
// shortcut keys): a tiny observable store persisted in localStorage (`sp.pref.settings`), applied to the audio manager
// and to the document on every change, plus the settings modal — which also holds the language switch (ui/lang.js; kept
// apart in `sp.pref.lang`; under it a note while the current language's pack is a machine translation,
// `_meta.machineTranslated`) and the 快捷键 section that rebinds the in-match shortcuts (the key map:
// ui/gameLogic/shortcuts.js; the community request 「快捷键可不可以自己设置」, the owner's decision of 2026-10-07) and
// 问题反馈, which copies the diagnostics of this page for a bug report (diag.js: the error log, this browser, optionally
// the battle on screen; nothing is uploaded). 素材存储 asks the browser to keep this site's storage, where an imported asset
// pack lives (assetCache.js), and 清理旧版本素材 deletes the imported copies this server's version no longer uses
// (assetPack.js pruneImportedAssets; both the maintainer's requests of 2026-10-17). The lobby and the room open it from a 设置 button next to 玩法说明
// (SettingsButton, GitHub #238); the title screen and the match have their own gear.
// 外观插件 (DESIGN §32 P1a, the design study's §7.5): a switch for each cosmetic plugin of scope `personal` the server's
// catalogue lists (content.js) — kept in this browser (`sp.pref.cosmetics`), never sent, seen by this player alone and
// never part of a battle; the section is left out when the server has none. The switched-on ones form a set like a
// room's (content.js personalSet): one another needs is on as 「自动」 and cannot be switched off alone, a switch that
// would make a conflict is refused with the room's message, and a chosen one left out (it conflicts now) says so.
//
// 文字大小 (textSize, applied by applyTextSize): the interface text root `--t` of css/theme.css — a phone clamps the
// layout root `1rem` at 40 px (theme.css), which left the .18rem body text at 7.2 CSS px while the browser's own font
// settings only inflate the glyphs inside fixed boxes (and page zoom is off: index.html's viewport, ui/device.js).
// Only font-size declarations read `--t`, so the board, the HUD bands the prep camera keeps clear and the detail
// card's side do not move — the field is sized from the host element's clientWidth (render/app.js).
// 异形屏适配 (ui/screenFit.js): imported here, ahead of main.js's first render, so the stored offsets are on at boot.

import { useEffect, useLayoutEffect, useRef, useState } from '../../vendor/hooks.module.js';
import { html, Modal, Button, Icon, MicroLabel, Tooltip, confirmDialog } from './components.js';
import { createStore, useStore, loadPref, savePref, store } from '../store.js';
import { data } from '../data.js';
import { sanitizeSettings, DEFAULT_SHORTCUTS, sanitizeShortcuts, shortcutLabel, VOICE_LANGS, TEXT_SIZES } from './gameLogic.js';
import { GIcon } from './gameComponents.js';
import { settingsStore } from './settingsStore.js';
export { settingsStore } from './settingsStore.js';
import { audio } from '../audio.js';
import { detectFeatures, isIOS } from './device.js';
import { ResourceRow } from './resourcePanel.js';
import { FRAME_RATES } from '../frameRate.js';
import { LangToggle, machineTranslationNote, communityTranslationNote } from './lang.js';
import { t, tc, tParts, N_ } from '../../../shared/i18n.js';
import { errorCount, currentBattle, diagnosticsText, ISSUE_TRACKERS } from '../diag.js';
import { copyText } from './clipboard.js';
import { catalog, loadCatalog, cosmeticPlugins, installedCount, isPersonalCosmetic, personal, personalApplied, personalSet, pluginName, setPersonalPlugin } from '../content.js';
import { resolveThemeVars, themeVarsOf } from '../../../shared/plugins/theme.js';
import { setUiPlugin, uiPluginEntries, uiPlugins } from './uiPlugins.js';
import { UI_LIMITS } from '../../../shared/plugins/ui.js';
import { toast, describeError } from './toasts.js';
import { pluginMicro } from './pluginTag.js';
// 皮肤 (docs/SKINS.md): the global display rule the 显示其他玩家的皮肤 switch follows. ui/skins.js costs nothing new here:
// it is already on the boot path (main.js → screens/loadout.js / ui/loadoutSync.js) and imports only store.js and
// data.js, both of which settings.js reaches through content.js — no cycle, no asset store (it must NOT load assets.js:
// test/ui/plugins.e2e.test.js pins that a server without plugins never fetches it).
import { hasAnySkinChoices } from './skins.js';
import { fxAvailable } from '../render/vfx/available.js';
import { resolveOfficialFx } from '../render/vfx/tier.js';
import { ScreenFitSection } from './screenFit.js';
import { shopCapability } from './shop/gate.js';
import { cosmetics } from '../cosmetics.js';
import { ThemeSection } from './themeSettings.js';
import { openThemeScreen } from '../screens/themeScreen.js';
import { applyUiTheme, bindThemeSettings, bootUiThemes, composeLocalManifest, importedThemeGroups, onImportedThemeGroups, syncThemeVoiceVolume } from '../uiTheme.js';
import { themeNeedsRegulationShop } from '../../../shared/uiTheme.js';
import { applyCursor } from './cursor.js';
import { performanceProbe } from '../performanceProbe.js';

const cx = (...parts) => parts.filter(Boolean).join(' ');

/** Settings store: volumes, voices, damageNumbers, officialDamageNumbers, ammoCount, deploymentZoom, quality, textSize, fpsLimit and preload options. Shortcuts persist separately. */
export const shortcutsStore = createStore(sanitizeShortcuts(loadPref('shortcuts', DEFAULT_SHORTCUTS)));

/**
 * 设置 →「文字大小」: put the step on <html data-text> — css/theme.css turns it into the text root `--t`
 * (`:root[data-text="md"] { --t: … }`), which every readable font-size reads; no layout value does. The attribute
 * (not an inline style) keeps the default in the stylesheet: without it — no JavaScript, an old saved profile, a
 * value a future version dropped — the page is the design's own sizes. Values outside TEXT_SIZES fall back to 小.
 * @param {'sm'|'md'|'lg'|'xl'} v
 */
export function applyTextSize(v) {
  const el = globalThis.document?.documentElement;
  if (el) el.dataset.text = TEXT_SIZES.includes(v) ? v : 'sm';
}

settingsStore.subscribe((s) => {
  savePref('settings', sanitizeSettings(s));
  audio.setVolumes(s);
  audio.setVoiceLang(s.voiceLang, s.voiceOverrides);
  audio.setVoiceNative(s.voiceNative);
  // 显示其他玩家的皮肤 also decides whose outfit a teammate's operator speaks in (#733: as it is drawn)
  audio.setOtherSkins(s.otherSkins);
  applyTextSize(s.textSize);
  applyCursor(s.arknightsCursor);
  performanceProbe.setEnabled(s.performanceProbe);
  applyUiTheme(s.uiTheme);
  syncThemeVoiceVolume();
});
shortcutsStore.subscribe((s) => savePref('shortcuts', sanitizeShortcuts(s)));
audio.setVolumes(settingsStore.get());
audio.setVoiceLang(settingsStore.get().voiceLang, settingsStore.get().voiceOverrides);
audio.setVoiceNative(settingsStore.get().voiceNative);
audio.setOtherSkins(settingsStore.get().otherSkins);
// before the first render (main.js boot renders after its imports ran): the stored step is on screen without a flash
applyTextSize(settingsStore.get().textSize);
applyCursor(settingsStore.get().arknightsCursor);
performanceProbe.setEnabled(settingsStore.get().performanceProbe);

/** @param {Partial<ReturnType<typeof sanitizeSettings>>} patch */
export function updateSettings(patch) {
  settingsStore.set(sanitizeSettings({ ...settingsStore.get(), ...patch }));
}

/** Preact hook: current settings. */
export const useSettings = () => useStore((s) => s, Object.is, settingsStore);
export const useShortcuts = () => useStore((s) => s, Object.is, shortcutsStore);

/**
 * The label of the key a rebindable shortcut has right now ('R', 'Space' …) — the HUD's key hints (shop bar, ready,
 * underframe). Read at render: the game screen re-renders when the settings dialog closes.
 * @param {'buy'|'refresh'|'freeze'|'levelUp'|'retreat'|'sell'|'ready'} action
 */
export const hotkeyLabelOf = (action) => shortcutLabel(shortcutsStore.get(), action);

function Slider({ label, micro, value, onInput, icon }) {
  const pct = Math.round(value * 100);
  return html`<label class="set-row">
    <span class="set-row__label"><${Icon} name=${icon} />${label}<${MicroLabel}>${micro}<//></span>
    <input class="set-range" type="range" min="0" max="100" step="5" value=${pct} style=${`--pct:${pct}%`}
      onInput=${(e) => onInput(Number(e.currentTarget.value) / 100)} />
    <span class="set-row__val num">${pct}</span>
  </label>`;
}

function Toggle({ label, micro, value, onChange, testId, disabled = false, describedBy }) {
  return html`<div class="set-row">
    <span class="set-row__label">${label}<${MicroLabel}>${micro}<//></span>
    <button type="button" class=${`set-toggle${value ? ' is-on' : ''}`} role="switch" aria-label=${label} data-testid=${testId} aria-checked=${value ? 'true' : 'false'} disabled=${disabled} aria-describedby=${describedBy}
      onClick=${() => { if (!disabled) onChange(!value); }}><i></i><span>${value ? tc('toggle', '开启') : tc('toggle', '关闭')}</span></button>
  </div>`;
}

/** Theme-controlled presentation does not overwrite the player's independent layout preference. */
export function RegulationShopSetting({ settings, onChange }) {
  const forced = themeNeedsRegulationShop(settings.uiTheme);
  return html`<${Toggle} label=${t('使用规程商店界面')} micro="REGULATION HUD"
    value=${forced || settings.officialRegulationHud === true} disabled=${forced} testId="regulation-hud"
    describedBy=${forced ? 'regulation-hud-theme-hint' : undefined} onChange=${onChange} />
    ${forced ? html`<p class="set-hint" id="regulation-hud-theme-hint">${t('由当前主题启用，仅在规程赛季生效。切换主题后恢复原设置。')}</p>` : null}`;
}

/** Display order only: 低 / 中 / 高, the same direction as 官方特效 关 / 精简 / 完整. Stored values stay high | medium | low. */
const QUALITY = [['low', N_('低')], ['medium', N_('中')], ['high', N_('高')]];
/**
 * 官方特效 (0.3.0, render/vfx): the official battle effects the server's owner extracted from their own client (the
 * server serves them: every player of that server sees the owner's extraction) — normal attacks, projectiles, hits,
 * statuses, deaths, deploys, the operators' skills and a 秘术师's stored energies; 关 / 精简 / 完整. The stored default
 * 'auto' shows as the tier it resolves to (完整 on a desktop, 精简 on a touch device, render/vfx/tier.js); the row is
 * left out when no effects were extracted (data/local-fx.json lists none).
 */
const OFFICIAL_FX = [['off', N_('关')], ['lite', N_('精简')], ['full', N_('完整')]];
/**
 * 文字大小: one step of TEXT_SIZES (ui/gameLogic/settings.js) with its label — 小 is the design's own sizes, the others
 * raise the text root `--t` (css/theme.css) and with it every readable font-size; the board and the HUD's boxes stay.
 */
const TEXT_SCALES = [['sm', N_('小')], ['md', N_('中')], ['lg', N_('大')], ['xl', N_('特大')]];
/**
 * 语音语言: each dub named in its own language, like the interface language switch (ui/lang.js) — the owner's
 * 「中文 / 日本語 / English / 한국어」; VOICE_LANGS order. Each name is that language's own script.
 * The 本土语言 switch beside them is a separate boolean (voiceNative), not a fifth global dub.
 */
const VOICE_LANG_NAMES = { cn: '中文', jp: '日本語', en: 'English', kr: '한국어' }; // i18n-ignore
const VOICE_LANG_TAGS = { cn: 'zh', jp: 'ja', en: 'en', kr: 'ko' };
/** Where a report goes: the upstream issue tracker (shown as text the player can select; a link may open nothing). */
export const ISSUES_URL = ISSUE_TRACKERS.mainline;

/**
 * 问题反馈: copy the diagnostics of this page (diag.js) for a GitHub issue — the errors recorded since the page opened,
 * this browser and device, where the player is, and, switched on by default while a battle is on screen, that battle's
 * spec (the dev tools replay it). Player names, the room code and the token are replaced; nothing is uploaded. Laid out
 * like 快捷键 above it (a head with its button, a hint, the result line); the battle switch is the settings' Toggle, and
 * when the clipboard refuses (some in-app browsers), the report is shown selected in a box styled like 干员调配's 导出.
 */
/** The result line of 复制诊断信息, by outcome (msgids: translated when shown, so a language switch reaches it). */
const DIAG_NOTES = { copied: N_('已复制诊断信息，可以粘贴到 GitHub issue 中'), refused: N_('无法写入剪贴板，请手动复制下面的内容') };

function DiagSection() {
  const [attach, setAttach] = useState(true);
  const [note, setNote] = useState(null);       // 'copied' | 'refused' | null: the result line
  const [manual, setManual] = useState(null);   // the report, when the clipboard refused it
  const boxRef = useRef(null);
  // the box opens selected for a manual copy, scrolled to its first line (select() leaves it at the end)
  useLayoutEffect(() => {
    const el = boxRef.current;
    if (manual && el) { el.focus(); el.select(); el.scrollTop = 0; }
  }, [manual]);
  const n = errorCount();
  const battle = currentBattle();
  const copy = async () => {
    const text = diagnosticsText({ state: store.get(), settings: settingsStore.get(), attachBattle: attach && !!battle, personal: personalApplied() });
    const ok = await copyText(text);
    setManual(ok ? null : text);
    setNote(ok ? 'copied' : 'refused');
  };
  return html`<section class="set-diag" aria-labelledby="set-diag-title">
    <div class="set-keys__head">
      <span class="set-row__label" id="set-diag-title">${t('问题反馈')}<${MicroLabel}>DIAGNOSTICS<//></span>
      <${Button} variant="secondary" size="sm" icon="copy" class="set-diag__copy" data-testid="diag-copy" onClick=${copy}>${t('复制诊断信息')}<//>
    </div>
    <p class="set-hint">${t('遇到问题时，复制诊断信息并粘贴到 GitHub issue 中，开发者就能看到出错时的情况。诊断信息只在本机生成，不会自动上传；玩家名和房间号会被替换。')}</p>
    <div class="set-diag__meta">
      <span class="set-diag__stat">${t('已记录的错误')}<b class=${cx('set-diag__count num', n > 0 && 'is-warn')} data-testid="diag-count">${n}</b></span>

    </div>
    <div class="set-diag__targets">
      <a href=${ISSUE_TRACKERS.fork} target="_blank" rel="noopener noreferrer">${t('本分支问题反馈')}</a><p>${t('本站界面、博士档案和部署问题优先在这里反馈；不确定时也可先报这里。')}</p>
      <a href=${ISSUE_TRACKERS.mainline} target="_blank" rel="noopener noreferrer">${t('主线问题反馈')}</a><p>${t('在未开启插件的原版中也能复现的游戏规则问题，可反馈给主线。')}</p>
    </div>
    ${battle ? html`<${Toggle} label=${t('附上本场战斗')} micro="BATTLE DATA" value=${attach} onChange=${setAttach} />
      <p class="set-hint set-diag__battle-hint">${t('开发者可以用附上的战斗数据重现这场战斗。')}</p>` : null}
    ${note ? html`<p class=${cx('set-keys__note', note === 'refused' && 'is-warn')} role="status" aria-live="polite">${t(DIAG_NOTES[note])}</p>` : null}
    ${manual ? html`<textarea ref=${boxRef} class="set-diag__text" data-testid="diag-text" spellcheck=${false} readOnly
      aria-label=${t('诊断信息')} value=${manual}></textarea>` : null}
  </section>`;
}

function PerformanceProbeSection({ enabled }) {
  const download = () => {
    const blob = new Blob([JSON.stringify(performanceProbe.report(), null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob), link = document.createElement('a');
    link.href = url;
    link.download = `stronghold-performance-${Date.now()}.json`;
    link.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };
  return html`<section class="set-diag">
    <${Toggle} label=${t('性能探针')} micro="PERFORMANCE PROBE" value=${enabled}
      onChange=${value => updateSettings({ performanceProbe: value })} />
    <p class="set-hint">${t('开启后持续记录卡顿前后的帧间隔、主线程延迟和渲染摘要，记录仅保存在本页内存中，不会自动上传。')}</p>
    <p class="set-hint">${t('开启状态保存在本机；刷新后开始新的记录，关闭探针会清空记录。后台标签页的停顿不计为卡顿。')}</p>
    <div class="set-keys__head">
      <${Button} variant="secondary" size="sm" data-testid="performance-export" disabled=${!enabled} onClick=${download}>${t('导出性能记录')}<//>
      <${Button} variant="secondary" size="sm" data-testid="performance-clear" disabled=${!enabled}
        onClick=${() => { performanceProbe.clear(); toast(t('性能记录已清空')); }}>${t('清空性能记录')}<//>
    </div>
  </section>`;
}

/**
 * 外观插件 (see the header): the server's cosmetic plugins of scope `personal`, each with its switch; nothing when there
 * is none. The catalogue is fetched again when the section opens (a plugin dropped in meanwhile shows) — on a server that
 * has plugins only (content.js installedCount: a server without any is never asked for it).
 */
function CosmeticSection() {
  const cat = useStore((s) => s, Object.is, catalog);
  const ids = useStore((s) => s.ids, Object.is, personal);
  const installed = useStore(installedCount);
  const s = useSettings();
  useEffect(() => { if (installed) loadCatalog({ force: true }); }, [installed]);
  const entries = installed ? cosmeticPlugins(cat.plugins, 'personal') : [];
  const list = entries.filter(isPersonalCosmetic);
  // The 显示其他玩家的皮肤 switch is on screen with or without a PERSONAL plugin — an appearance can also come from a
  // set the player is not in (a watched match's cosmetics are the watcher's own layers), and a switch that appears only
  // when the catalogue happens to have loaded would look like a bug. It follows the same GLOBAL rule the 皮肤 section
  // does (ui/skins.js hasAnySkinChoices: at least one operator of the composed manifest has a wear-able skin), so a
  // session with no such appearance draws nothing here — an installation without a cosmetic layer keeps exactly the
  // settings it had before this feature, the switch included (test/ui/plugins.e2e.test.js asserts the section is absent
  // on a server without plugins). The list below is NOT gated: it is where a switched-off plugin is switched back on.
  if (!list.length) return null;
  const set = personalSet(ids, entries);
  const applied = new Set(set.order);
  const auto = new Set(set.auto);
  const winners = resolveThemeVars(set.order.map((id) => {
    const p = entries.find((x) => x.id === id);
    return { id, vars: themeVarsOf(p) };
  }));
  const flip = (id, on) => { const r = setPersonalPlugin(id, on); if ('error' in r) toast(describeError(r.error), 'warn'); };
  return html`<section class="set-plugins" aria-labelledby="set-plugins-title" data-testid="personal-plugins">
    <div class="set-keys__head">
      <span class="set-row__label" id="set-plugins-title">${t('外观插件')}<${MicroLabel}>COSMETIC PLUGINS<//></span>
    </div>
    <p class="set-hint">${t('只改变你自己看到的画面和声音，不影响其他博士，也不影响战斗；插件为非官方制作。')}</p>
    ${winners.map((w) => html`<p key=${w.name} class="set-hint set-theme-win">${t('{token} 由「{name}」生效', { token: w.name, name: pluginName(list.find((p) => p.id === w.pluginId) || { id: w.pluginId }) })}</p>`)}
    ${list.map((p) => {
      // on: applied (chosen, or 「自动」: another one needs it) — or chosen but left out now (a conflict): switch it off
      const skipped = set.skipped.includes(p.id);
      const on = applied.has(p.id) || skipped;
      const isAuto = auto.has(p.id);
      return html`<div key=${p.id} class="set-row" data-plugin=${p.id}>
        <span class="set-row__label">${pluginName(p)}${isAuto ? html` <span class="plugrow__badge">${t('自动')}</span>` : null}<${MicroLabel}>${pluginMicro(p)}<//>
          ${skipped ? html`<span class="set-hint is-warn">${t('与其他已开启的插件冲突或缺少所需插件，没有生效')}</span>` : null}</span>
        <button type="button" class=${`set-toggle${on ? ' is-on' : ''}`} role="switch" aria-checked=${on ? 'true' : 'false'} aria-label=${pluginName(p)}
          disabled=${isAuto && !ids.includes(p.id)} onClick=${() => flip(p.id, !on)}><i></i><span>${on ? tc('toggle', '开启') : tc('toggle', '关闭')}</span></button>
      </div>`;
    })}
  </section>`;
}

/**
 * 设置「显示其他玩家的皮肤」 (docs/SKINS.md): whether this browser draws the appearance another player chose
 * (`UnitInfo.skin`, published by the match — `Match.publicView().players[].skins`).
 *
 * Pure client preference, never sent: turning it off makes every OTHER seat's piece draw the operator's own model,
 * 干员调配 its own choice alone. The asymmetry is deliberate and documented — their screen keeps showing their skin, so
 * a co-op's players may see different models for the same piece. On by default: the appearance is what its owner chose
 * it for, and this is the switch for a player who prefers the official model of everyone else.
 * @param {{ value: boolean, onSet: (v: boolean) => void }} props
 */
function OtherSkinsRow({ value, onSet }) {
  return html`<${Toggle} label=${t('显示其他玩家的皮肤')} micro="OTHER SKINS"
    value=${value} onChange=${(v) => onSet(v)} />`;
}

/**
 * 界面插件 (DESIGN §32.8): each loaded ui plugin of scope `personal`, switched on in this browser only
 * (`sp.pref.ui-plugins`). It cannot play the match and it does not change what anyone else sees.
 */
function UiPluginSection() {
  const cat = useStore((s) => s, Object.is, catalog);
  const ids = useStore((s) => s.ids, Object.is, uiPlugins);
  const installed = useStore(installedCount);
  useEffect(() => { if (installed) loadCatalog({ force: true }); }, [installed]);
  const list = installed ? uiPluginEntries(cat.plugins) : [];
  if (!installed || (cat.status !== 'ready' && !list.length && !ids.length)) return null;
  if (!list.length && !ids.length) return null;
  const onIds = new Set(ids);
  const flip = (id, on) => {
    const r = setUiPlugin(id, on);
    if (!r.error) return;
    toast(r.error === 'PLUGIN_LIMIT' ? t('最多同时开启 {n} 个界面插件', { n: UI_LIMITS.maxPlugins }) : describeError(r.error), 'warn');
  };
  return html`<section class="set-plugins" aria-labelledby="set-ui-plugins-title" data-testid="ui-plugins">
    <div class="set-keys__head">
      <span class="set-row__label" id="set-ui-plugins-title">${t('界面插件')}<${MicroLabel}>UI PLUGINS<//></span>
    </div>
    <p class="set-hint">${t('只改变这个浏览器里的界面，不能替你操作对局，也不影响其他博士；插件为非官方制作。')}</p>
    ${!list.length ? html`<p class="set-hint">${t('本服务器没有可开启的界面插件')}</p>` : list.map((p) => {
      const on = onIds.has(p.id);
      return html`<div key=${p.id} class="set-row" data-plugin=${p.id}>
        <span class="set-row__label">${pluginName(p)}<${MicroLabel}>${pluginMicro(p)}<//></span>
        <button type="button" class=${`set-toggle${on ? ' is-on' : ''}`} role="switch" aria-checked=${on ? 'true' : 'false'} aria-label=${pluginName(p)}
          onClick=${() => flip(p.id, !on)}><i></i><span>${on ? tc('toggle', '开启') : tc('toggle', '关闭')}</span></button>
      </div>`;
    })}
  </section>`;
}

/**
 * Settings modal.
 * @param {{ open: boolean, onClose: Function }} props
 */
/**
 * 素材存储: the 导入素材包 dialog asks for persistent storage once, as an import ends (ui/assetImport.js); this button asks
 * again whenever the player wants, and the line under it says what the browser answers now (navigator.storage.persisted).
 * Chrome and Edge decide silently from their own signals, Firefox asks the player; neither answer outlives a manual clear
 * of the site's data. StorageManager exists only in a secure context: on plain http to a LAN IP the line says so and
 * there is no button. Laid out like 问题反馈 below it.
 */
const SETTINGS_CATEGORIES = [
  { id: 'interface', label: N_('界面'), micro: 'INTERFACE' },
  { id: 'audio', label: N_('声音'), micro: 'AUDIO' },
  { id: 'battle', label: N_('战斗显示'), micro: 'BATTLE' },
  { id: 'controls', label: N_('操作'), micro: 'CONTROLS' },
  { id: 'appearance', label: N_('个性化'), micro: 'APPEARANCE' },
  { id: 'resources', label: N_('资源与反馈'), micro: 'RESOURCES' },
];

export function SettingsModal({ open, onClose }) {
  const s = useSettings();
  const [tested, setTested] = useState(false);
  const [touchUi] = useState(() => detectFeatures().coarse && !detectFeatures().fine);
  const [shortcutOpen, setShortcutOpen] = useState(false);
  // The canvas shop's card-mark switches belong to a canvas theme: read the same local groups game.js hands to
  // shopCapability, and re-read them when the local manifest arrives (the settings dialog can open first).
  const [localGroups, setLocalGroups] = useState(() => data.get('local')?.groups || null);
  useEffect(() => {
    const read = () => setLocalGroups(data.get('local')?.groups || null);
    read();
    return data.subscribe((name) => { if (name === 'local') read(); });
  }, []);
  const mtNote = machineTranslationNote(); // a pack marked as machine translation says so under the switch
  const communityNote = communityTranslationNote(); // version i18n marked communityTranslated (act3 Terra fills)
  const [fxOk, setFxOk] = useState(false);  // effects extracted from the local client: the 官方特效 row shows
  // only while it is open (the title page keeps the modal mounted, closed), and from the effects' own file list: the
  // asset store (assets.js) is not loaded before a match (test/ui/plugins.e2e.test.js). A Phase 1a extraction (0.3.0
  // development builds only) listed its effects in data/local-assets.json instead and shows no row: re-extract.
  useEffect(() => {
    if (!open) return undefined;
    let live = true;
    const update = () => fxAvailable(null).then((ok) => { if (live) setFxOk(!!ok || Object.values(cosmetics.apply({}).fx || {}).some(e => Object.keys(e.config?.flipbooks || {}).length || e.index)); }, () => {});
    update();
    const off = cosmetics.subscribe(update);
    return () => { live = false; off(); };
  }, [open]);
  const fxTier = resolveOfficialFx(s.officialFx, true);
  const entries = [
    { id: 'language', category: 'interface', render: () => html`
      <div class="set-row">
        <span class="set-row__label">${t('界面语言')}<${MicroLabel}>LANGUAGE<//></span>
        <${LangToggle} class="set-lang" />
      </div>
      ${mtNote ? html`<p class="set-hint set-lang-note" data-testid="lang-mt-note">${mtNote}</p>` : null}
      ${communityNote ? html`<p class="set-hint set-lang-note" data-testid="lang-community-note">${communityNote}</p>` : null}
    ` },
    { id: 'skipStartup', category: 'interface', render: () => html`
      <${Toggle} label=${t('跳过启动界面')} micro="DIRECT ENTRY" value=${s.skipStartup}
        testId="skip-startup" onChange=${(v) => updateSettings({ skipStartup: v })} />
      <p class="set-hint">${t('开启后，下次打开游戏时跳过开场动画和标题页，直接进入主页；没有有效博士代号时仍需输入。')}</p>
    ` },
    { id: 'textSize', category: 'interface', render: () => html`
      <div class="set-row">
        <span class="set-row__label">${t('文字大小')}<${MicroLabel}>TEXT SIZE<//></span>
        <div class="set-seg set-textsize" role="radiogroup" aria-label=${t('文字大小')} data-testid="text-size">
          ${TEXT_SCALES.map(([id, label]) => html`<button key=${id} type="button" role="radio" aria-checked=${s.textSize === id ? 'true' : 'false'}
            class=${s.textSize === id ? 'is-on' : ''} onClick=${() => updateSettings({ textSize: id })}>${t(label)}</button>`)}
        </div>
      </div>
      <p class="set-hint set-textsize-note">${t('调整界面文字大小，棋盘保持原比例。')}</p>
    ` },
    { id: 'screenFit', category: 'interface', render: () => html`
      <${ScreenFitSection} />
    ` },
    { id: 'bgm', category: 'audio', render: () => html`
      <${Slider} label=${t('背景音乐')} micro="BGM" icon="play" value=${s.bgm} onInput=${(v) => updateSettings({ bgm: v })} />
    ` },
    { id: 'voiceVolume', category: 'audio', render: () => html`
      <${Slider} label=${t('干员语音')} micro="VOICE" icon="mic" value=${s.voice} onInput=${(v) => updateSettings({ voice: v })} />
    ` },
    { id: 'voiceLanguage', category: 'audio', render: () => html`
      <div class="set-row">
        <span class="set-row__label">${t('语音语言')}<${MicroLabel}>VOICE LANGUAGE<//></span>
        <div class="set-voice">
          <${Select} label=${t('语音语言')} data-testid="voice-lang" value=${s.voiceLang}
            options=${VOICE_LANGS.map(id=>({value:id,label:VOICE_LANG_NAMES[id],lang:VOICE_LANG_TAGS[id]}))} onChange=${voiceLang=>updateSettings({voiceLang})} />
        </div>
      </div>
    ` },
    { id: 'voiceNative', category: 'audio', render: () => html`
      <${Toggle} label=${t('优先本土配音')} micro="NATIVE VOICE" value=${s.voiceNative} testId="voice-native" onChange=${voiceNative => updateSettings({voiceNative})} />
      <p class="set-hint">${t('本土配音由干员决定，不是界面语言；单独指定的干员配音优先于全局设置。')}</p>
    ` },
    { id: 'voiceSubtitles', category: 'audio', render: () => html`
      <${Toggle} label=${t('显示字幕')} micro="SUBTITLES" value=${s.voiceSubtitles} onChange=${voiceSubtitles => updateSettings({ voiceSubtitles })} />
    ` },
    { id: 'voiceSubtitleMode', category: 'audio', render: () => html`
      <div class="set-row">
        <span class="set-row__label">${t('其它语种字幕')}<${MicroLabel}>SUBTITLE LANGUAGE<//></span>
        <${Select} label=${t('其它语种字幕')} data-testid="voice-subtitle-mode" value=${s.voiceSubtitleMode} disabled=${!s.voiceSubtitles}
          options=${[{ value: 'ui', label: t('仅 UI 语言') }, { value: 'dual', label: t('双语') }, { value: 'voice', label: t('仅语音语言') }]}
          onChange=${voiceSubtitleMode => updateSettings({ voiceSubtitleMode })} />
      </div>
      <p class="set-hint">${t('字幕跟随实际播放的台词；相同语言不重复显示。部分本土配音暂无原文字幕。')}</p>
    ` },
    { id: 'sfx', category: 'audio', render: () => html`
      <${Slider} label=${t('音效')} micro="SFX" icon="signal" value=${s.sfx}
                 onInput=${(v) => { updateSettings({ sfx: v }); if (!tested) { setTested(true); setTimeout(() => setTested(false), 400); audio.sfx('click'); } }} />
    ` },
    { id: 'muted', category: 'audio', render: () => html`
      <${Toggle} label=${t('静音')} micro="MUTE" value=${s.muted} onChange=${(v) => updateSettings({ muted: v })} />
    ` },
    { id: 'damageNumbers', category: 'battle', render: () => html`
      <${Toggle} label=${t('显示伤害数字')} micro="DAMAGE NUMBERS" value=${s.damageNumbers} onChange=${(v) => updateSettings({ damageNumbers: v })} />
    ` },
    { id: 'officialDamageNumbers', category: 'battle', render: () => html`
      <${Toggle} label=${t('官方伤害数字')} micro="OFFICIAL NUMBERS" value=${s.officialDamageNumbers} onChange=${(v) => updateSettings({ officialDamageNumbers: v })} />
      <p class="set-hint">${t('只显示达到官方暴击条件的红色数字。关闭时仍显示每一次命中。')}</p>
    ` },
    { id: 'ammoCount', category: 'battle', render: () => html`
      <${Toggle} label=${t('显示弹药与能量数量')} micro="AMMO & ENERGY" value=${s.ammoEnergyCount} onChange=${(v) => updateSettings({ ammoEnergyCount: v })} />
      <p class="set-hint">${t('弹药类技能开启时，在弹药条下方显示剩余弹药 / 总弹药数（如 13/14）；秘术师的血条下方显示储存的攻击能量 / 上限（如 2/3）。官方界面没有这些数字。')}</p>
    ` },
    { id: 'deploymentZoom', category: 'battle', render: () => html`
      <${Toggle} label=${t('部署时镜头缩放')} micro="DEPLOYMENT ZOOM" value=${s.deploymentZoom} onChange=${(v) => updateSettings({ deploymentZoom: v })} />
      <p class="set-hint">${t('放置或移动干员、装备时临时收起商店并放大棋盘，结束后恢复。默认关闭，不影响手动收起商店。')}</p>
    ` },
    { id: 'bondTimers', category: 'battle', render: () => html`
      <${Toggle} label=${t('盟约效果剩余时间')} micro="BOND TIMERS" value=${s.bondTimers} onChange=${(v) => updateSettings({ bondTimers: v })} />
      <p class="set-hint">${t('在选中单位的详情中显示叙拉古、萨尔贡效果的剩余时间；萨尔贡显示层数与下一层到期时间。官方界面没有这些数字。')}</p>
    ` },
    { id: 'watchDuringBattle', category: 'battle', render: () => html`
      <${Toggle} label=${t('作战中查看队友')} micro="WATCH IN BATTLE" value=${s.watchDuringBattle} onChange=${(v) => updateSettings({ watchDuringBattle: v })} />
      <p class="set-hint">${t('打开后，自己的作战还没结束时也能点队友前往查看，最终攻势和隐秘核心里也能看另一组。查看时本机要多演算一场战斗，较慢的设备可能卡顿。')}</p>
    ` },
    { id: 'shopFoldRewardHint', category: 'controls', render: () => {
      // The canvas shop only (a DOM-bar player has the reminder pill already); offered while a canvas theme is
      // selected, like the card-mark switches.
      if (!shopCapability(localGroups, s.uiTheme).ok) return null;
      return html`
        <${Toggle} label=${t('折叠商店时保留奖励按钮')} micro="FOLDED REWARD" value=${s.shopFoldRewardHint} onChange=${(v) => updateSettings({ shopFoldRewardHint: v })} />
        <p class="set-hint">${t('折叠商店后，如果还有待选奖励，在展开按钮旁保留奖励按钮（显示奖励名和数量）；默认关闭，折叠时和刷新/冻结一起收起。')}</p>
      `;
    } },
    { id: 'quality', category: 'battle', render: () => html`
      <div class="set-row">
        <span class="set-row__label">${t('画面质量')}<${MicroLabel}>QUALITY<//></span>
        <div class="set-seg" role="radiogroup">
          ${QUALITY.map(([id, label]) => html`<button key=${id} type="button" role="radio" aria-checked=${s.quality === id ? 'true' : 'false'}
            class=${s.quality === id ? 'is-on' : ''} onClick=${() => updateSettings({ quality: id })}>${t(label)}</button>`)}
        </div>
      </div>
    ` },
    { id: 'officialFx', category: 'battle', render: () => html`
      ${fxOk ? html`<div class="set-row" data-testid="official-fx">
        <span class="set-row__label">${t('官方特效')}<${MicroLabel}>OFFICIAL FX<//></span>
        <div class="set-seg" role="radiogroup" aria-label=${t('官方特效')}>
          ${OFFICIAL_FX.map(([id, label]) => html`<button key=${id} type="button" role="radio" aria-checked=${fxTier === id ? 'true' : 'false'}
            class=${fxTier === id ? 'is-on' : ''} onClick=${() => updateSettings({ officialFx: id })}>${t(label)}</button>`)}
        </div>
      </div>
      <p class="set-hint">${t('使用服主从自己的游戏客户端提取的官方战斗特效（普攻、弹道、命中、状态、阵亡、部署，干员、召唤物和敌人的技能与天赋，以及秘术师储存的能量），连到这台服务器的玩家看到的都是服主提取的这一份；提取里没有的或对战中没有时机的（如只在游戏内部条件下触发的天赋效果）仍为本作的特效。精简：半分辨率贴图、粒子减半，适合手机。只在 3D 棋盘上显示。')}</p>` : null}
    ` },
    { id: 'fpsLimit', category: 'battle', render: () => html`
      <div class="set-row set-row--fps">
        <span class="set-row__label">${t('帧率上限')}<${MicroLabel}>FRAME RATE<//></span>
        <div class="set-seg set-seg--fps" role="radiogroup" aria-label=${t('帧率上限')}>
          ${FRAME_RATES.map((limit) => html`<button key=${limit} type="button" role="radio" aria-checked=${s.fpsLimit === limit ? 'true' : 'false'}
            aria-label=${limit ? `${limit} FPS` : t('不限帧率')} class=${s.fpsLimit === limit ? 'is-on' : ''}
            onClick=${() => updateSettings({ fpsLimit: limit })}>${limit || t('不限')}</button>`)}
        </div>
      </div>
    ` },
    { id: 'hotkeys', category: 'controls', render: () => html`
      <div class="set-row"><span class="set-row__label"><${Icon} name="keyboard" />${t('快捷键')}<${MicroLabel}>SHORTCUTS<//></span>
        <${Button} variant="secondary" size="sm" class="settings-page-action" icon="edit" aria-haspopup="dialog" onClick=${() => setShortcutOpen(true)}>${t('修改快捷键')}<//></div>
    ` },
    { id: 'wakeLock', category: 'controls', render: () => html`
      <${Toggle} label=${t('全屏时保持屏幕常亮')} micro="SCREEN WAKE LOCK" value=${s.fullscreenWakeLock} onChange=${(v) => updateSettings({ fullscreenWakeLock: v })} />
      <p class="set-hint" data-testid="wake-lock-hint">${tParts(isIOS()
        ? N_('全屏期间始终保持屏幕常亮（{support}）；iOS低电量模式下可能不生效。')
        : N_('全屏期间始终保持屏幕常亮（{support}）。'), {
        support: html`<${Tooltip} tap=${true} id="wake-lock-requirements" placement="bottom"
          text=${t('需要 HTTPS 或可信的本地地址（如 localhost），浏览器支持 Screen Wake Lock API，且页面保持在前台。系统设置仍可能限制生效。')}>
          <button type="button" class="set-hint__help" aria-describedby="wake-lock-requirements">${t('需要环境支持')}<${Icon} name="info" /></button>
        <//>`,
      })}</p>
    ` },
    { id: 'inputHint', category: 'controls', render: () => html`
      ${touchUi
        ? html`<p class="set-hint">${t('触屏操作：点击单位选中（撤退 / 出售）· 长按单位或卡牌查看详情 · 拖动部署后滑动选择朝向')}</p>`
        : html`<p class="set-hint">${t('快捷键可在“修改快捷键”中自定义。')}<kbd>Esc</kbd> ${t('关闭弹窗 · 右键查看详情')}</p>`}
    ` },
    // 更换主题 (§37.404): the dialog closes, the official theme screen opens over the screen behind it
    { id: 'theme', category: 'appearance', render: () => html`
      <${ThemeSection} activeId=${s.uiTheme || ''} onOpenScreen=${() => { onClose?.(); openThemeScreen(); }} />
    ` },
    { id: 'themeMotion', category: 'appearance', render: () => html`
      <${Toggle} label=${t('主题动画')} micro="THEME MOTION" value=${s.themeMotion} onChange=${(v) => updateSettings({ themeMotion: v })} />
      <p class="set-hint" data-testid="theme-motion-hint">${t('规程里乌萨斯齐心团、可露希尔主题界面的循环动画（倒计时与按钮的闪光等）。关闭后只显示静态画面，适合配置较低的设备；系统开启“减少动态效果”时也不播放。')}</p>
    ` },
    // 自制界面跟随主题 (§37.455): the match UI we made ourselves takes the pack's colours and own_* frames
    { id: 'themeOwnUi', category: 'appearance', render: () => html`
      <${Toggle} label=${t('自制界面跟随主题')} micro="THEME OWN UI" value=${s.themeOwnUi} onChange=${(v) => updateSettings({ themeOwnUi: v })} />
      <p class="set-hint" data-testid="theme-own-ui-hint">${t('对局里我们自己做的界面（设置等弹窗、左侧玩家列表、右侧效果栏、左下角按钮）使用主题的配色和边框')}</p>
    ` },
    // 经典界面 (§37.398, the owner 2026-11-30): the earlier remake screens the official-look restorations replaced. The
    // 干员调配 overlay's remembered view is dropped on a switch, so it opens on the setting's default view again
    { id: 'classicUi', category: 'appearance', render: () => html`
      <${Toggle} label=${t('经典界面')} micro="CLASSIC UI" value=${s.classicUi} testId="classic-ui"
        onChange=${(v) => { updateSettings({ classicUi: v }); savePref('loadout.view', null); }} />
      <p class="set-hint" data-testid="classic-ui-hint">${t('开启后，干员调配默认显示经典列表，大厅收起协议数据库和更换主题入口。')}</p>
    ` },
    // 卡面技能图标展示: the skill badge is configurable in both shop renderers.
    { id: 'shopMarkSkill', category: 'appearance', render: () => html`
      <${Toggle} label=${t('卡面技能图标展示')} micro="SKILL ICON" value=${s.shopMarkSkill} onChange=${(v) => updateSettings({ shopMarkSkill: v })} />
    ` },
    { id: 'shopMarks', category: 'appearance', render: () => {
      // Only while the selected theme can mount the canvas shop (the gate's own capability test): every other
      // theme keeps the DOM bar, where these switches would do nothing — so they are not offered there.
      if (!shopCapability(localGroups, s.uiTheme).ok) return null;
      return html`
        <${Toggle} label=${t('替补自选标记展示')} micro="STAND-IN / DIY" value=${s.shopMarkStandIn} onChange=${(v) => updateSettings({ shopMarkStandIn: v })} />
        <${Toggle} label=${t('晋升和持有进度展示')} micro="PROMOTION & OWNED" value=${s.shopMarkProgress} onChange=${(v) => updateSettings({ shopMarkProgress: v })} />
      `;
    } },
    { id: 'regulationHud', category: 'appearance', render: () => html`
      <${RegulationShopSetting} settings=${s} onChange=${v => updateSettings({ officialRegulationHud: v })} />
    ` },
    { id: 'personalization', category: 'appearance', render: () => html`
      <${PersonalizationSection} />
    ` },
    { id: 'cursor', category: 'appearance', render: () => html`
      <${Toggle} label=${t('骷髅手指光标')} micro="PRTS CURSOR" value=${s.arknightsCursor} testId="arknights-cursor" onChange=${v => updateSettings({ arknightsCursor: v })} />
      <p class="set-hint">${t('使用明日方舟的骷髅手指光标；文字输入、拖动和缩放仍保留系统光标。')}</p>
    ` },
    { id: 'skins', category: 'appearance', render: () => html`
      <${Toggle} label=${t('启用皮肤')} micro="SKINS" value=${s.skinsEnabled} onChange=${(v) => updateSettings({ skinsEnabled: v })} />
      <p class="set-hint">${t('开启后可在干员调配中选择皮肤，并显示其他玩家的皮肤。关闭时全部显示默认外观，保留已选皮肤。')}</p>
    ` },
    { id: 'otherSkins', category: 'appearance', render: () => html`
      <${OtherSkinsRow} value=${s.otherSkins !== false} onSet=${v => updateSettings({otherSkins:v})} />
    ` },
    { id: 'cosmeticPlugins', category: 'appearance', render: () => html`
      <${CosmeticSection} />
    ` },
    { id: 'uiPlugins', category: 'appearance', render: () => html`
      <${UiPluginSection} />
    ` },
    { id: 'localSettings', category: 'resources', render: () => html`<${SettingsDataManagement} />` },
    { id: 'resources', category: 'resources', render: () => html`
      <${ResourceRow} enabled=${s.preload} onChange=${(v) => updateSettings({ preload: v })} />
    ` },
    { id: 'diagnostics', category: 'resources', render: () => html`
      <${DiagSection} />
    ` },
    { id: 'performanceProbe', category: 'resources', render: () => html`
      <${PerformanceProbeSection} enabled=${s.performanceProbe} />
    ` },
  ];
  return html`<${Modal} open=${open} onClose=${onClose} title=${t('设置')} micro="SETTINGS" width="min(max(10.4rem, 32px, calc(760px * var(--sp-ui, 1))), calc(100vw - 32px))" utility=${true} class="settings-modal"
    actions=${html`<${Button} variant="primary" icon="check" onClick=${onClose}>${t('完成')}<//>`}>
    <${SettingsBrowser} categories=${SETTINGS_CATEGORIES} entries=${entries} />
    <${ShortcutModal} open=${shortcutOpen} onClose=${() => setShortcutOpen(false)} />
  <//>`;
}

const SHORTCUT_LABELS = {
  viewEnemies: [N_('查看本回合怪物'), 'W'], freeze: [N_('冻结'), 'S'], refresh: [N_('刷新'), 'R'], ready: [N_('准备'), 'C'],
  sell: [N_('售卖当前选中干员'), 'X'], retreat: [N_('撤离当前干员'), 'Q'], levelUp: [N_('升级等级'), 'G'], togglePause: [N_('暂停/继续作战')],
};

function ShortcutModal({ open, onClose }) {
  const shortcuts = useShortcuts();
  const [editing, setEditing] = useState(null);
  const [error, setError] = useState('');
  const listenRef = useRef(null);
  useEffect(() => { if (editing) listenRef.current?.focus?.(); }, [editing]);
  const setKey = (action, e) => {
    // Tab leaves capture with normal focus movement; Escape cancels before the modal stack sees it.
    if (e.key === 'Tab') { setEditing(null); setError(''); return; }
    e.preventDefault(); e.stopPropagation();
    if (e.key === 'Escape') { setEditing(null); setError(''); return; }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const code = e.code;
    if (!code || !/^Key[A-Z]|^Digit[0-9]|^Space$|^Arrow/.test(code)) { setError(t('请使用字母、数字、方向键或空格')); return; }
    const other = Object.entries(shortcuts).find(([a, v]) => a !== action && v === code);
    if (other) { setError(t('与“{0}”重复', { 0: t(SHORTCUT_LABELS[other[0]]?.[0] || other[0]) })); return; }
    shortcutsStore.set({ [action]: code }); setEditing(null); setError('');
  };
  const reset = () => { shortcutsStore.set({ ...DEFAULT_SHORTCUTS }); setEditing(null); setError(''); };
  return html`<${Modal} open=${open} title=${t('修改快捷键')} micro="KEYBOARD SHORTCUTS" width="6.5rem" onClose=${onClose} utility=${true} class="settings-shortcuts-modal"
      actions=${html`<${Button} variant="secondary" icon="refresh" onClick=${reset}>${t('重置默认')}<//><${Button} variant="primary" icon="check" onClick=${onClose}>${t('完成')}<//>`}>
    <div class="shortcut-list">
      ${Object.entries(SHORTCUT_LABELS).map(([action, [label]]) => html`<div key=${action} class="shortcut-row">
        <span>${t(label)}</span>
        <div class="shortcut-binding">
          ${editing === action
            ? html`<button ref=${listenRef} type="button" class="shortcut-key is-listening" onKeyDown=${(e) => setKey(action, e)}>${t('请按键…')}</button>`
            : html`<button type="button" class="shortcut-key" onClick=${() => { setEditing(action); setError(''); }}>${shortcutLabel(shortcuts, action) || t('未绑定')}</button>`}
          ${action === 'togglePause' && shortcuts[action] ? html`<button type="button" class="shortcut-key shortcut-clear"
            aria-label=${t('解除绑定')} title=${t('解除绑定')} onClick=${() => { shortcutsStore.set({ togglePause: '' }); setEditing(null); setError(''); }}>×</button>` : null}
        </div>
      </div>`)}
      ${error ? html`<p class="shortcut-error">${error}</p>` : html`<p class="set-hint">${t('点击按键后，再按下要绑定的新键。重复按键会被拒绝。')}</p>`}
    </div>
  <//>`;
}

/**
 * The 设置 button of the lobby and the room (GitHub #238 — before it the settings were reachable only from the title
 * screen and a running match): the twin of the 玩法说明 button (ui/guide.js GuideButton), with the settings modal behind it
 * (mounted only while open). The same modal as the title screen's and the match's: nothing in it is match-only.
 * `square`: the gear alone (the lobby's top bar), the name stays title / aria-label — like GuideButton's.
 * @param {{ class?: string, size?: 'sm'|'md'|'lg'|'xl', variant?: string, label?: string, square?: boolean }} props
 */
export function SettingsButton({ class: cls, size = 'sm', variant = 'ghost', label = t('设置'), square = false }) {
  const [open, setOpen] = useState(false);
  return html`<${Button} variant=${variant} size=${size} square=${square} class=${cx('settings-btn', cls)} onClick=${() => setOpen(true)}
      title=${t('设置')} aria-label=${t('设置')} data-testid="settings-btn"><${GIcon} name="gear" class="btn__icon" />${square ? null : label}<//>
    ${open ? html`<${SettingsModal} open=${true} onClose=${() => setOpen(false)} />` : null}`;
}

bindThemeSettings({
  get: () => settingsStore.get(),
  set: (patch) => settingsStore.set(sanitizeSettings({ ...settingsStore.get(), ...patch })),
  config: () => data.get('config'),
});
data.subscribe((name) => {
  if (name === 'config') applyUiTheme(settingsStore.get().uiTheme);
});

// The official themes this browser imported (§37.232) join the local art manifest every screen reads
// (data.get('local').groups): the prefab HUD, the 规程 card faces and the banners find their sprites there. A group the
// server serves wins; with nothing imported the manifest is the server's own.
let localIn = null;
let groupsIn = null;
let localOut = null;
function localWithImportedThemes(local) {
  const groups = importedThemeGroups();
  if (local !== localIn || groups !== groupsIn) {
    localIn = local;
    groupsIn = groups;
    localOut = composeLocalManifest(local, groups);
  }
  return localOut;
}
localWithImportedThemes.withMissing = true;
data.setView('local', localWithImportedThemes);
onImportedThemeGroups(() => data.setView('local', localWithImportedThemes));

bootUiThemes();
