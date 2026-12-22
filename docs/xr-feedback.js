// view - cleared on failure, close of the prepare panel and the end of the session. Pure DOM, no imports.
// steps: loading (module) / prepare (data, text = the phase) / starting (session requested) / running
const fmt=(t,v)=>t.replace(/\{(\w+)\}/g,(_,k)=>v[k]??'');
const MSG={loading:'vrStepLoading',starting:'vrStepStarting',running:'vrStepRunning'},BTN={loading:'vrBtnBusy',prepare:'vrBtnBusy',starting:'vrBtnStarting',progress:'vrBtnStarting',failed:'vrBtnStarting',running:'vrBtnRunning'};
export function createXrFeedback({buttons,footer,tr,doc=globalThis.document}){
 let step='',saved=null,pressed=null,mine='',card=null,caption=null,meter=null;
 const all=buttons.filter(Boolean);
 const label=(b,key)=>{if(key){b.removeAttribute('data-i18n');b.textContent=tr(key)}else{if(b.dataset.xrI18n){b.setAttribute('data-i18n',b.dataset.xrI18n);b.textContent=tr(b.dataset.xrI18n)}}};
 const line=text=>{if(!footer)return;if(saved===null)saved=footer.textContent;footer.textContent=mine=text};
 // Do not erase another operation's footer text.
 const clearLine=()=>{if(footer&&saved!==null&&footer.textContent===mine)footer.textContent=saved;saved=null;mine=''};
 const hideCard=()=>{card?.remove();card=caption=meter=null};
 function showCard(mode,text,done,total,failed){
  if(!doc?.body){line(text);return}
  clearLine(); // Never echo this card in the footer.
  if(!card){
   card=doc.createElement('aside');caption=doc.createElement('div');meter=doc.createElement('progress');card.id='vrl-xr-startup';
   card.setAttribute('role','status');card.setAttribute('aria-live','polite');
   Object.assign(card.style,{position:'fixed',left:'50%',top:'22%',transform:'translateX(-50%)',width:'min(85vw,390px)',background:'#141c24fa',color:'#fff',border:'1px solid #425769',borderRadius:'12px',padding:'14px 18px',zIndex:'10000',font:'15px system-ui,sans-serif',pointerEvents:'none'});
   Object.assign(meter.style,{display:'block',width:'100%',height:'12px',marginTop:'8px',accentColor:'#63a4ff'});
   card.append(caption,meter);doc.body.append(card);
  }
  const next=mode+' · '+text;
  if(caption.textContent!==next){caption.textContent=next;meter.setAttribute('aria-label',next)}
  meter.style.display=failed?'none':'block';
  const known=Number.isFinite(total)&&total>0&&Number.isFinite(done);
  if(known){meter.max=total;meter.value=Math.min(total,Math.max(0,done))}
  else meter.removeAttribute('value'); // Native, unnumbered indeterminate stage.
 }
 function set(next,{button,mode='vr',text='',done=0,total=0}={}){
  const newButton=button&&button!==pressed;
  if(button)pressed=button;
  if(step!==next||newButton){
  for(const b of all){if(b.dataset.xrI18n===undefined)b.dataset.xrI18n=b.getAttribute('data-i18n')||'';b.disabled=true;b.setAttribute('aria-busy','true')}
  if(pressed)label(pressed,BTN[next]);
  }
  step=next;const m=mode==='ar'?'AR':'VR';
  if(next==='loading'||next==='starting'||next==='progress'||next==='failed')showCard(m,text||(MSG[next]?fmt(tr(MSG[next]),{m}):''),done,total,next==='failed');
  else{hideCard();line(next==='prepare'?fmt(tr('vrStepPrepare'),{m,t:text}):fmt(tr(MSG[next]),{m}))}
 }
 function clear(){
  if(!step)return;step='';hideCard();
  for(const b of all){b.disabled=false;b.removeAttribute('aria-busy');label(b,null)}
  pressed=null;clearLine();
 }
 return{set,clear,get step(){return step}};
}
