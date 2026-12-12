// Gate B experiment: one authoritative commit for the F5 queue AND report history.
// Not imported by runtime. Migration requires exclusive control of all clients;
// Web Locks cannot fence already-loaded legacy code that ignores the lock.
import {validLogbookReport,mergeLogbookReports} from '../../../data-card/logbook-model.js';
import {stateFence} from './f6-gate-b-storage.mjs';
const key='starship.efb.logbook.sync.v1',historyKey='starship.efb.failure-logbook.v1';
const lockName=key+'.write';
const fail=()=>new Error('LOCAL SYNC STATE UNAVAILABLE');
const stale=()=>new Error('LOCAL SYNC CONTEXT CHANGED');
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const str=x=>typeof x==='string'&&x.length>0;
const fenceMatches=(s,f)=>!!f&&Object.entries(stateFence(s)).every(([k,v])=>f[k]===v);
const reportsValid=rs=>Array.isArray(rs)&&rs.every(validLogbookReport);
function parse(raw){try{return JSON.parse(raw);}catch{throw fail();}}
function validate(s){
  if(!s||typeof s!=='object'||Array.isArray(s)||!uint(s.cursor)||!uint(s.generation)||!uint(s.performanceGeneration)||
     !Array.isArray(s.pending)||!Array.isArray(s.known)||!s.known.every(str)||
     !s.pending.every(c=>c&&str(c.change_id)&&c.report_key===c.payload?.key&&validLogbookReport(c.payload))||
     new Set(s.pending.map(c=>c.change_id)).size!==s.pending.length)throw fail();
  return s;
}
function coordinated(s){
  validate(s);
  if(s.coordinatedSchema!==1||!reportsValid(s.coordinatedHistory)||!uint(s.coordinatedRevision))throw fail();
  return s;
}
export function createAtomicHistoryExperiment({storage=globalThis.localStorage,locks=globalThis.navigator?.locks}={}){
  const load=()=>coordinated(parse(storage.getItem(key)));
  function lock(fn){
    if(typeof locks?.request!=='function')throw Error('LOCAL WRITE COORDINATION UNAVAILABLE');
    return locks.request(lockName,{mode:'exclusive'},fn);
  }
  function commit(next){
    const raw=JSON.stringify(coordinated(next));
    storage.setItem(key,raw);
    return JSON.parse(raw);
  }
  function mutate(expected,fn){
    return lock(()=>{
      const s=load();
      if(!fenceMatches(s,expected))throw stale();
      return commit({...fn(s),coordinatedRevision:s.coordinatedRevision+1});
    });
  }
  return Object.freeze({
    read:load,
    // Explicit experiment only. Cannot itself prove legacy tabs have stopped.
    // Preserve the old key untouched; it is no longer an authoritative history.
    migrate(expected){
      return lock(()=>{
        const s=validate(parse(storage.getItem(key)));
        if(!fenceMatches(s,expected))throw stale();
        if(s.coordinatedSchema===1)return coordinated(s);
        if(s.coordinatedSchema!==undefined)throw fail();
        const raw=storage.getItem(historyKey),history=raw===null?[]:parse(raw);
        if(!reportsValid(history))throw fail();
        return commit({...s,coordinatedSchema:1,coordinatedRevision:0,
          coordinatedHistory:mergeLogbookReports(history,s.pending.map(c=>c.payload))});
      });
    },
    append(expected,changes){
      const copy=JSON.parse(JSON.stringify(changes));
      if(!Array.isArray(copy)||!copy.length||!copy.every(c=>c&&str(c.change_id)&&c.report_key===c.payload?.key&&validLogbookReport(c.payload)))throw fail();
      return mutate(expected,s=>{
        const ids=new Set(s.pending.map(c=>c.change_id));
        for(const c of copy){if(ids.has(c.change_id))throw fail();ids.add(c.change_id);}
        return {...s,pending:[...s.pending,...copy],coordinatedHistory:mergeLogbookReports(s.coordinatedHistory,copy.map(c=>c.payload))};
      });
    },
    acknowledge(expected,{cursorFrom,rows,uploadedIds}){
      // Only after a verified successful response. Validate whole page before committing.
      const page=JSON.parse(JSON.stringify(rows)),ids=JSON.parse(JSON.stringify(uploadedIds));
      if(!uint(cursorFrom)||!Array.isArray(page)||!Array.isArray(ids)||!ids.every(str)||
         !page.every((r,i)=>r&&uint(r.sequence)&&r.sequence>(i?page[i-1].sequence:cursorFrom)&&validLogbookReport(r.payload)))throw fail();
      return mutate(expected,s=>{
        if(s.cursor!==cursorFrom)throw stale();
        const confirmed=new Set(ids),incoming=page.map(r=>r.payload);
        return {...s,pending:s.pending.filter(c=>!confirmed.has(c.change_id)),
          cursor:page.at(-1)?.sequence??s.cursor,known:[...new Set([...s.known,...incoming.map(r=>r.key)])],
          coordinatedHistory:mergeLogbookReports(s.coordinatedHistory,incoming)};
      });
    },
    reset(expected,{generation,performanceGeneration}){
      return mutate(expected,s=>{
        if(!uint(generation)||generation<=s.generation||!uint(performanceGeneration)||performanceGeneration<s.performanceGeneration)throw stale();
        return {...s,generation,performanceGeneration,pending:[],known:[],cursor:0,coordinatedHistory:[]};
      });
    }
  });
}
