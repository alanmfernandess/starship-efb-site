// F2 CRZ controller. Read only, no polling, recording, new storage or background RPC.
import {restoreF6WaypointSession} from './f6-waypoint-session.js';
import {createF6WaypointOutbox} from './f6-waypoint-outbox.js';
import {createF6HistoricalOutbox} from './f6-historical-sync.js';
import {decodeF6HistoryList} from './f6-history-runtime.js';
import {evaluateSca} from './sca.js';
import {createScaCalibration,readStepObservations} from './sca-history.js';

const check=(ok,why)=>{if(!ok)throw Error(why);};
export function createScaRuntime({context,waypoints,historical,historicalList,storage}){
  let key=null;
  const pending=createF6WaypointOutbox(storage);
  const journal=createF6HistoricalOutbox(storage,{contractVersion:2});
  const calibration=createScaCalibration(observations);
  function current(){
    const c=context(),{book,generation,tail,flightId}=c;
    const id=JSON.stringify([book,generation,tail,flightId,c.regime,c.antiIce]);
    if(key!==id){key=id;calibration.reset();}
    check(book&&Number.isSafeInteger(generation)&&generation>=0&&tail&&flightId&&c.plan,'LINK_BOOK_AND_IMPORT_OFP');
    return c;
  }
  function checkContext(c){
    const n=current();
    check(['book','generation','tail','flightId','regime','antiIce','factorPct','plan'].every(k=>n[k]===c[k]),'F2_CONTEXT_CHANGED');
  }
  async function list(cursor=null){
    const c=current();
    const result=await historicalList(c.tail,cursor,c);
    checkContext(c);
    return decodeF6HistoryList(result,c,c.tail,cursor);
  }
  async function observations(flightId){
    const c=current();
    check(typeof flightId==='string'&&/^[0-9]{1,16}\/[A-Z]{4}\/[A-Z]{4}\/[A-Z0-9-]{1,16}$/.test(flightId)&&
      flightId.split('/')[3]===c.tail&&flightId!==c.flightId,'HISTORICAL_SCOPE');
    const scope={book:c.book,generation:c.generation,tail:c.tail,flightId};
    check(!journal.load(scope),'UNCONFIRMED_HISTORY');
    const receipt=await historical({action:'read',tail:c.tail,flight:flightId},scope);
    checkContext(c);
    check(!journal.load(scope),'UNCONFIRMED_HISTORY');
    return readStepObservations(receipt,scope);
  }
  async function acknowledged(c){
    check(!pending.load(c,c.flightId),'UNCONFIRMED_AFOB');
    const receipt=await waypoints('read',{tail:c.tail,flight:c.flightId},c);
    checkContext(c);
    check(!pending.load(c,c.flightId)&&receipt?.performanceGeneration===c.generation&&receipt.revision>0&&
      receipt.archive?.events?.length===receipt.revision&&receipt.archive.flightId===c.flightId,'ACKNOWLEDGED_F6_REQUIRED');
    const session=restoreF6WaypointSession(receipt.archive,{currentData:c.plan.data});
    check(!session.readOnly&&session.regime===c.regime&&session.antiIce===c.antiIce&&
      !receipt.archive.routes.ALTERNATE?.diversion&&!receipt.archive.routes.ALTERNATE?.actuals?.length,'F6_BASIS_MISMATCH');
    const last=receipt.archive.routes.MAIN.actuals.at(-1);
    check(last,'CURRENT_AFOB_REQUIRED');
    return {receipt,last};
  }
  async function prepare(){
    const c=current();
    const {receipt,last}=await acknowledged(c);
    const points=c.plan.data?.f6Routes?.main?.points;
    check(Array.isArray(points),'OFP_BASIS_REQUIRED');
    const end=points.findIndex((p,i)=>i>last[0]&&p.ident==='TOD'&&p.type==='ltlg');
    check(end>last[0]&&points[last[0]].stage==='CRZ','MAIN_CRUISE_REQUIRED');
    return {flightId:c.flightId,regime:c.regime,anchorRevision:receipt.revision,sequence:last[0],
      fuelLb:last[1],legs:points.slice(last[0],end+1).map(({sequence,ident,altitudeFt,distanceNm,trackTrue})=>
        ({sequence,ident,altitudeFt,distanceNm,trackTrue}))};
  }
  async function evaluate(input={}){
    try{
      const c=current(),s=structuredClone(input),data=c.plan?.data;
      check(c.antiIce==='off'&&Number.isFinite(c.factorPct),'F2_CONFIGURATION_NOT_READY');
      check(data?.f6Routes?.main?.points&&data.zeroFuelWeightLb===data.rcp?.basis?.zfw,'OFP_BASIS_REQUIRED');
      check(s.weather?.flightId===c.flightId&&s.weather.anchorRevision===s.anchorRevision,'LEVEL_WEATHER_REQUIRED');
      const model=await calibration.modelFor(c.flightId);
      checkContext(c);
      const versions=JSON.stringify(calibration.state());
      const {receipt,last}=await acknowledged(c);
      check(versions===JSON.stringify(calibration.state()),'CALIBRATION_CHANGED');
      check(s.anchorRevision===receipt.revision&&s.sequence===last[0]&&s.currentFixConfirmed===true,'CURRENT_AFOB_REQUIRED');
      // No externally supplied approval flag can validate experimental chart differences.
      const result=evaluateSca({...s,validation:null,asOf:Date.now(),anchor:{sequence:last[0],fuelLb:last[1],revision:receipt.revision},
        points:data.f6Routes.main.points,flightId:c.flightId,basis:data.rcp.basis,regime:c.regime,
        antiIce:c.antiIce,factorPct:c.factorPct},model);
      return {...result,calibration:calibration.state(),anchorRevision:receipt.revision};
    }catch(e){return {status:'UNAVAILABLE',reason:e.message,recommendation:null};}
  }
  return Object.freeze({prepare,evaluate,list,observations,
    propose:(phase,reviews)=>calibration.propose(phase,reviews,current().flightId),
    apply:(version,manual)=>calibration.apply(version,manual,current().flightId),
    rollback:calibration.reset,state:()=>{current();return calibration.state();}});
}
