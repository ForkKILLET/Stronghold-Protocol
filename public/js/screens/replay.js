import { commandText, commandStatus } from '../ui/bandCommand.js';
import {useReplayVersion} from '../ui/replayVersion.js';
import {useCallback,useEffect,useLayoutEffect,useMemo,useRef,useState} from '../../vendor/hooks.module.js';
import {html,Button,Icon,MicroLabel,Spinner} from '../ui/components.js';
import {Select} from '../ui/select.js';
import {PageHeader} from '../ui/pageHeader.js';
import {ShopBar} from '../ui/shopBar.js';
import {TeamPanel,fusedItemIds} from '../ui/teamPanel.js';
import {FieldSwitcher} from '../ui/combatHud.js';
import {GAME_FILES,RichText} from '../ui/gameComponents.js';
import {data,useData,getMode} from '../data.js';
import {modeOffBonds,ownDiyRecord} from '../ui/gameLogic.js';
import {offerBlocksPrep} from '../ui/offerOverlay.js';
import {ReplayTimeline} from '../../../shared/replays.js';
import {ReplayCanvas} from '../replays/canvas.js';
import {t,N_} from '../../../shared/i18n.js';

const ACTIONS={
 'g.buy':N_('招募'), 'g.refresh':N_('刷新'), 'g.freeze':N_('冻结／解冻'), 'g.levelUp':N_('升级调度中心'),
 'g.sell':N_('出售'), 'g.move':N_('调整部署'), 'g.equip':N_('配发装备'), 'g.art':N_('使用战术道具'),
 'g.destroy':N_('销毁'), 'g.reward':N_('领取奖励'), 'g.choice':N_('选择奖励'), 'g.band':N_('选择策略'),
 'g.bandSkip':N_('跳过策略'), 'g.ready':N_('准备就绪'), 'g.infoReady':N_('确认情报'),
 'g.bondGroup':N_('选择盟约组'), 'g.diyBring':N_('确认自编'), 'g.command':N_('使用指令'), 'g.commandChoice':N_('更换指令'),
 'g.autoplay':N_('调整托管'), 'g.pause':N_('暂停／继续'),
};
const PHASES={INFO_CHECK:N_('情报确认'),BAND_DRAFT:N_('策略选择'),CUSTOM_CHECK:N_('选择自编'),BATTLE_CHECK:N_('协议启动'),ROUND_START:N_('回合开始'),PREP:N_('休整期'),SP_DRAFT:N_('选择奖励'),COMBAT:N_('作战'),UNITE:N_('联防'),SETTLE:N_('回合结算'),FINAL_ASSAULT:N_('最终攻势'),HIDDEN_CORE:N_('隐秘核心'),RESULT:N_('对局结算')};
const stamp=ms=>{const s=Math.floor(ms/1000);return `${Math.floor(s/60)}:${String(s%60).padStart(2,'0')}`;};
// Fit the same in-game DOM HUD into the replay's smaller field. The surrounding
// HUD publishes its measured height, including the tools, so the camera can
// keep the bench clear (the 2D fallback reserves that space directly).
function ReplayShop({priv,pub}){
 const dock=useRef(null),bar=useRef(null);
 useLayoutEffect(()=>{
  const host=dock.current,shop=bar.current,field=host?.parentElement;
  if(!host||!shop||!field)return;
  const fit=()=>{
   const w=shop.offsetWidth,h=shop.offsetHeight;
   if(!w||!h)return;
   const scale=Math.min(1,Math.max(0,field.clientWidth-16)/w,field.clientHeight*.42/h);
   host.style.setProperty('--replay-shop-k',String(scale));
   const height=`${Math.ceil(h*scale)+8}px`;
   host.style.height=height;
   field.style.setProperty('--replay-shop-height',height);
  };
  fit();
  const ro=new ResizeObserver(fit);
  ro.observe(field);ro.observe(shop);
  return()=>{ro.disconnect();field.style.removeProperty('--replay-shop-height');};
 },[]);
 const editable=pub.phase==='PREP'&&!priv.ready&&!priv.personalChoice&&!offerBlocksPrep(pub.offers);
 // Editable describes the RECORDED visual state (affordability etc.), never
 // permission to act. The inert boundary and absent action callbacks keep
 // this independent of the live game's socket and detail/drag state.
 return html`<div class="replay-shop" ref=${dock} inert aria-label=${t('调度中心')}>
  <${ShopBar} priv=${priv} editable=${editable} collapsed=${false} barRef=${bar}
   reward=${pub.phase==='PREP'?priv.shop.rewardOffer:null} offBonds=${modeOffBonds(getMode(pub.modeId))} />
 </div>`;
}

const roundLabel=round=>round>0?t('第 {n} 回合',{n:round}):t('准备阶段');

/** Only recorded private snapshots can supply the lineup. A missing row is not an empty board. */
function ReplayTeam({replay,state,homeId,playerId,allowed,onPlayer}){
 const pub=state.public||{};
 const players=(pub.players||replay.players).map(p=>({...p,fieldId:`n:${p.playerId}`}));
 const items=data.get('items'),fused=useMemo(()=>fusedItemIds(items),[items]);
 const flyOps={},unavailable=new Set();
 for(const p of players){
  const id=p.playerId,priv=allowed.has(id)?state[id]:null;
  if(!priv){unavailable.add(id);continue;}
  if(Array.isArray(priv.boardOps)){flyOps[id]=priv.boardOps;continue;}
  if(!Array.isArray(priv.board)){unavailable.add(id);continue;}
  flyOps[id]=priv.board.filter(piece=>piece?.kind==='chess').map(piece=>{
   const raw=data.lookup('chess',piece.id);
   const rec=ownDiyRecord(raw,priv,{chess:data.get('chess'),backups:data.get('backups')})||raw;
   return {id:rec?.charId||piece.id,golden:!!raw?.isGolden,eq:(piece.items||[]).map(it=>fused.has(it.id)?1:0)};
  });
 }
 return html`<${TeamPanel} replay=${true} pub=${{...pub,players}} myId=${homeId} watching=${`n:${playerId}`}
  flyOps=${flyOps} unavailableOps=${unavailable} canWatchPlayer=${p=>allowed.has(p.playerId)}
  onWatch=${p=>onPlayer(p.playerId)} />`;
}

function ReplayOperations({rounds,round,actions,active,playerId,seekRevision,onSeek}){
 const list=useRef(null),manual=useRef(false);
 const roundIndex=rounds.findIndex(r=>r.round===round);
 useLayoutEffect(()=>{manual.current=false;if(list.current)list.current.scrollTop=0;},[round,playerId,seekRevision]);
 useLayoutEffect(()=>{
  const el=list.current;
  if(!el||manual.current)return;
  const item=el.querySelector('[aria-current="step"]');
  if(!item)return;
  const row=item.getBoundingClientRect(),viewport=el.getBoundingClientRect();
  if(row.top<viewport.top)el.scrollTop+=row.top-viewport.top;
  else if(row.bottom>viewport.bottom)el.scrollTop+=row.bottom-viewport.bottom;
 },[active,round,playerId,seekRevision]);
 const stopFollow=()=>{manual.current=true;};
 const rows=useMemo(()=>actions.map((a,i)=>html`<li key=${`${a.at}-${i}`}><button type="button"
  class=${i===active?'is-current':i>active?'is-future':''} aria-current=${i===active?'step':undefined}
  onClick=${()=>onSeek(a.at)}><time class="num">${stamp(a.at)}</time><span>${t(ACTIONS[a.action]||N_('调整部署'))}</span></button></li>`),[actions,active,onSeek,data.locale()]);
 return html`<section class="replay-operations">
  <div class="replay-round-nav">
   <button type="button" class="vswitch__arrow" aria-label=${t('上一回合')} disabled=${roundIndex<=0}
    onClick=${()=>onSeek(rounds[roundIndex-1]?.at??0)}><${Icon} name="chevronLeft" /></button>
   <${Select} label=${t('回合')} value=${String(round)} options=${rounds.map(r=>({value:String(r.round),label:roundLabel(r.round)}))}
    onChange=${value=>onSeek(rounds.find(r=>String(r.round)===value)?.at??0)} />
   <button type="button" class="vswitch__arrow" aria-label=${t('下一回合')} disabled=${roundIndex<0||roundIndex>=rounds.length-1}
    onClick=${()=>onSeek(rounds[roundIndex+1]?.at??0)}><${Icon} name="chevronRight" /></button>
  </div>
  <div class="replay-action-scroll" ref=${list} onWheel=${stopFollow} onTouchStart=${stopFollow}
   onPointerDown=${e=>{if(e.target===e.currentTarget)stopFollow();}} onKeyDown=${e=>{if(['PageUp','PageDown','Home','End','ArrowUp','ArrowDown'].includes(e.key))stopFollow();}} tabindex="0">
   ${rows.length?html`<ol class="replay-actions">${rows}</ol>`:html`<p class="replay-no-actions">${t('本回合暂无操作')}</p>`}
  </div>
 </section>`;
}

export function ReplayScreen({replay,selfId,onBack,visitor=false}){
 const versionState=useReplayVersion(replay);
 const ready=useData(...GAME_FILES)&&versionState.ready;
 const timeline=useMemo(()=>new ReplayTimeline(replay),[replay]);
 const [cursor,setCursor]=useState(Math.min(1,replay.duration)),[playing,setPlaying]=useState(false),[speed,setSpeed]=useState(1);
 const perspectives=replay.players.filter(p=>!replay.perspectives || replay.perspectives.includes(p.playerId));
 const homeId=perspectives.some(p=>p.playerId===selfId)?selfId:perspectives[0]?.playerId;
 const allowed=useMemo(()=>new Set(perspectives.map(p=>p.playerId)),[replay]);
 const [playerId,setPlayerId]=useState(homeId);
 const [fieldChoice,setFieldChoice]=useState(null),[buffering,setBuffering]=useState(false),[seekRevision,setSeekRevision]=useState(0);
 const live=useRef(null);live.current={playing,speed,buffering};
 const buffer=value=>{live.current.buffering=value;setBuffering(value);};
 useEffect(()=>{
  let raf=0,last=performance.now();
  const step=now=>{const d=live.current;if(d.playing&&!d.buffering&&!document.hidden)setCursor(t=>{const next=Math.min(replay.duration,t+Math.min(250,now-last)*d.speed);if(next>=replay.duration)setPlaying(false);return next;});last=now;raf=requestAnimationFrame(step);};
  raf=requestAnimationFrame(step);return()=>cancelAnimationFrame(raf);
 },[replay]);
 const state=useMemo(()=>timeline.at(cursor),[timeline,cursor]);
 const pub=state.public || {},priv=state[playerId],prep=['PREP','ROUND_START','INFO_CHECK','CUSTOM_CHECK','BAND_DRAFT','SP_DRAFT','BATTLE_CHECK','RESULT'].includes(pub.phase);
 const round=pub.round??0;
 const candidates=prep?[]:replay.fields.filter(f=>f.at<=cursor&&f.round===round);
 const fieldId=fieldChoice?.round===round?fieldChoice.id:null;
 const playerField=candidates.findLast(f=>f.spec.players.some(p=>p.playerId===playerId)) || candidates.at(-1) || null;
 const field=candidates.findLast(f=>f.fieldId===fieldId) || playerField;
 const actions=timeline.actionsFor(round,playerId);
 const active=actions.findLastIndex(a=>a.at<=cursor);
 const seek=useCallback(at=>{setPlaying(false);setCursor(at);setSeekRevision(n=>n+1);},[]);
 const relevant=useMemo(()=>timeline.actions.filter(a=>a.playerId===playerId),[timeline,playerId]);
 const previous=relevant.findLast(a=>a.at<cursor-1e-6),next=relevant.find(a=>a.at>cursor+1e-6);
 const changePlayer=id=>{if(allowed.has(id)){setPlayerId(id);setFieldChoice(null);}};
 const battleFields=candidates.map(f=>({fieldId:f.fieldId}));
 const fieldLabel=field?t(PHASES[field.kind==='unite'?'UNITE':field.kind==='boss'?'FINAL_ASSAULT':field.kind==='hidden'?'HIDDEN_CORE':'COMBAT'])+' · '+field.spec.players.map(p=>replay.players.find(x=>x.playerId===p.playerId)?.name||p.playerId).join(' / '):'';
 const showShop=!!priv?.shop&&priv.alive!==false&&['PREP','ROUND_START','SP_DRAFT'].includes(pub.phase);
 return html`<div class="st st--playback" role="dialog" aria-modal="true" aria-label=${t('对局回放')}>
  <${PageHeader} onBack=${onBack} title=${t('对局回放')} micro="MATCH REPLAY" visitor=${visitor} />
  <main class="replay-main">
   ${ready?html`<${ReplayCanvas} timeline=${timeline} state=${state} time=${cursor} playerId=${playerId} field=${field} onBuffering=${buffer} navigation=${html`<${ReplayTeam} replay=${replay} state=${state} homeId=${homeId} playerId=${playerId} allowed=${allowed} onPlayer=${changePlayer} />
   ${field?html`<div class="replay-field-nav"><${FieldSwitcher} fields=${battleFields} watching=${field.fieldId} label=${fieldLabel} onWatch=${id=>setFieldChoice(id===playerField?.fieldId?null:{round,id})} /></div>`:null}`} shop=${showShop?html`<${ReplayShop} key=${playerId} priv=${priv} pub=${pub} />`:null} />`:html`<div class="replay-field"><div class="replay-field-status">${versionState.error?html`<span role="alert">${versionState.error}</span>${versionState.retry?html`<${Button} size="sm" variant="secondary" onClick=${versionState.retry}>${t('重试')}<//>`:null}`:html`<${Spinner} />${t('正在读取…')}`}</div></div>`}
   <aside class="replay-intel">
    <header class="replay-intel-head"><div><h3>${t('操作记录')}</h3><${MicroLabel}>OPERATION RECORD<//></div>
     <p><span>${replay.players.find(p=>p.playerId===playerId)?.name}</span><span class="replay-phase">${t(PHASES[pub.phase]||N_('正在读取…'))}</span></p></header>
    ${ready?html`<div class="replay-intel-info">
    ${pub.draft?html`<div class="replay-choices">${t('策略选择')}<pre>${replay.players.map(p=>p.name+': '+(data.lookup('bands',pub.draft.picks?.[p.playerId] || pub.draft.focus?.[p.playerId])?.name || t('尚未选择'))).join('\n')}</pre></div>`:null}
    ${pub.bondChoice ? html`<div class="replay-choices"><b>${t('选择盟约组')}</b><span>${pub.bondChoice.picked==null?t('尚未选择'):t('第 {n} 组',{n:pub.bondChoice.picked+1})}</span></div>`:null}
    ${pub.diyCheck ? html`<div class="replay-choices"><b>${t('选择自编')}</b><span>${Array.isArray(pub.diyCheck.picks?.[playerId])?pub.diyCheck.picks[playerId].map(id=>data.lookup('backups', 'units')?.[priv?.diy?.[id]?.charId]?.name || priv?.diy?.[id]?.charId || id).join('、') || t('不带入自选'):t('尚未选择')}</span></div>`:null}
    ${priv?.command ? html`<div class="replay-choices"><b>${t('指令')}</b><${RichText} as="p" text=${commandText(priv.command)} /><span>${commandStatus(priv.command)}</span></div>`:null}
    ${priv?.commandDraft?.cards ? html`<div class="replay-choices"><b>${t('更换指令')}</b>${priv.commandDraft.cards.map(c=>html`<${RichText} as="p" text=${commandText(c)} />`)}</div>`:null}
    ${pub.sp?html`<div class="replay-choices">${pub.sp.name || t('选择奖励')}${pub.sp.cards.map(c=>html`<span>${c.name || c.id}${pub.sp.taken?.[c.idx]?t('（已选）'):''}</span>`)}</div>`:null}
    ${priv?.personalChoice?.cards?html`<div class="replay-choices">${t('选择奖励')}${priv.personalChoice.cards.map(c=>html`<span>${c.name || c.id}</span>`)}</div>`:null}
    </div>`:null}
    <${ReplayOperations} rounds=${timeline.rounds} round=${round} actions=${actions} active=${active} playerId=${playerId}
      seekRevision=${seekRevision} onSeek=${seek} />
   </aside>
  </main>
  <footer class="replay-controls">
   <div><${Button} size="sm" variant="secondary" icon="chevronLeft" disabled=${!previous} aria-label=${t('上一步操作')} onClick=${()=>seek(previous.at)} />
    <${Button} size="sm" variant="primary" icon=${playing?'pause':'play'} onClick=${()=>{if(cursor>=replay.duration)setCursor(Math.min(1,replay.duration));setPlaying(!playing);}}>${playing?t('暂停'):t('播放')}<//>
    <${Button} size="sm" variant="secondary" icon="chevronRight" disabled=${!next} aria-label=${t('下一步操作')} onClick=${()=>seek(next.at)} /></div>
   <label class="replay-seek"><span class="num">${stamp(cursor)} / ${stamp(replay.duration)}</span><input type="range" min="0" max=${Math.max(1,replay.duration)} step="1" value=${cursor} aria-label=${t('回放进度')} onInput=${e=>seek(Number(e.currentTarget.value))} /></label>
   <${Select} label=${t('回放倍速')} value=${String(speed)} options=${[.5,1,2,4,8].map(n=>({value:String(n),label:`${n}×`}))} onChange=${v=>setSpeed(Number(v))} />
   <span class="replay-buffer" role="status">${buffering?t('正在定位…'):t('只读回放')}</span>
  </footer>
 </div>`;
}
