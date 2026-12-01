import { LadderOptions } from './ladderOptions.js';
import { PageHeader } from './pageHeader.js';
import { html, Fragment, Button, MicroLabel, DifficultyIcon, DifficultyTag, Icon } from './components.js';
import { PrepTimePicker } from './prepTime.js';
import { BATTLE_SPEEDS, HIDDEN_CORE_RULES, PAUSE_MODES } from '../../../shared/roomOptions.js';
import { DIFFICULTIES, DIFFICULTY_NAMES, DIFFICULTY_COLORS } from '../../../shared/constants.js';
import { prepTimeLabel } from './prepTime.js';
import { t, N_ } from '../../../shared/i18n.js';

const PAUSE_LABELS = { vote: N_('投票通过'), veto: N_('一票否决') };
const HIDDEN_CORE_LABELS = { layers: N_('层数门槛'), peak: N_('临时层数门槛'), none: N_('无门槛') };
const HIDDEN_CORE_HINTS = {
  layers: N_('进入最终攻势时，全队已激活的盟约须合计超过 1200 层。'),
  peak: N_('取每位玩家在最终攻势中已激活盟约的最高总层数（含临时层数），全队峰值之和须超过 1200 层。'),
  none: N_('本局免除层数要求，仍须赢得最终攻势且队伍生命值大于 1。'),
};

export function HiddenCoreRulePicker({ value, onChange, difficulty, disabled }) {
  return html`<section class="prep-setting" aria-label=${t('隐秘核心资格')}>
    <div class="prep-setting__title"><${Icon} name="rook" /><span>${t('隐秘核心资格')}</span><${MicroLabel}>HIDDEN CORE<//></div>
    <div class="prep-setting__choices">${HIDDEN_CORE_RULES.map(rule => html`<button type="button" key=${rule}
      class=${rule === value ? 'is-active' : ''} aria-pressed=${rule === value}
      disabled=${disabled} onClick=${() => onChange(rule)}>${t(HIDDEN_CORE_LABELS[rule])}</button>`)}</div>
    <p class="prep-setting__hint">${difficulty === 'FUNNY' ? t('当前难度没有隐秘核心。') : t(HIDDEN_CORE_HINTS[value])}</p>
  </section>`;
}

/** A dedicated page; draft values belong to LobbyScreen and survive going back. */
export function RoomOptionsPage({mode, prepChoice, onPrepChange, onBack, disabled=false, children, battleSpeed=2, onSpeedChange=()=>{}, pauseMode='veto', onPauseModeChange=()=>{}, hiddenCoreRule=null, onHiddenCoreRuleChange=()=>{}, difficulty='NORMAL', onDifficultyChange=()=>{}, onSave=onBack, readOnly=false, tab='basic', onTabChange=null, pluginContent=null,difficulties=DIFFICULTIES,soloTimeLabel=null,ladder=null,modeId=null,onMode=()=>{}}) {
 return html`<div class="screen room-options-screen">
  <${PageHeader} onBack=${onBack} title=${t('模拟配置')} micro="ROOM CONFIGURATION" />
  ${onTabChange?html`<nav class="room-options__tabs" aria-label=${t('模拟配置')}>
    <button type="button" class=${tab==='basic'?'is-on':''} aria-pressed=${tab==='basic'} disabled=${disabled} onClick=${()=>onTabChange('basic')}>${t('基础配置')}</button>
    <button type="button" class=${tab==='plugins'?'is-on':''} aria-pressed=${tab==='plugins'} disabled=${disabled || (!readOnly && !valid(prepChoice))} onClick=${()=>onTabChange('plugins')}>${t('玩法插件')}</button>
  </nav>`:null}
  <main class="room-options__frame brackets"><div class=${`room-options__body${tab==='basic'?' room-options__body--basic':''}`}>
   ${tab==='plugins'?pluginContent:html`<${Fragment}>
   <section class="prep-setting" aria-label=${t('模拟难度')}><div class="prep-setting__title"><${Icon} name="rook" /><span>${t('模拟难度')}</span><${MicroLabel}>DIFFICULTY<//></div>
    ${ladder ? html`<${LadderOptions} ladder=${ladder} modeId=${modeId} onMode=${onMode} disabled=${disabled || readOnly} />` : html`<div class="prep-setting__choices prep-setting__choices--speed">${difficulties.map(d => html`<button type="button" key=${d} disabled=${disabled || readOnly} class=${d===difficulty?'is-active':''} aria-pressed=${d===difficulty} style=${`--d-color:${DIFFICULTY_COLORS[d]}`} onClick=${()=>onDifficultyChange(d)}><${DifficultyIcon} difficulty=${d} />${t(DIFFICULTY_NAMES[d])}</button>`)}</div>`}
   </section>
   <${RoomPacingControls} soloTimeLabel=${soloTimeLabel} mode=${mode} prepChoice=${prepChoice} onPrepChange=${onPrepChange} battleSpeed=${battleSpeed} onSpeedChange=${onSpeedChange} pauseMode=${pauseMode} onPauseModeChange=${onPauseModeChange} disabled=${disabled || readOnly} />
   ${hiddenCoreRule ? html`<${HiddenCoreRulePicker} value=${hiddenCoreRule} onChange=${onHiddenCoreRuleChange} difficulty=${difficulty} disabled=${disabled || readOnly} />` : null}
   <//>`}
   ${children}
  </div><footer class="room-options__actions">
   ${tab==='plugins'?html`<${Button} variant="primary" icon="check" onClick=${onBack}>${t('返回房间')}<//>`:readOnly ? null : html`<${Button} variant="primary" icon="check" disabled=${disabled || (mode==='coop' && !valid(prepChoice))} onClick=${onSave}>${t('保存并返回')}<//>`}
  </footer></main>
 </div>`;
}
import { validPrepChoice as valid } from './prepTime.js';


export function RoomConfigSummary({mode, difficulty, prepMultiplier=null, prepSeconds=null, battleSpeed=2, pauseMode='vote', hiddenCoreRule=null, onOpen, editable=true, disabled=false, contentLabel=null,soloTimeLabel=null,modeName=null}) {
 return html`<div class="room-config-summary setup-action-group">
  <div class="room-config-summary__values"><${DifficultyTag} difficulty=${difficulty} name=${modeName} size="sm" />
   <span>${t('休整期')} ${mode==='solo'?(soloTimeLabel||t('不限时')):prepSeconds!=null?t('每回合 {seconds} 秒',{seconds:prepSeconds}):prepTimeLabel(prepMultiplier)}</span>
   <span>${t('战斗倍速')} ${battleSpeed}×</span>
   ${mode==='coop'?html`<span>${t('暂停模式')} ${t(PAUSE_LABELS[pauseMode] || PAUSE_LABELS.vote)}</span>`:null}
   ${hiddenCoreRule && hiddenCoreRule !== 'layers' && difficulty !== 'FUNNY' ? html`<span>${t('隐秘核心资格')} · ${t(HIDDEN_CORE_LABELS[hiddenCoreRule])}</span>` : null}
   ${contentLabel?html`<span>${contentLabel}</span>`:null}</div>
  <${Button} variant="secondary" size="lg" icon="edit" disabled=${disabled} onClick=${onOpen}>${editable?t('调整配置'):t('查看配置')}<//>
 </div>`;
}

/** Pacing controls shared by creation and the room configuration page. */
export function RoomPacingControls({mode, prepChoice=null, onPrepChange=()=>{}, battleSpeed=2, onSpeedChange=()=>{}, pauseMode='veto', onPauseModeChange=()=>{}, disabled=false, readOnly=false, soloTimeLabel=null, soloControl=null}) {
 if(mode==='match') return html`<section class="prep-setting protocol-fixed"><div class="prep-setting__title">${t('公共匹配规则')}<${MicroLabel}>MATCH RULES<//></div>
  <p>${t('休整期按回合默认时长，战斗倍速为 2×，使用原版规则。')}</p><p>${t('投票通过：所有在线且未淘汰的玩家同意后暂停。')}</p><p class="prep-setting__hint">${t('所有队友使用一致的公共规则；自定义配置请创建同盟模拟。')}</p></section>`;
 return html`<${Fragment}>
   ${mode==='coop'  ? html`<${PrepTimePicker} value=${prepChoice} onChange=${onPrepChange} disabled=${disabled || readOnly} />` : html`<section class="prep-setting" aria-label=${t('休整期时长')}><div class="prep-setting__title"><${Icon} name="hourglass" /><span>${t('休整期时长')}</span><${MicroLabel}>PREPARATION<//></div>${soloControl}<p class="prep-setting__hint">${soloTimeLabel||t('独立模拟休整期不限时。')}</p></section>`}
   <section class="prep-setting" aria-label=${t('战斗倍速')}><div class="prep-setting__title"><${Icon} name="play" /><span>${t('战斗倍速')}</span><${MicroLabel}>BATTLE SPEED<//></div>
    <div class="prep-setting__choices prep-setting__choices--speed">${BATTLE_SPEEDS.map(speed => html`<button type="button" key=${speed} disabled=${disabled || readOnly} class=${speed===battleSpeed?'is-active':''} aria-pressed=${speed===battleSpeed} onClick=${()=>onSpeedChange(speed)}>${speed}×${speed===2?t('（默认）'):''}</button>`)}</div>
    <p class="prep-setting__hint">${t('全员使用相同倍速；自定义倍速仅支持好友 / AI 组队。')}</p>
   </section>
   ${mode==='coop'?html`<section class="prep-setting" aria-label=${t('暂停模式')}>
    <div class="prep-setting__title"><${Icon} name="pause" /><span>${t('暂停模式')}</span><${MicroLabel}>PAUSE MODE<//></div>
    <div class="prep-setting__choices prep-setting__choices--speed">${PAUSE_MODES.map(value=>html`<button type="button" key=${value} disabled=${disabled || readOnly} class=${value===pauseMode?'is-active':''} aria-pressed=${value===pauseMode} onClick=${()=>onPauseModeChange(value)}>${t(PAUSE_LABELS[value])}${value==='veto'?t('（默认）'):''}</button>`)}</div>
    <p class="prep-setting__hint">${pauseMode==='veto'?t('一票否决：一人发起即可暂停，任一队友可拒绝并恢复。'):t('投票通过：所有在线且未淘汰的玩家同意后暂停。')}</p>
   </section>`:null}
 <//>`;
}
