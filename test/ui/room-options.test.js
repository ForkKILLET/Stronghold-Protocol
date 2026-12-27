import {test} from 'node:test';
import assert from 'node:assert/strict';
import {RoomOptionsPage,RoomPacingControls} from '../../public/js/ui/roomOptions.js';
import {PrepTimePicker} from '../../public/js/ui/prepTime.js';
import {PageHeader} from '../../public/js/ui/pageHeader.js';
import { PausedOverlay } from '../../public/js/screens/game/overlays.js';
function* walk(v){if(Array.isArray(v)){for(const x of v)yield*walk(x);return;}if(!v||typeof v!=='object')return;yield v;if(v.type===RoomPacingControls)yield*walk(RoomPacingControls(v.props));yield*walk(v.props?.children);}
test('party pause choices use veto by default; matching stays on fixed voting rules',()=>{
 let selected;
 const nodes=[...walk(RoomPacingControls({mode:'coop',onPauseModeChange:v=>selected=v}))];
 const buttons=nodes.filter(n=>n.type==='button'&&['vote','veto'].includes(n.key));
 assert.equal(buttons.length,2);assert.equal(buttons.find(n=>n.key==='veto').props['aria-pressed'],true);
 buttons.find(n=>n.key==='vote').props.onClick();assert.equal(selected,'vote');
 const matching=[...walk(RoomPacingControls({mode:'match'}))];
 assert.equal(matching.some(n=>n.type==='button'),false);
 assert.match(JSON.stringify(matching),/所有在线且未淘汰的玩家同意后暂停/);
});
test('paused abandonment uses danger styling and a non-requester can reject',()=>{
 const buttons=[...walk(PausedOverlay({canResume:true,reject:true,onExit:()=>{},onResume:()=>{}}))];
 assert.equal(buttons.find(n=>n.props?.icon==='exit').props.variant,'danger');
 assert.equal(buttons.find(n=>n.props?.icon==='play').props.children,'拒绝暂停');
});
test('the paused overlay identifies the initiator, including for read-only spectators',()=>{
 const props={canResume:false,pub:{pausedBy:'host',players:[{playerId:'guest',name:'Guest'},{playerId:'host',name:'博士甲'}]}};
 const note=nodes=>nodes.find(n=>n.props?.class?.includes('pauseov__initiator'));
 assert.equal(note([...walk(PausedOverlay(props))]).props.children,'由 博士甲 发起暂停');
 for(const pub of [{players:props.pub.players},{...props.pub,pausedBy:'unknown'}]) {
  assert.equal(note([...walk(PausedOverlay({...props,pub}))]),undefined);
 }
});
test('separate page uses the existing picker with the original draft and can return',()=>{
 let back=0;const change=()=>{};
 const nodes=[...walk(RoomOptionsPage({mode:'coop',prepChoice:'2',onPrepChange:change,onBack:()=>back++}))];
 const picker=nodes.find(n=>n.type===PrepTimePicker);assert.equal(picker.props.value,'2');assert.equal(picker.props.onChange,change);
 nodes.find(n=>n.props?.icon==='check').props.onClick();assert.equal(back,1);
 const invalid=[...walk(RoomOptionsPage({mode:'coop',prepChoice:'',onBack:()=>{}}))];assert.equal(invalid.find(n=>n.props?.icon==='check').props.disabled,true);
});

test('waiting-room save is distinct from cancellation and viewers cannot change values',()=>{
 let saved=0,back=0;
 const props={mode:'coop',difficulty:'HARD',prepChoice:'1.5',battleSpeed:3,onBack:()=>back++,onSave:()=>saved++};
 const editable=[...walk(RoomOptionsPage(props))];
 editable.find(n=>n.props?.icon==='check').props.onClick();assert.equal(saved,1);assert.equal(back,0);
 const viewer=[...walk(RoomOptionsPage({...props,readOnly:true}))];
 assert.equal(viewer.find(n=>n.type===PrepTimePicker).props.disabled,true);
 assert.ok(viewer.filter(n=>n.type==='button').every(n=>n.props.disabled));
 assert.equal(viewer.some(n=>n.props?.icon==='check'),false);
 viewer.find(n=>n.type===PageHeader).props.onBack();assert.equal(back,1);
});
