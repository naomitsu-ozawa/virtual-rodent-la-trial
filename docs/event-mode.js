// 体験会モード (hands-on event mode). Pure: no DOM, no THREE, unit-tested (tests/unit/event-mode.test.js).
// Four levels, each one of the bundled practice datasets (docs/demo/sampleN, the same set ids as the practice-data chooser);
// texts are i18n keys (i18n.js). The switch is settings.eventMode (app-settings.js, per device, default off); the chosen
// level lives only in this page (a reload starts with none chosen) and follows whichever practice dataset was opened last.
import { registry, sampleKey } from './sample-registry.js?v=20261228-build918';
export const EVENT_HINT_KEYS={section:'evHintSection',move:'evHintMove',toggle:'evHintToggle',mark:'evHintMark',distance:'evHintDistance'};
// the levels, the other datasets and each dataset's starting segments are no longer tables here: they come from the registry (sample-registry.js), built from the sample.json
// of every docs/demo/sampleN folder. Order: Lv0..Lv3 by the level field, then the datasets without a level by folder number. Names / missions are i18n keys the registry adds (sampleKey).
export const EVENT_LEVELS=Object.freeze(registry.levels.map(s=>Object.freeze({id:'lv'+s.level,lv:s.level,sample:s.id,nameKey:sampleKey(s.id,'name'),missionKey:sampleKey(s.id,'mission'),hints:s.hints})));
// practice datasets that are NOT one of the levels (group 「その他」 in the chooser and under the level cards): no Lv number, no mission, not in the VR data-switch buttons, not prepared by 体験会用データを準備.
export const EVENT_OTHER_SAMPLES=Object.freeze(registry.others.map(s=>Object.freeze({sample:s.id,nameKey:sampleKey(s.id,'name')})));
// The segments each practice dataset STARTS with shown (sample.json initialSegments; 体験会: 骨梁 = 骨 / マウス頭部 = 骨 / マウス腹部 = 骨 + 軟部組織 / ラット腹部 = 骨 + 軟部組織). The state itself lives in the datasets' own
// project files (docs/demo/sampleN/project.vrlab: a shown segment is active + enabled; the others stay in the list as active + not enabled, so they are loaded and prepared like the
// rest and can be shown at any time, on the page and in VR), so a first load, every switch and the VR reset all start from it. tests/unit/event-mode.test.js checks the files against this table.
export const EVENT_INITIAL_SEGMENTS=Object.freeze(Object.fromEntries(registry.levels.map(s=>[s.id,s.initialSegments])));
// The visibility a project file starts its segments with, against the page's current flags: which segments have to be switched off / on to get back to it (only segments active in BOTH:
// adding / removing a segment is not a visitor's doing in event mode). Off first, on second: the page allows at most 4 shown segments at once. Pure (data-load.js restoreProjectAnnotations
// applies it, vr-view.js 最初の状態に戻す then derives the VR-side modes from the page flags: initialVrModes).
export function segmentVisibilityPlan(projectSegments,state,order=Object.keys(state||{})){
 const off=[],on=[];
 for(const k of order){const p=projectSegments?.[k],s=state?.[k];if(!p?.active||!s?.active)continue;
  const want=!!p.enabled,have=!!s.enabled;if(want&&!have)on.push(k);else if(!want&&have)off.push(k)}
 return{off,on};
}
// the datasets of the 体験会 page's cards, of the in-VR data switch (the full menu's データ tab) and of 体験会用データを準備: ONE list, built here from the two registers above
// (the levels first, then the practice datasets that are not levels), so a dataset registered in EVENT_OTHER_SAMPLES later appears in all three by itself.
// {kind:'level'|'other', id (a level's id; an 'other' one's sample id), sample, lv (null for an 'other' one), nameKey, missionKey (null for an 'other' one), hints}
export function buildEventDatasets(levels=EVENT_LEVELS,others=EVENT_OTHER_SAMPLES){
 return[
  ...levels.map(l=>({kind:'level',id:l.id,sample:l.sample,lv:l.lv,nameKey:l.nameKey,missionKey:l.missionKey,hints:l.hints})),
  ...others.map(o=>({kind:'other',id:o.sample,sample:o.sample,lv:null,nameKey:o.nameKey,missionKey:null,hints:[]})),
 ].map(d=>Object.freeze(d));
}
export const EVENT_DATASETS=Object.freeze(buildEventDatasets());
export const datasetForSample=(sample,list=EVENT_DATASETS)=>list.find(d=>d.sample===sample)||null;
// 'Lv0 骨梁' for a level, the plain name for a dataset that is not a level; nameOf(key) is the i18n lookup
export const datasetLabel=(d,nameOf)=>d.lv!=null?'Lv'+d.lv+' '+nameOf(d.nameKey):nameOf(d.nameKey);
export const levelById=id=>EVENT_LEVELS.find(l=>l.id===id)||null;
export const levelForSample=sample=>EVENT_LEVELS.find(l=>l.sample===sample)||null;
// the buttons that switch the data INSIDE the VR session (the かんたん menu's row, the full menu's データ tab): one per level, 'Lv0 骨梁'; on = its data is open now,
// armed = it was pressed once (the second press switches). nameOf(key) is the i18n lookup. Pure.
// the default list is every dataset of the cards (EVENT_DATASETS: the marmoset too; its label is its plain name); the かんたん menu's row passes EVENT_LEVELS (see vr-view.js)
export function levelSwitchItems(nameOf,openSample,armedId=null,levels=EVENT_DATASETS){
 return levels.map(l=>({id:l.id,sample:l.sample,label:datasetLabel(l,nameOf),on:l.sample===openSample,armed:armedId===l.id}));
}
// The data switch INSIDE a VR / AR session (the かんたん menu's row, the full menu's データ tab, the press itself) exists only while the data in view is a practice dataset that HAS a level
// (sample.json level 0-3: EVENT_LEVELS), and it switches only to datasets that have a level. A dataset without a level, or the visitor's own data (openSample null), is shown alone: no row, no tab, no switch.
// Decided from what the visitor has open (the sample's level), never from a count or from whether something is loaded. Pure.
export const sampleHasLevel=(sample,levels=EVENT_LEVELS)=>sample!=null&&levels.some(l=>l.sample===sample);
export const levelSwitchTargets=(openSample,levels=EVENT_LEVELS)=>sampleHasLevel(openSample,levels)?levels:[];
export const canSwitchData=(openSample,targetSample,levels=EVENT_LEVELS)=>sampleHasLevel(openSample,levels)&&sampleHasLevel(targetSample,levels);
let chosen=null;
// id of a level, or null / unknown = none chosen
export function chooseEventLevel(id){chosen=levelById(id)?.id??null;return chosen}
export const chosenEventLevel=()=>levelById(chosen);
// the switch, read through the settings api (globalThis.__vrlSettings by default); any failure reads as off
export function eventModeOn(api=globalThis.__vrlSettings){try{return api?.get?.('eventMode')===true}catch{return false}}
// the level whose mission is shown (on its own VR mission panel, separate from the help board): null when the mode is off or no level was chosen
export const activeEventLevel=api=>eventModeOn(api)?chosenEventLevel():null;
// The VR かんたん menu is GENERIC: the same for every level, for every dataset and with no level chosen (the level only picks the mission shown on
// the help board). Its contents come from the loaded dataset: one 表示 / 非表示 row per shown segment (active and enabled; at most MAX_SEG_ROWS, the
// rest is counted), 断面, the trigger switch (only when the dataset has analysis results), the analysis results as a read-only list, and the bottom row.
export const MAX_SEG_ROWS=6;
export const KID_MIN_ROWS=4; // the かんたん menu: the least rows the child segments' list gets when the results are listed too
// the segment rows: the shown segments (active and enabled, in the order given), capped
export const simpleMenuSegments=shownKeys=>[...(shownKeys||[])].slice(0,MAX_SEG_ROWS);
// What the trigger does is ONE of two exclusive modes, switched on the board (never both):
//  'point' = a short press records a point (印) where the laser meets the surface / the section (vr-view.js, vrPointMode decides where);
//  'label' = the laser on an analysed region shows its label and the trigger pins / unpins it (as in the 解析 tab).
// The switch exists only when the dataset has something to label: analysis results OR child segments (a child segment has its own name label); without them the trigger is always 'point'.
// The start is always 'point', for every dataset: it is the one every mission can use (Lv3 marks and measures) and it never swallows a press;
// a visitor who wants the labels presses 解析モード once, and the board says what the trigger does now.
// how many things a label can be pinned on: the analysis results + the child segments; the switch (triggerModeRow / triggerMode) exists when this is not 0
export const labelTargets=(results,children)=>(results|0)+(children|0);
export const triggerModeRow=hasResults=>!!hasResults;
export const TRIGGER_AT_START='point';
export const triggerMode=(labelsOn,hasResults)=>hasResults&&labelsOn?'label':'point';
// the かんたん menu's board layout (1024 x 1400 px canvas,: was 1180; the bottom edge keeps its place, the board grows upward, vr-layout.js MENU_CANVAS), pure so that it can be tested and drawn without a headset. Widgets only carry an id;
// vr-view.js maps the id to its action: 'seg:<key>:show|hide', 'result:<i>:color|shape', 'kid:<i>:color|shape', 'showAll' (stage 3), 'section:show|hide', 'sliceOpacity' (the one slider: the same widget and setting as the full menu's スライス tab), 'trigger:point|label', 'undo', 'home', 'reset', 'all', 'exit'.
// Advanced settings (quality, foveation, HU window, ...) are not here: すべての設定 opens the full menu.
export const SIMPLE_MENU=Object.freeze({W:1024,H:1400,X:40,STATUS:140,TOP:180,ROW:82,TRIG_ROW:104,BTN_H:72,LIST_ROW:46,BOTTOM:1306,LEVEL_Y:1224}); // BOTTOM / LEVEL_Y moved down by the 220 px the board grew (the rows above start at the top as before; the results list gets 4 more rows)
// There is no title line and no level text; the board's status line sits at STATUS and the rows start at TOP.
// o: {segments:[{key,name,color,on}], sectionOn, sliceOpacity (0..1, the slider's value; default SLICE_OPACITY_DEFAULT), trigger:{show,label}, results:[{hex,name,text}], total, resetArmed, text:{...},
//     page (0-based, the results list's page: rounded into range), text.page ('ページ' / 'Page'),
//     stage 3: results / kids rows = {hex, name, text?, colorOn (default true), shapeOn (default true), disabled (the parent tissue is off)}; text.color / text.shape ('色' / '表示': fixed wording);
//     showAll?: {n, label} = the heading's 「すべて表示（隠 N）」 button (id 'showAll', disabled while n is 0),
//     pair?: {label, on, busy}
//     levels?: {items:[{id,label,on,armed}], busy, hint, text:{title,again}}}
// The slice-opacity slider row (always there, for every dataset: it only shows once a section is) sits under the 断面 row; its steps are 5 % (sliceOpacityValue).
export const SLICE_OPACITY_DEFAULT=0.6;
export const sliceOpacityValue=v=>Math.round(Math.min(1,Math.max(0,+v||0))*20)/20;
// What the slice draws this frame (pure, the one place that decides it). The slice is "at 0 %" when the slider is 0 OR the slice is cleared (thumbstick click / double pinch: ui.sliceClear), and both draw the same thing:
// the segments' own region only (segOnly 1, sent to the shader with opacity 1), never the grey CT image. Solid (ctShade 0) needs a tint above 0 (the fill's opacity IS the tint); CT shading draws at SLICE_SEG_ALPHA whatever the tint is.
// Above 0 % the slice is the CT image as before (segOnly 0, opacity = the slider).
export const SLICE_SEG_ALPHA=0.95;
export function sliceDrawState({on,clear,opacity,tint,ctShade}){
 if(!on)return{opacity:0,segOnly:0};
 if(!clear&&opacity>0)return{opacity,segOnly:0};
 return ctShade||(+tint||0)>0?{opacity:1,segOnly:1}:{opacity:0,segOnly:0};
}
// the 拡大率 slider is only grabbed at its knob: a press within KNOB_GRAB_PX (canvas px, either side of the knob's centre) starts a drag, a press anywhere else on the track does NOT move the value
// (the other sliders still jump to the pressed place). A slider widget opts in with knob: KNOB_GRAB_PX. The drag keeps the offset between the press and the knob's centre, so it never jumps at the press either.
// Pure (vr-view.js makeMenu: hit / beginDrag / drag): w = {x, y, w, h, value 0..1, knob?}; p = {x, y} in canvas px.
export const KNOB_GRAB_PX = 40;
const clamp01 = v => Math.min(1, Math.max(0, +v || 0));
export const sliderKnobX = w => w.x + w.w * clamp01(w.value);
export function sliderHitTest(p, w) {
 if (p.y < w.y || p.y > w.y + w.h) return false;
 if (w.knob > 0) return Math.abs(p.x - sliderKnobX(w)) <= w.knob;
 return p.x >= w.x - 26 && p.x <= w.x + w.w + 26; // the other sliders: the track and a knob's radius beyond it, as before
}
export const sliderGrabOffset = (px, w) => (w.knob > 0 ? px - sliderKnobX(w) : 0);
export const sliderValueAt = (px, w, off = 0) => clamp01((px - off - w.x) / w.w);
// the results list's paging: cap = the rows that fit between the 拡大率 / trigger rows and the bottom row; with more results than that, ◀ ▶ page through them (page is rounded into range)
export function resultPaging(n, page, cap) {
 const pages = cap > 0 && n > cap ? Math.ceil(n / cap) : 1, pg = Math.min(Math.max(0, Math.floor(+page) || 0), pages - 1);
 return { pages, page: pg, start: pg * (cap > 0 ? cap : 0), count: pages > 1 ? Math.min(cap, n - pg * cap) : Math.min(Math.max(cap, 0), n) };
}
// stage 3: where a list row's parts sit (canvas px): the colour sample at X, the name, the volume (results only), the 色 and 表示 toggles at the right end (the board's inner edge is W - X)
export const ROW_NAME_X = SIMPLE_MENU.X + 76, ROW_VOL_X = 556, TOGGLE_X = 754, TOGGLE_W = 110, TOGGLE_GAP = 10, ROW_BTN_H = 40, SHOW_ALL_W = 300;
export function simpleMenuLayout(o){
 const M=SIMPLE_MENU,t=o.text,w=[],X=M.X,label=(id,x,y,text,extra={})=>w.push({type:'label',id,x,y,text,...extra});
 const btn=(id,x,y,wd,text,on,extra={})=>w.push({type:'button',id,x,y,w:wd,h:M.BTN_H,label:text,on,...extra});
 const row=(id,y,name,color,on,off)=>{label(id+':name',X,y+40,name,{color,bold:true,size:34});btn(id+':show',440,y,250,t.show,on,{size:32,color:on?color:undefined,...(off?{disabled:true}:{})});btn(id+':hide',710,y,250,t.hide,!on,{size:32,...(off?{disabled:true}:{})})};
 // selective section: o.sectionAdd = {label, disabled} gives every segment row a third button 「断面を追加」 (id 'seg:<key>:section': a section of that segment); 表示 / 非表示 narrow to make room. Without it the rows are as before
 const segRowSec=(id,y,name,color,on,sa,off)=>{label(id+':name',X,y+40,name,{color,bold:true,size:34});btn(id+':show',440,y,170,t.show,on,{size:32,color:on?color:undefined,...(off?{disabled:true}:{})});btn(id+':hide',620,y,170,t.hide,!on,{size:32,...(off?{disabled:true}:{})});btn(id+':section',800,y,M.W-X-800,sa.label,false,{size:26,disabled:!!sa.disabled||!!off})}; // off = the segment has no GPU slot in this session (segment-slots.js): it cannot be shown
 // one list row's non-text widgets: the colour sample (a button with no action: swatch) and the 色 / 表示 toggles (ids '<id>:color' / '<id>:shape')
 const rowToggles=(id,ry,r)=>{
  const dis=!!r.disabled,colorOn=r.colorOn!==false,shapeOn=r.shapeOn!==false;
  w.push({type:'button',id,x:X,y:ry,w:56,h:ROW_BTN_H,label:'',on:true,color:r.hex,swatch:true});
  btn(id+':color',TOGGLE_X,ry,TOGGLE_W,t.color,colorOn,{size:26,h:ROW_BTN_H,disabled:dis});
  btn(id+':shape',TOGGLE_X+TOGGLE_W+TOGGLE_GAP,ry,TOGGLE_W,t.shape,shapeOn,{size:26,h:ROW_BTN_H,disabled:dis});
 };
 // the heading's 「すべて表示（隠 N）」 (once, on the first list's heading; id 'showAll'): puts back every region / child whose SHAPE is hidden (colour-off ones are not counted); disabled while none is hidden
 const showAll=ky=>{if(o.showAll)btn('showAll',M.W-X-SHOW_ALL_W,ky+6,SHOW_ALL_W,o.showAll.label,false,{size:24,h:44,disabled:!(o.showAll.n>0)})};
 let y=M.TOP;
 const segs=o.segments||[];
 if(!segs.length){label('noseg',X,y+40,t.noSeg);y+=M.ROW}
 for(const s of segs.slice(0,MAX_SEG_ROWS)){if(o.sectionAdd)segRowSec('seg:'+s.key,y,s.name,s.color||'#fff',s.on,o.sectionAdd,s.disabled);else row('seg:'+s.key,y,s.name,s.color||'#fff',s.on,s.disabled);y+=M.ROW}
 if(segs.length>MAX_SEG_ROWS){label('seg:more',X,y+8,'… +'+(segs.length-MAX_SEG_ROWS),{size:24,color:'#9fb3c3'});y+=40}
 row('section',y,t.section,'#cfe3f0',!!o.sectionOn);y+=M.ROW;
 const so=sliceOpacityValue(o.sliceOpacity??SLICE_OPACITY_DEFAULT);
 label('sliceOpacity:name',X,y+40,t.sliceOpacity,{color:'#cfe3f0',bold:true,size:34});
 w.push({type:'slider',id:'sliceOpacity',x:440,y,w:330,h:M.BTN_H,value:so,text:Math.round(so*100)+'%'});y+=M.ROW;
 // 拡大率 (o.scale = {pos 0..1 (log, vr-real-scale.js scalePosOf), text (「×N（実寸比）」, '' when the size is unknown; the locked note when locked), locked}): the volume's scale, under the slice-opacity row.
 // Left end = real size, right end = the upper limit. Locked data (longest side over 30 cm): the slider is disabled. Without o.scale the row is not drawn.
 // − / ＋ at both ends of the slider (×1 / 1.1 and ×1.1 per press, hold repeats; disabled when locked), the slider grabbed only at its knob (knob), the value text under the row's name (not at the slider's right any more: the ＋ is there)
 if(o.scale){const lk=!!o.scale.locked;label('scale:name',X,y+26,t.scale,{color:'#cfe3f0',bold:true,size:34});label('scale:text',X,y+62,o.scale.text||'',{size:24,color:lk?'#6b7885':'#cfe3f0'});
  btn('scale:minus',440,y,72,'−',false,{size:44,hold:true,...(lk?{disabled:true}:{})});
  w.push({type:'slider',id:'scale',x:552,y,w:320,h:M.BTN_H,value:Math.min(1,Math.max(0,+o.scale.pos||0)),text:'',knob:KNOB_GRAB_PX,...(lk?{disabled:true}:{})});
  btn('scale:plus',912,y,72,'＋',false,{size:44,hold:true,...(lk?{disabled:true}:{})});y+=M.ROW}
 if(o.trigger?.show){
  // the trigger switch: the lit button is what the trigger does now, the line below says it in words
  const lab=!!o.trigger.label;
  label('trigger:name',X,y+40,t.trigger,{color:'#cfe3f0',bold:true,size:34});
  btn('trigger:point',440,y,250,t.trigPoint,!lab,{size:32,color:!lab?'#cfe3f0':undefined});btn('trigger:label',710,y,250,t.trigLabel,lab,{size:32,color:lab?'#cfe3f0':undefined});
  label('trigger:hint',X,y+M.BTN_H+22,lab?t.trigHintLabel:t.trigHintPoint,{size:24,color:'#ffd27a'});y+=M.TRIG_ROW;
 }
 // o.pair = {label, on, busy}: ONE wide button (id 'pair:toggle') that places the partner of the open dataset beside it / takes it away ('<partner name>と並べる' / '並べるのをやめる'; the texts come from the caller). It sits where the
 // level row sits (above the bottom row); with the level row too it sits just above that one. Without o.pair the board is exactly the one of before.
 const pairY=o.pair?(o.levels?M.LEVEL_Y-M.ROW-30:M.LEVEL_Y):0,listEnd=o.pair?pairY-M.ROW/2:o.levels?M.LEVEL_Y-M.ROW/2:M.BOTTOM;
 const res=o.results||[],kids=o.kids||[];
 // the child segments are segments, not analysis results: their rows are their own list (o.kids = [{hex, name, colorOn, shapeOn, disabled}], paged by o.kidPage, ids 'kid:<i>' (the colour sample) / 'kid:<i>:color' / 'kid:<i>:shape' / 'kid:<i>:name', 'kids' heading, 'kids:count', 'kids:prev|next|page') below the results.
 // They never enter the results' rows, count or volume total. With both lists the results keep the space above and the children get at least KID_MIN_ROWS rows (the results' paging absorbs the rest); with no results the children take it all.
 const kidReserve=kids.length&&res.length?56+54+M.LIST_ROW*Math.min(kids.length,KID_MIN_ROWS):0,resEnd=listEnd-kidReserve;let resBottom=y; // resBottom: where the results block ends (the children's list starts there)
 if(res.length){
  label('results',X,y+30,t.results,{bold:true,size:28});
  showAll(y);
  // stage 3: a row = a colour SAMPLE (not pressable), the name, the volume and the two toggles at the right end: 色 ('result:<i>:color') and 表示 ('result:<i>:shape').
  // They are the only things a row presses (the whole-row hit area of is gone). Lit = on (colour on / shape shown); wording fixed. A row whose shape is hidden has a grey name; disabled = the parent tissue is off.
  const top=y+56,cap=Math.max(0,Math.floor((resEnd-24-30-top)/M.LIST_ROW)),pg=resultPaging(res.length,o.page,cap),shown=res.slice(pg.start,pg.start+pg.count);
  shown.forEach((r,k)=>{const i=pg.start+k,ry=top+k*M.LIST_ROW,shapeOn=r.shapeOn!==false,dis=!!r.disabled;
   rowToggles('result:'+i,ry,r);
   label('result:'+i+':name',ROW_NAME_X,ry+30,r.name,{size:28,bold:true,color:shapeOn&&!dis?r.hex:'#6b7885',maxW:ROW_VOL_X-ROW_NAME_X-10});label('result:'+i+':vol',ROW_VOL_X,ry+30,r.text,{size:28,maxW:TOGGLE_X-ROW_VOL_X-10})});
  const more=res.length-shown.length,py=top+shown.length*M.LIST_ROW;
  label('total',X,py+26,t.total+' '+o.total+' · '+res.filter(r=>r.shapeOn!==false).length+(more>0&&pg.pages<2?'  (… +'+more+')':''),{size:24,color:'#9fb3c3'});
  resBottom=py+54;
  if(pg.pages>1){
   w.push({type:'button',id:'results:prev',page:pg.page-1,x:560,y:py+2,w:96,h:50,label:'◀',on:false,size:28,disabled:pg.page<=0});
   w.push({type:'button',id:'results:next',page:pg.page+1,x:666,y:py+2,w:96,h:50,label:'▶',on:false,size:28,disabled:pg.page>=pg.pages-1});
   label('results:page',778,py+28,(t.page||'')+' '+(pg.page+1)+'/'+pg.pages,{size:26,color:'#9fb3c3'});
  }
 }
 if(kids.length){
  const ky=res.length?resBottom:y,top=ky+56,cap=Math.max(0,Math.floor((listEnd-24-30-top)/M.LIST_ROW)),pg=resultPaging(kids.length,o.kidPage,cap),shown=kids.slice(pg.start,pg.start+pg.count);
  label('kids',X,ky+30,t.kids||'',{bold:true,size:28});
  if(!res.length)showAll(ky);
  shown.forEach((k,j)=>{const i=pg.start+j,ry=top+j*M.LIST_ROW,shapeOn=k.shapeOn!==false,dis=!!k.disabled;
   rowToggles('kid:'+i,ry,k);
   label('kid:'+i+':name',ROW_NAME_X,ry+30,k.name,{size:28,bold:true,color:shapeOn&&!dis?k.hex:'#6b7885',maxW:TOGGLE_X-ROW_NAME_X-10})});
  const py=top+shown.length*M.LIST_ROW;
  label('kids:count',X,py+26,String(kids.length),{size:24,color:'#9fb3c3'});
  if(pg.pages>1){
   w.push({type:'button',id:'kids:prev',page:pg.page-1,x:560,y:py+2,w:96,h:50,label:'◀',on:false,size:28,disabled:pg.page<=0});
   w.push({type:'button',id:'kids:next',page:pg.page+1,x:666,y:py+2,w:96,h:50,label:'▶',on:false,size:28,disabled:pg.page>=pg.pages-1});
   label('kids:page',778,py+28,(t.page||'')+' '+(pg.page+1)+'/'+pg.pages,{size:26,color:'#9fb3c3'});
  }
 }
 if(o.pair)btn('pair:toggle',X,pairY,M.W-2*X,o.pair.label,!!o.pair.on,{size:28,disabled:!!o.pair.busy,...(o.pair.on?{color:'#2d6cdf'}:{})});
 if(o.levels){
  const lv=o.levels,n=lv.items.length,gap=10,x0=270,bw=Math.floor((M.W-X-x0-(n-1)*gap)/Math.max(1,n));
  label('levels:name',X,M.LEVEL_Y+40,lv.text.title,{color:'#cfe3f0',bold:true,size:34});
  if(lv.hint)label('levels:hint',X,M.LEVEL_Y-12,lv.hint,{size:22,color:'#ffd27a'});
  lv.items.forEach((it,i)=>btn('level:'+it.id,x0+i*(bw+gap),M.LEVEL_Y,bw,it.armed?lv.text.again:it.label,!!it.on||!!it.armed,{size:24,disabled:!!lv.busy,color:it.armed?'#c77a00':it.on?'#2d6cdf':undefined}));
 }
 // bottom row: 正面に戻す / 元に戻す / 最初の状態に戻す / すべての設定 / 終了 (the exit one red). The widths follow the texts (BOTTOM_WEIGHTS; a label wider than its
 // button shrinks horizontally, vr-view.js); 最初の状態に戻す is the widest one: while armed it says 「もう一度押すとリセット」 (resetPress below).
 const items=[['home',t.home],['undo',t.undo],['reset',o.resetArmed?t.resetAgain:t.reset],['all',t.all],['exit',t.exit]],gap=12,inner=M.W-2*X-(items.length-1)*gap,sum=items.reduce((a,[id])=>a+BOTTOM_WEIGHTS[id],0);
 let bx=X;
 items.forEach(([id,text],i)=>{
  const bw=i===items.length-1?M.W-X-bx:Math.floor(inner*BOTTOM_WEIGHTS[id]/sum);
  btn(id,bx,M.BOTTOM,bw,text,id==='exit'||(id==='reset'&&!!o.resetArmed),{size:id==='reset'?26:28,...(id==='exit'?{color:'#b33'}:id==='reset'&&o.resetArmed?{color:'#c77a00'}:{}),...(id==='reset'&&o.levels?.busy?{disabled:true}:{})});
  bx+=bw+gap;
 });
 return w;
}
export const BOTTOM_WEIGHTS=Object.freeze({home:205,undo:105,reset:270,all:180,exit:136}); // px of the 896 px row (the widest label of each, ja and en, needs at most 25 % shrink)
// 最初の状態に戻す: a two-press confirm so that a visitor does not lose the data's state by accident. The first press arms the button for RESET_ARM_MS (its text changes);
// a second press inside that window fires, a press after it only arms again. Pure: resetPress(armedUntil, now) -> {fire, armedUntil}; armedUntil 0 = not armed.
export const RESET_ARM_MS=3000;
export function resetPress(armedUntil,now){
 if(armedUntil&&now<armedUntil)return{fire:true,armedUntil:0};
 return{fire:false,armedUntil:now+RESET_ARM_MS};
}
export const resetArmed=(armedUntil,now)=>!!armedUntil&&now<armedUntil;
// greedy wrap that keeps Latin words whole (CJK text breaks between any two characters); measure(text) = width
export function wrapWords(text,maxW,measure){
 const tokens=String(text).match(/[\x21-\x7e]+|\s+|[^\s\x21-\x7e]/g)||[],lines=[];let cur='';
 for(const t of tokens){
  if(!cur&&/^\s+$/.test(t))continue;
  const cand=cur+t;if(!cur||measure(cand.trimEnd())<=maxW){cur=cand;continue}
  lines.push(cur.trimEnd());cur=/^\s+$/.test(t)?'':t;
 }
 if(cur.trim())lines.push(cur.trimEnd());
 return lines;
}
// the mission's steps (separated by ' → ') each start a line; later steps keep their arrow
export function missionLines(mission,maxW,measure){
 return String(mission).split(' → ').flatMap((s,i)=>wrapWords((i?'→ ':'')+s.trim(),maxW,measure));
}
