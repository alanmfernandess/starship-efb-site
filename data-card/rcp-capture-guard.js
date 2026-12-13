// Local per-OFP sample inhibit, separate from the MNOP factor and persistent flight points.
const prefix='starship.efb.rcp.capture-inhibit.v1:';
export function createRcpCaptureGuard(getStorage=()=>globalThis.localStorage) {
  const memory=new Set();
  const key=id=>prefix+id;
  function mark(id){
    if(!id)return;
    memory.add(id);
    try{getStorage()?.setItem(key(id),'1');}catch{/* Memory remains blocked in this tab. */}
  }
  function blocked(id){
    if(!id)return false;
    if(memory.has(id))return true;
    try{if(getStorage()?.getItem(key(id))==='1'){memory.add(id);return true;}}catch{}
    return false;
  }
  return {mark,blocked,isStorageEvent:(id,event)=>!!id&&(event.key===key(id)||event.key===null)};
}
