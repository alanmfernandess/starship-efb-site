import { messageFor } from './alerts.js';

// Use the existing alert texts. Acknowledging them does not change the plan.
export function bindCruiseReview(get) {
  const dialog=get('f2-dialog'), alerts=get('f2-alerts'), messages=get('f2-messages');
  const levels=get('f2-levels'), reference=get('f2-reference'), notices=get('f2-notices');
  const current=()=>get('rcp-selected').textContent==='RCP' ? get('rcp-detail') : get('cruise-detail');
  const buttonText=n=>'ALERTS ['+String(n).padStart(2,'0')+']';
  function entries(){
    const active=messages.querySelector('.column:not([hidden])');
    const items=[];
    for(const node of active.querySelectorAll('output')){
      const message=node.textContent.trim();
      if(!message||message==='ON PLAN'||message==='RCP ESTIMATE AVAILABLE')continue;
      const entry=messageFor(node);
      items.push([message,entry?.reason,entry?.action??'CHECK OFP / REGIME / FUEL LIMITS.']);
    }
    const refusal=get('rcp-selection-note').textContent;
    if(refusal)items.push(['F6 · REGIME LOCK',refusal]);
    if(get('rcp-recommendation').textContent==='NO RECOMMENDATION')
      items.push(['NO RECOMMENDATION',get('rcp-comparison-reason').textContent,'COMPARE THE TWO PROJECTIONS AND CHECK LIMITS.']);
    return items;
  }
  function update(){
    const items=entries();
    alerts.textContent=buttonText(items.length);
    alerts.toggleAttribute('data-active',!!items.length);
    for(const cell of document.querySelectorAll('.rcp-comparison [data-regime-label]'))
      cell.toggleAttribute('data-selected',cell.dataset.regimeLabel===get('rcp-selected').textContent);
    levels.disabled=current().hidden;
    levels.setAttribute('aria-expanded',String(!current().hidden && current().open));
    const assumptions=messages.querySelectorAll('.column:not([hidden]) p:not([hidden])');
    get('f2-assumptions').replaceChildren(...Array.from(assumptions,node=>{
      const p=document.createElement('p');p.textContent=node.textContent;return p;
    }));
    if(dialog.open&&!reference.hidden)return;
    notices.replaceChildren();
    for(const lines of items.length?items:[['NO ACTIVE CRUISE ALERTS']]){
      for(const [i,line] of lines.filter(Boolean).entries()){
        const el=document.createElement(i===0?'h3':'p');
        el.textContent=line;
        notices.append(el);
      }
    }
  }
  function open(basis){
    reference.hidden=!basis;
    notices.hidden=basis;
    get('f2-title').textContent=basis?'CRUISE BASIS':'F2 · '+alerts.textContent;
    update();
    dialog.showModal();
    dialog.scrollTop=0;
  }
  alerts.onclick=()=>open(false);
  get('f2-basis').onclick=()=>open(true);
  get('f2-close').onclick=()=>dialog.close();
  levels.onclick=()=>{
    const panel=current();
    if(panel.hidden)return;
    panel.open=!panel.open;
    if(panel.open){panel.querySelector('summary').focus();panel.scrollIntoView({block:'nearest'});}
  };
  const observer=new MutationObserver(update);
  for(const id of ['f2-messages','rcp-recommendation','rcp-detail','cruise-detail','rcp-selected'])
    observer.observe(get(id),{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:['hidden','open']});
  new MutationObserver(()=>{
    if(get('rcp-selection-note').textContent&&!dialog.open&&!get('cruise-view').hidden)open(false);
  }).observe(get('rcp-selection-note'),{childList:true});
  update();
}
