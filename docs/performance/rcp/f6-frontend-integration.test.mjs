// Synthetic DOM and RPC only. This is not a browser or database test.
import {createPerformanceView} from '../../../data-card/performance-view.js';
export async function testF6Frontend(create,doc,storage,qualified=false) {
  const results=[],check=(name,condition)=>results.push({name,pass:!!condition});
  class Node {
    constructor(tag='div',dataset={}){this.tag=tag;this.dataset=dataset;this.children=[];this.attrs={};this.events={};this.value='';this.defaultValue='';this.disabled=false;this.hidden=false;this.open=false;this.textContent='';}
    append(...n){this.children.push(...n)} prepend(...n){this.children.unshift(...n)}
    replaceChildren(...n){this.children=n} setAttribute(k,v){this.attrs[k]=String(v)} getAttribute(k){return this.attrs[k]}
    toggleAttribute(k,v){if(v)this.attrs[k]='';else delete this.attrs[k]}
    addEventListener(k,f){(this.events[k]??=[]).push(f)}
    closest(){return this} showModal(){this.open=true} close(){this.open=false}
    before(n){this.edit=n} focus(){}
    async fire(k,event={target:this}){for(const f of this.events[k]??[])await f(event)}
  }
  doc.createElement=t=>new Node(t);
  const nodes=new Map(),get=id=>{if(!nodes.has(id))nodes.set(id,new Node());return nodes.get(id)};
  const values={start:'10:30',end:'11:00',startFuel:'2000',endFuel:'1610',level:'260',isa:'-12',rpm:'1600',torque:'80',flowLeft:'',flowRight:''};
  const fields=Object.keys(values).map(name=>Object.assign(new Node('input',['startFuel','endFuel','flowLeft','flowRight'].includes(name)?{inputUnit:'weight'}:{}),{name,defaultValue:name==='rpm'?'1600':''}));
  const nav=['phases','start','end','review','history'].map(perfPage=>new Node('button',{perfPage}));
  const modes=['MNOP','RCP'].map(perfMode=>new Node('button',{perfMode}));
  const hist=['MNOP','RCP'].map(historyMode=>new Node('button',{historyMode}));
  const ice=['off','on'].map(perfIce=>new Node('button',{perfIce}));
  const root=new Node();
  const phaseRows=['off','toc','tod','on'].map(stage=>{
    const row=new Node(),subs=new Map(['[data-phase-utc]','[data-phase-fuel]','[data-confirm-point]','[data-phase-error]'].map(x=>[x,new Node()]));
    if(stage!=='off')subs.set('[data-phase-event]',new Node('button',{phaseEvent:stage}));
    row.querySelector=s=>s==='[data-edit-point]'?subs.get('[data-phase-error]').edit:subs.get(s);return row;
  });
  root.querySelector=s=>s.startsWith('#perf-')?get(s.slice(6)):s==='[name=level]'?fields.find(f=>f.name==='level'):null;
  root.querySelectorAll=s=>({'input[name]':fields,'[data-perf-mode]':modes,'[data-history-mode]':hist,'[data-perf-ice]':ice,'nav [data-perf-page]':nav,'[data-perf-screen]':nav.map(x=>new Node('section',{perfScreen:x.dataset.perfPage})),'[data-flight-point]':phaseRows}[s]??[]);
  let context={book:qualified?'DEMO':null,generation:0},points={},calls=[],factor=1.2,revision=7,reference=null,observations=[];
  const request=async(action,p)=>{calls.push({action,p});if(action==='rcp-capability'&&qualified)return {status:'READY',releaseVersion:'TEST_ONLY',calibrationProtocol:2,book:context.book,performanceGeneration:0,tail:p.tail,flightId:p.flight};if(action==='phase-read')return {points,reference};if(action==='phase-set'){context={book:'DEMO',generation:0};points={...points,[p.stage]:p.point};if(!reference)reference=p.reference;return {points,reference};}if(action==='read'&&p.regime==='RCP')return {rows:observations};if(action==='read')return context.book?{factor,revision,rows:[],flights:[]}:null;if(action==='save'){if(p.regime==='RCP')observations.push({sample:p.sample});return {factor,revision};}if(action==='factor-master-reset'){factor=0;revision++;return {factor,revision}}throw Error(action)};
  const units={forget(){},display:x=>x,label:()=> 'lb',read:f=>f.value===''?NaN:Number(f.value),write:(f,v)=>{f.value=v==null?'':String(v);}};
  const v=create(root,request,()=>{},units,()=>context);
  const flight={registration:'NDEMO',zeroFuelWeightLb:11880,generatedAt:123,origin:'KAAA',destination:'KBBB',originIata:'AAA',destinationIata:'BBB',cruise:{off:{primaryLevelFt:26000,phaseBasis:{}}}};
  if(qualified)flight.cruiseResearch={schemaVersion:2,basis:'QUALIFIED_NOMINAL',rcpApproved:true,tail:'NDEMO',flightId:'123/KAAA/KBBB/NDEMO',releaseVersion:'TEST_ONLY'};
  await v.setFlight(flight);await Promise.resolve();
  if(qualified){
    check('qualified capability',v.rcpCapability()?.status==='READY');
    check('planned RCP accepted',v.setPlannedMode({mode:'RCP',flightId:'123/KAAA/KBBB/NDEMO',releaseVersion:'TEST_ONLY',projection:{regime:'RCP',phaseCruise:{seconds:3600,fuel:900}}}));
  }
  const click=async node=>root.fire('click',{target:node});
  const phaseSet=async(i,utc,fob)=>{const row=phaseRows[i];row.querySelector('[data-phase-utc]').value=utc;row.querySelector('[data-phase-fuel]').value=String(fob);await row.querySelector('[data-confirm-point]').fire('click');await Promise.resolve();await Promise.resolve();};
  await phaseSet(0,'10:00',2300);await phaseSet(1,'10:25',2050);
  if(qualified){
    check('planned reference preserved at OFF',reference?.cruiseMode==='RCP'&&reference?.cruise.fuel===900);
    check('switch F2 to MNOP without overwriting recorded OFF reference',v.setPlannedMode({mode:'MNOP',flightId:'123/KAAA/KBBB/NDEMO'})&&reference.cruiseMode==='RCP');
    await click(nav[1]);await Promise.resolve();
    check('actual regime independent from planned reference',get('end-mode').textContent==='NOT SELECTED'&&!modes[1].disabled);
    await click(modes[1]);
    for(const f of fields){f.value=values[f.name];await root.fire('input',{target:f});}
    await get('stable').fire('click');await click(nav[3]);
    check('RCP review valid',!get('save').disabled);
    await get('save').fire('click');
    const save=calls.find(x=>x.action==='save');
    check('RCP sample stored independently',save?.p.regime==='RCP'&&save.p.sample.regime==='RCP'&&!Object.hasOwn(save.p.sample,'factor')&&save.p.sample.actual===390);
    check('MNOP unchanged',v.factor('NDEMO')===1.2);
    context={book:'OTHER',generation:0};check('capability cannot cross book',v.rcpCapability()===null);
    return results;
  }
  check('first book linked from OFF',context.book==='DEMO'&&!!points.toc);
  await click(nav[1]);await Promise.resolve();
  check('MNOP unselected and RCP disabled',modes[0].attrs['aria-pressed']==='false'&&modes[1].disabled);
  await click(modes[1]);check('RCP click does not select',get('end-mode').textContent==='NOT SELECTED');
  await click(modes[0]);check('MNOP can be selected after first link',get('end-mode').textContent==='MNOP');
  for(const f of fields){f.value=values[f.name];await root.fire('input',{target:f});}
  await click(nav[3]);check('review before stability blocked',get('save').disabled);
  await get('stable').fire('click');await click(nav[3]);
  check('review valid after stable confirmation',!get('save').disabled);
  await get('save').fire('click');
  const saved=calls.find(x=>x.action==='save');
  check('explicit regime in request',saved?.p.sample.regime==='MNOP'&&saved.p.sample.regimeEvidence==='MANUAL_STABLE_INTERVAL'&&saved.p.calibrationProtocol===2);
  check('factor snapshot',saved?.p.sample.factor===1.2&&saved.p.sample.factorRevision===7);
  await click(nav[4]);await Promise.resolve();await click(hist[1]);
  check('RCP history locked',get('master-reset').hidden&&get('apply').hidden&&v.factor('NDEMO','RCP')===null);
  await get('master-reset').fire('click');check('RCP reset cannot open',!get('master-dialog').open);
  check('filter does not change MNOP factor',v.factor('NDEMO')===1.2);
  await click(hist[0]);await get('master-reset').fire('click');
  check('MNOP reset scope shown',get('master-dialog').open&&get('master-copy').textContent.includes('MNOP')&&get('master-copy').textContent.includes('NDEMO'));
  await get('master-cancel').fire('click');check('cancel no writes',!calls.some(x=>x.action==='factor-master-reset'));
  context={book:'OTHER',generation:0};check('other book cannot inherit cache',v.factor('NDEMO')===0);
  context={book:'DEMO',generation:1};check('new generation cannot inherit cache',v.factor('NDEMO')===0);
  return results;
}
if(typeof process!=='undefined'&&process.argv[1]&&import.meta.url.endsWith('/f6-frontend-integration.test.mjs')){
  const oldDocument=globalThis.document,oldStorage=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const doc={},storage=new Map();
  Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:k=>storage.get(k),setItem:(k,v)=>storage.set(k,v),removeItem:k=>storage.delete(k)}});
  globalThis.document=doc;
  try{
    const legacy=await testF6Frontend(createPerformanceView,doc,storage);
    storage.clear();
    const results=[...legacy,...await testF6Frontend(createPerformanceView,doc,storage,true)];
    console.log(JSON.stringify(results,null,2));if(results.some(x=>!x.pass))process.exitCode=1;
  }finally{globalThis.document=oldDocument;if(oldStorage)Object.defineProperty(globalThis,'localStorage',oldStorage);else delete globalThis.localStorage;}
}
