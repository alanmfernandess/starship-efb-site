// Per-tab recovery journal. sessionStorage survives a reload/navigation in the
// same tab; it is not a cross-device or permanent offline database.
// No device secrets or credentials. All entries are generation/flight scoped.
import {cloneF6,sameF6} from './f6-waypoint-archive.js';
const prefix='starship.efb.f6.pending.v1/';
const key=(scope,flight)=>prefix+encodeURIComponent(scope.book)+'/'+scope.generation+'/'+encodeURIComponent(flight);
function validScope(scope){return typeof scope?.book==='string'&&scope.book.length>0&&Number.isSafeInteger(scope.generation)&&scope.generation>=0;}
export function createF6WaypointOutbox(storage){
  function requireStorage(){if(!storage)throw Error('WAYPOINT RECOVERY STORAGE UNAVAILABLE');}
  function prune(scope){
    requireStorage();
    const keep=validScope(scope)?prefix+encodeURIComponent(scope.book)+'/'+scope.generation+'/':null;
    const stale=[];
    for(let i=0;i<storage.length;i++){const k=storage.key(i);if(k?.startsWith(prefix)&&(!keep||!k.startsWith(keep)))stale.push(k);}
    for(const k of stale)storage.removeItem(k);
  }
  function load(scope,flight){
    requireStorage();if(!validScope(scope))return null;
    const raw=storage.getItem(key(scope,flight));
    if(raw===null)return null;
    let record;try{record=JSON.parse(raw);}catch{throw Error('INVALID WAYPOINT RECOVERY RECORD');}
    if(!record||record.book!==scope.book||record.generation!==scope.generation||record.payload?.flight!==flight)
      throw Error('INVALID WAYPOINT RECOVERY RECORD');
    return cloneF6(record.payload);
  }
  function put(scope,payload){
    requireStorage();if(!validScope(scope))throw Error('INVALID WAYPOINT RECOVERY CONTEXT');
    const existing=load(scope,payload.flight);
    if(existing&&!sameF6(existing,payload))throw Error('WAYPOINT RECOVERY ALREADY PENDING');
    const record={book:scope.book,generation:scope.generation,payload:cloneF6(payload)};
    storage.setItem(key(scope,payload.flight),JSON.stringify(record));
    if(!sameF6(load(scope,payload.flight),payload))throw Error('WAYPOINT RECOVERY STORAGE UNAVAILABLE');
  }
  function remove(scope,payload){
    requireStorage();if(!validScope(scope))return;
    const existing=load(scope,payload.flight);
    if(existing&&sameF6(existing,payload))storage.removeItem(key(scope,payload.flight));
  }
  return Object.freeze({prune,load,put,remove});
}
