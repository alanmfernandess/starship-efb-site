// Gate B research only. Not imported by the EFB runtime.
// Cooperative, origin-scoped Web Locks serialize short localStorage mutations.
// No network await inside the lock; each mutation reloads authoritative state.
// An old client that ignores the lock is NOT protected by this experiment.
const storageKey='starship.efb.logbook.sync.v1';
const lockName=storageKey+'.write';
const invalid=()=>new Error('LOCAL SYNC STATE UNAVAILABLE');
const stale=()=>new Error('LOCAL SYNC CONTEXT CHANGED');
const uint=n=>Number.isSafeInteger(n)&&n>=0;
const isId=s=>typeof s==='string'&&s.length>0;
const fenceKeys=['book','deviceKey','owner','generation','performanceGeneration'];
export const stateFence=s=>Object.freeze(Object.fromEntries(fenceKeys.map(k=>[k,s[k]??null])));
function sameFence(s,f){return !!f&&fenceKeys.every(k=>(s[k]??null)===f[k]);}
function validated(raw){
  let s;
  try{s=JSON.parse(raw);}catch{throw invalid();}
  if(!s||typeof s!=='object'||Array.isArray(s)||!uint(s.cursor)||!uint(s.generation)||!uint(s.performanceGeneration)||
     !Array.isArray(s.pending)||!Array.isArray(s.known)||!s.known.every(isId)||
     !s.pending.every(c=>c&&isId(c.change_id)&&isId(c.report_key)&&c.payload?.key===c.report_key)||
     new Set(s.pending.map(c=>c.change_id)).size!==s.pending.length)throw invalid();
  return s;
}
export function createResearchStateStore({storage=globalThis.localStorage,locks=globalThis.navigator?.locks}={}){
  function read(){return validated(storage.getItem(storageKey));}
  async function mutate(expected,change){
    if(typeof locks?.request!=='function')throw new Error('LOCAL WRITE COORDINATION UNAVAILABLE');
    return locks.request(lockName,{mode:'exclusive'},()=>{
      const current=read();
      if(!sameFence(current,expected))throw stale();
      // Changes are synchronous and specific; no replacement from caller snapshot.
      const next=change(current);
      const encoded=JSON.stringify(next);
      validated(encoded);
      storage.setItem(storageKey,encoded);
      return JSON.parse(encoded);
    });
  }
  return Object.freeze({
    read,
    enqueue(expected,changes){
      if(!Array.isArray(changes)||!changes.length)throw invalid();
      const copy=JSON.parse(JSON.stringify(changes));
      return mutate(expected,s=>{
        const ids=new Set(s.pending.map(c=>c.change_id));
        for(const c of copy){
          if(!c||!isId(c.change_id)||!isId(c.report_key)||c.payload?.key!==c.report_key||ids.has(c.change_id))throw invalid();
          ids.add(c.change_id);
        }
        return {...s,pending:[...s.pending,...copy]};
      });
    },
    acknowledge(expected,{cursorFrom,cursorTo,uploadedIds,knownKeys}){
      // Caller must have validated a successful response and applied the page
      // to durable local report history before advancing the cursor.
      if(!uint(cursorFrom)||!uint(cursorTo)||cursorTo<cursorFrom||
         !Array.isArray(uploadedIds)||!uploadedIds.every(isId)||
         !Array.isArray(knownKeys)||!knownKeys.every(isId))throw invalid();
      const uploaded=new Set(uploadedIds),known=[...knownKeys];
      return mutate(expected,s=>{
        if(s.cursor!==cursorFrom)throw stale(); // no skipping intervening pages
        return {...s,cursor:cursorTo,pending:s.pending.filter(c=>!uploaded.has(c.change_id)),known:[...new Set([...s.known,...known])]};
      });
    },
    reset(expected,{generation,performanceGeneration}){
      // Call only after a verified server reset response. Not a server operation.
      if(!uint(generation)||!uint(performanceGeneration))throw invalid();
      return mutate(expected,s=>{
        if(generation<=s.generation||performanceGeneration<s.performanceGeneration)throw stale();
        return {...s,generation,performanceGeneration,pending:[],known:[],cursor:0};
      });
    }
  });
}
