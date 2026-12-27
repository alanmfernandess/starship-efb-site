// F2 terminal, transient inputs only. All authoritative reads go through SCA.
import {SCA_PROFILE} from './sca.js';
import {readDecimal} from './units.js';

function element(tag,text='',style=''){
  const node=document.createElement(tag);
  node.className=style;
  node.textContent=text;
  return node;
}
function button(text,run){
  const b=element('button',text);
  b.type='button';
  b.onclick=run;
  return b;
}
function row(parent,title,value){
  const line=element('div','','sca-line');
  line.append(element('span',title),element('strong',value));
  parent.append(line);
}
const fl=ft=>'FL'+String(ft/100).padStart(3,'0');
const reason=e=>String(e||'CHECK INPUT').replaceAll('_',' ');
const fixed=n=>n.toFixed(1);

// One schematic at a time, in route order. Only the fix position is distance-based;
// the evaluator exposes no top-of-step / descent coordinates in its report.
function stepProfile(report,legs){
  const panel=element('section','','sca-profile');
  const title=element('h3','STEP PROFILE · SCHEMATIC · ADVICE INHIBITED');
  const legend=element('div','','sca-key');
  const plot=element('div','','sca-plot');
  plot.setAttribute('role','img');
  const readout=element('div','','sca-summary');
  const nav=element('div','','sca-picker');
  const list=report.candidates;
  let index=0;
  function draw(){
    const x=list[index],pos=legs.findIndex(p=>p.sequence===x.sequence);
    const distances=legs.slice(1).map(p=>p.distanceNm);
    const total=distances.reduce((a,d)=>a+d,0);
    if(pos<0||pos>=legs.length-1||!distances.every(d=>Number.isFinite(d)&&d>=0)||!Number.isFinite(total)||total<=0){
      plot.replaceChildren();
      plot.removeAttribute('aria-label');
      legend.replaceChildren();
      readout.replaceChildren();
      plot.hidden=true;
    }else{
      plot.hidden=false;
      drawProfile(x,pos,distances,total);
    }
    counter.textContent='STEP '+(index+1)+' / '+list.length;
    prev.disabled=index===0;next.disabled=index===list.length-1;
  }
  function drawProfile(x,pos,distances,total){
    const fix=100*distances.slice(0,pos).reduce((a,d)=>a+d,0)/total;
    const base=fl(report.base),upper=fl(x.altitudeFt);
    const label='FIX '+x.sequence+' '+x.ident;
    legend.replaceChildren(element('span',upper+' CANDIDATE'),element('span',base+' BASELINE'));
    plot.setAttribute('aria-label',base+' hold to TOD; '+label+' step to '+upper+' and back to '+base+'. Schematic only.');
    const svg=document.createElementNS('http://www.w3.org/2000/svg','svg');
    svg.setAttribute('viewBox','0 0 100 100');
    svg.setAttribute('preserveAspectRatio','none');
    svg.setAttribute('aria-hidden','true');
    function line(points,cls){
      const path=document.createElementNS(svg.namespaceURI,'polyline');
      path.setAttribute('points',points);
      path.setAttribute('class',cls);
      path.setAttribute('vector-effect','non-scaling-stroke');
      svg.append(path);
    }
    line('0,90 100,90','sca-baseline');
    const ramp=(100-fix)*.21;
    line(fix+',90 '+(fix+ramp)+',10 '+(100-ramp)+',10 100,90','sca-candidate');
    plot.replaceChildren(svg);
    const summary=element('div','','sca-profile-data');
    for(const [k,v] of [['BASE LEVEL',base],['UPPER LEVEL',upper],['LEVEL CHANGE','+'+(x.altitudeFt-report.base)+' FT']])
      row(summary,k,v);
    readout.replaceChildren(summary);
    row(readout,'STEP FIX',x.sequence+' '+x.ident);
  }
  const prev=button('PREV',()=>{index--;draw();});
  const next=button('NEXT',()=>{index++;draw();});
  const counter=element('span');
  counter.setAttribute('aria-live','polite');
  nav.append(prev,counter,next);
  const axis=element('div','','sca-axis');
  axis.append(element('span','ANCHOR'),element('span','TOD'));
  panel.append(title);
  if(list.length>1)panel.append(nav);
  panel.append(legend,plot,axis,readout);
  draw();
  return panel;
}


export function bindScaView(root,api,units,context){
  const body=root.querySelector('#sca-body'),status=root.querySelector('#sca-status'),actions=root.querySelector('#sca-actions');
  const nav=[...root.querySelectorAll('[data-section]')];
  let key,plan,anchor,section='main',values={},reviews=[],proposal,page,intervals,selected,regime;
  let epoch=0,expiry,busy=false;
  const say=s=>{status.textContent=s;};
  const mass=n=>Math.round(units.display(n,'weight'))+' '+units.label('weight').toUpperCase();
  const difference=n=>fixed(units.display(n,'weight'))+' '+units.label('weight').toUpperCase();
  const action=(text,fn)=>actions.append(button(text,fn));
  const number=name=>readDecimal(values[name]??'');
  function field(parent,title,name,mode='decimal',limit=7){
    const label=element('label',title),input=element('input');
    input.dataset.keyboard=mode;input.dataset.scaField=name;
    input.inputMode='none';input.autocomplete='off';input.maxLength=limit;
    input.value=values[name]??'';
    input.addEventListener('input',()=>{
      values[name]=input.value;
      if(section==='wx'){
        if(name==='level'&&values.level!==values.wxLevel){
          values.wxLevel=values.level;
          for(const field of body.querySelectorAll('[data-sca-field]')){
            const k=field.dataset.scaField;
            if(/^\d+-/.test(k)||k==='validity'||k==='source'){
              field.value='';delete values[k];
            }
          }
          delete values.validFrom;
        }
        // Edits to winds, allowances or delay cannot extend an old forecast.
        if(name==='validity')values.validFrom=Date.now();
        values.confirmed=false;
        actions.querySelector('[aria-pressed]')?.setAttribute('aria-pressed','false');
        say('CHECK DATA BEFORE CONFIRMING');
      }
    });
    label.append(input);parent.append(label);
  }
  for(const type of ['input','change'])root.addEventListener(type,e=>e.stopPropagation());
  function leave(){
    epoch++;busy=false;clearTimeout(expiry);nav.forEach(b=>b.disabled=false);
    anchor=page=intervals=selected=proposal=null;
    reviews=[];values={};section='main';
    body.replaceChildren();actions.replaceChildren();say('');
  }
  function sync(){
    if(document.getElementById('cruise-view').hidden)return;
    const c=context(),next=JSON.stringify([c.book,c.generation,c.regime,c.antiIce,c.factor,units.label('weight')]);
    for(const b of root.querySelectorAll('[data-regime]')){
      b.disabled=document.getElementById('select-'+b.dataset.regime.toLowerCase()).disabled;
      b.setAttribute('aria-pressed',String(b.dataset.regime===c.regime));
    }
    if(plan!==c.plan||key!==next||!body.childElementCount){
      leave();plan=c.plan;key=next;regime=c.regime;
      show('main');
    }
  }
  async function run(work){
    if(busy)return;
    const token=++epoch;
    busy=true;say('READING F6');
    const buttons=[...root.querySelectorAll('button:not(:disabled),input')];
    buttons.forEach(b=>b.disabled=true);
    try{
      const paint=await work();
      sync();
      if(token===epoch)paint();
    }catch(e){
      if(token===epoch)say(reason(e.message));
    }finally{
      if(token===epoch){busy=false;buttons.forEach(b=>b.disabled=false);}
    }
  }
  function loadAnchor(){
    anchor=null;values={};show('main');
    run(async()=>{
      const a=await api.prepare();
      return ()=>{anchor=a;show('main');};
    });
  }
  function show(name){
    section=name;
    root.dataset.page=name;
    clearTimeout(expiry);
    for(const b of nav)b.setAttribute('aria-pressed',String(name===b.dataset.section));
    body.replaceChildren();actions.replaceChildren();say('');
    const c=context();
    row(body,'MAIN',plan?plan.data.origin+' → '+plan.data.destination:'---');
    if(!plan||!c.book){say(!plan?'IMPORT STARSHIP OFP':'LINK BOOK IN F5');return;}
    if(section==='cal'){
      try{cal();}catch(e){say(reason(e.message));}
      return;
    }
    if(c.antiIce!=='off'){say('ANTI-ICE ON · SCA UNAVAILABLE');return;}
    if(!Number.isFinite(c.factor)){say('CHECK F6 REGIME FACTORS');return;}
    if(!anchor){
      say('CONFIRMED CRUISE AFOB REQUIRED');
      action('LOAD F6',loadAnchor);
      return;
    }
    const start=anchor.legs[0];
    row(body,'FIX '+start.sequence,start.ident+' → TOD');
    row(body,'AFOB R'+anchor.anchorRevision,mass(anchor.fuelLb));
    row(body,regime+' HOLD',fl(start.altitudeFt));
    if(section==='main'){
      const active=api.state();
      row(body,'CAL',Object.keys(active).length?Object.keys(active).map(reason).join(' / '):'NOMINAL');
      say('ENTER UPPER LEVEL WEATHER');
      action('LEVEL WX',()=>show('wx'));
      action('RELOAD F6',loadAnchor);
    }else weather();
  }
  function weather(){
    const grid=element('div','','sca-fields');
    field(grid,'UPPER FL','level','digits',3);
    field(grid,'MAX DELAY MIN','delay');
    field(grid,'AFTER TOD LB','allowance');
    field(grid,'WX SOURCE','source','text',32);
    field(grid,'VALID MIN','validity','digits',5);
    body.append(grid,element('div','ALONG KT: +TAIL / −HEAD'));
    for(const p of anchor.legs.slice(1)){
      const line=element('div','','sca-fields');
      row(body,'TO '+p.sequence+' '+p.ident,p.distanceNm+' NM');
      const id=p.sequence+'-';
      field(line,'FROM °T',id+'from');
      field(line,'WIND KT',id+'kt');
      field(line,'ISA Δ°C',id+'isa');
      field(line,'CLB ALONG KT',id+'up');
      if(p===anchor.legs.at(-1))field(line,'DES ALONG KT',id+'down');
      body.append(line);
    }
    body.append(element('div','CURRENT FIX · PRESSURE FL · CLEAN · NO ICE · CONTINUOUS'),
      element('div',SCA_PROFILE.replaceAll('_',' ').replace('+',' / ')));
    const confirm=button('CONFIRM',()=>{
      values.confirmed=!values.confirmed;
      confirm.setAttribute('aria-pressed',String(values.confirmed));
      say(values.confirmed?'VERIFY WX VALIDITY THROUGH TOD':'CONFIRM PROFILE AND POSITION');
    });
    confirm.setAttribute('aria-pressed',String(!!values.confirmed));
    actions.append(confirm);action('COMPARE',compare);
    say('VALID MIN START AT ENTRY');
  }
  function compare(){
    if(!values.confirmed)return say('CONFIRM PROFILE AND POSITION');
    const h=number('level')*100,validFrom=values.validFrom,validUntil=validFrom+number('validity')*60000;
    if(!Number.isInteger(number('level'))||h<=anchor.legs[0].altitudeFt||h>39000)return say('INVALID UPPER LEVEL');
    if(!(number('allowance')>0)||!(number('delay')>=0))return say('CHECK AFTER TOD LB AND DELAY');
    if(!values.source?.trim()||!Number.isSafeInteger(validUntil)||validUntil<=Date.now())return say('CHECK WX SOURCE AND VALIDITY');
    const legs=anchor.legs.slice(1).map(({sequence})=>{
      const get=k=>number(sequence+'-'+k);
      return {sequence,altitudeFt:h,windFrom:get('from'),windKt:get('kt'),isaDeviationC:get('isa'),
        climbAlongKt:get('up'),descentAlongKt:get('down')};
    });
    if(legs.some(x=>![x.windFrom,x.windKt,x.isaDeviationC].every(Number.isFinite)))return say('UPPER WIND AND ISA REQUIRED');
    if(legs.some(x=>!Number.isFinite(x.climbAlongKt))||!Number.isFinite(legs.at(-1)?.descentAlongKt))return say('TRANSITION WIND REQUIRED');
    const {flightId,anchorRevision,sequence}=anchor;
    const input={anchorRevision,sequence,currentFixConfirmed:true,pressureLevelsConfirmed:true,cleanUninterruptedConfirmed:true,
      iceAccumulation:false,profile:SCA_PROFILE,levels:[h],
      maxDelayMinutes:number('delay'),afterTodLb:number('allowance'),
      weather:{flightId,anchorRevision,source:values.source,validFrom,validUntil,legs}};
    run(async()=>{
      const result=await api.evaluate(input);
      return ()=>{
        values.confirmed=false;
        if(!result.hold||Date.now()>=validUntil){
          anchor=null;values={};show('main');say(reason(result.reason||'WX EXPIRED')+' · RELOAD F6');return;
        }
        show('main');
        row(body,'UPPER WX',input.weather.source+' / '+fl(h));
        row(body,'HOLD TO TOD',mass(result.hold.burnLb)+' / '+fixed(result.hold.minutes)+' MIN');
        if(result.candidates.length)body.append(stepProfile(result,anchor.legs));
        for(const x of result.candidates){
          row(body,'STEP '+x.sequence+' '+x.ident,fl(result.base)+' → '+fl(x.altitudeFt)+' → '+fl(result.base));
          row(body,'STEP TO TOD',mass(x.adjusted.burnLb)+' / '+fixed(x.adjusted.minutes)+' MIN');
          row(body,'VERTICAL',mass(x.adjusted.verticalLb));
          row(body,'EST SAVING',difference(x.savingLb)+' / Δ '+fixed(x.deltaMinutes)+' MIN');
          row(body,'NOMINAL SAVING',difference(x.nominalSavingLb));
          row(body,'DELAY LIMIT',x.deltaMinutes>input.maxDelayMinutes?'EXCEEDED':'WITHIN');
          row(body,'ARRIVAL',mass(x.adjusted.arrivalLb));
        }
        for(const x of result.rejected)row(body,'FIX '+x.sequence,reason(x.reason));
        say('EXPERIMENTAL · ADVICE INHIBITED · '+reason(result.reason));
        expiry=setTimeout(()=>{show('main');say('WX EXPIRED');},Math.min(validUntil-Date.now(),2147483647));
      };
    });
  }
  function cal(){
    const active=api.state();
    row(body,'CAL · SESSION',Object.keys(active).length?'APPLIED':'NOMINAL');
    for(const [phase,v] of Object.entries(active))row(body,reason(phase),v);
    row(body,'REVIEWED',reviews.length+' / MIN 12');
    for(const r of reviews)body.append(button('REMOVE '+r.physicalId,()=>{
      reviews=reviews.filter(x=>x!==r);proposal=null;show('cal');
    }));
    if(page){
      const list=element('div','','sca-list');
      for(const r of page.rows.filter(x=>x.flightId!==plan.key)){
        list.append(button(r.flightId,()=>run(async()=>{
          const rows=await api.observations(r.flightId);
          return ()=>{intervals=rows;selected=null;show('cal');};
        })));
      }
      body.append(list);
      if(page.nextCursor)action('NEXT',()=>history(page.nextCursor));
    }
    for(const r of intervals??[]){
      body.append(button(reason(r.phase)+' '+fl(r.base)+' / '+fl(r.h),()=>{
        selected=r;values.actual=null;values.physical=values.utc='';show('cal');
      }));
    }
    if(selected){
      row(body,'FLIGHT',selected.flightId);
      row(body,'REV / HIST',selected.revision+' / '+selected.historyRevision);
      row(body,reason(selected.phase),selected.id);
      row(body,'OBS / REF',mass(selected.burnLb)+' / '+mass(selected.referenceLb));
      const grid=element('div','','sca-fields');
      field(grid,'FLIGHT ID','physical','text',32);
      field(grid,'UTC YYYYMMDDHHMM','utc','digits',12);
      body.append(grid,element('div','ACTUAL ADJOINING CRUISE'));
      const modes=element('div','','sca-regimes');
      for(const mode of ['MNOP','RCP']){
        const b=button(mode,()=>{values.actual=mode;show('cal');});
        b.setAttribute('aria-pressed',String(values.actual===mode));modes.append(b);
      }
      body.append(modes);
      action('VERIFY',()=>{
        const stamp=values.utc||'',iso=stamp.replace(/^(\d{4})(\d\d)(\d\d)(\d\d)(\d\d)$/,'$1-$2-$3T$4:$5:00Z');
        const flownAt=Date.parse(iso),physicalId=values.physical?.trim().toUpperCase();
        if(!/^\d{12}$/.test(stamp)||!(flownAt>0&&flownAt<Date.now())||new Date(flownAt).toISOString()!==iso.replace('Z','.000Z')||
          !physicalId||values.actual!==regime)return say('VERIFY ID / UTC / F2 REGIME');
        if(reviews.some(r=>r.flightId===selected.flightId||r.physicalId===physicalId||r.phase!==selected.phase))
          return say('USE DISTINCT FLIGHTS AND ONE PHASE');
        reviews.push({...selected,physicalId,flownAt,actualCruiseRegime:values.actual,verified:true});
        proposal=selected=intervals=null;show('cal');
      });
    }
    if(proposal){
      const m=proposal.model;
      row(body,'VERSION',proposal.version);
      row(body,'DOMAIN',fl(m.base)+' / '+fl(m.h));
      row(body,'WEIGHT LB',m.weight.map(Math.round).join(' – '));
      row(body,'ISA °C',m.isa.join(' – '));
      row(body,'PROFILE',reason(m.profile));
      row(body,'BASIS',reason(m.basis));
      row(body,'REFERENCE',m.referenceVersion);
      row(body,reason(m.phase)+' '+m.regime,m.ratio.toFixed(5));
      row(body,'TRAIN / HOLDOUT',m.training+' / '+m.holdout);
      row(body,'MAE LB',fixed(m.baselineMaeLb)+' → '+fixed(m.maeLb));
      row(body,'GUARD',fixed(m.guardLb)+' LB / '+fixed(m.timeGuardMinutes)+' MIN');
      action('APPLY',()=>run(async()=>{
        await api.apply(proposal.version,true);
        return ()=>{proposal=null;reviews=[];show('cal');say('SCA SESSION ONLY');};
      }));
    }
    action('HISTORY',()=>history(null));
    if(reviews.length>=12&&!proposal)action('PROPOSE',()=>run(async()=>{
      const p=await api.propose(reviews[0].phase,reviews);
      return ()=>{proposal=p;show('cal');};
    }));
    action('ROLLBACK',()=>{api.rollback();proposal=null;show('cal');});
    say(intervals?.length===0?'NO QUALIFIED STEP':page?.rows.length===0?'NO HISTORY':'MANUAL REVIEW ONLY');
  }
  function history(cursor){
    run(async()=>{
      const p=await api.list(cursor);
      return ()=>{page=p;intervals=selected=null;show('cal');};
    });
  }
  for(const b of nav)b.onclick=()=>show(b.dataset.section);
  for(const b of root.querySelectorAll('[data-regime]'))b.onclick=()=>{
    document.getElementById('select-'+b.dataset.regime.toLowerCase()).click();
    sync();
  };
  document.addEventListener('keydown',e=>{
    if(e.defaultPrevented||busy||e.repeat||e.ctrlKey||e.altKey||e.metaKey||e.shiftKey||root.closest('[hidden]')||
      document.querySelector('dialog[open]')||e.target.closest('input,textarea,[contenteditable]'))return;
    const b=nav.find(n=>n.getAttribute('aria-keyshortcuts')===e.key);
    if(b){e.preventDefault();b.click();root.scrollIntoView({block:'nearest'});}
  });
  return {sync,leave};
}
