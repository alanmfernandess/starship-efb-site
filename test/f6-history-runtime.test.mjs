import test from 'node:test';
import assert from 'node:assert/strict';
import {createF6HistoryRuntime,decodeF6HistoryList} from '../data-card/f6-history-runtime.js';
const scope={book:'test-book',generation:0};
const tail='N123TEST',id='1800000000/SBGL/SBGR/'+tail;
const row={flightId:id,revision:1,updatedAt:'2026-12-15T00:00:00Z',legacySample:false};
const list={book:scope.book,performanceGeneration:0,tail,rows:[row],nextCursor:null};
const empty={book:scope.book,performanceGeneration:0,revision:0,historyRevision:0,archive:null,confirmations:[],historyContractVersion:2};
function storage(){const m=new Map();return {get length(){return m.size;},key:i=>[...m.keys()][i],getItem:k=>m.get(k)??null,setItem:(k,v)=>m.set(k,v),removeItem:k=>m.delete(k)};}
test('private list rejects wrong scope, tail, duplicates, cursor and malformed rows',()=>{
 assert.deepEqual(decodeF6HistoryList(list,scope,tail),{tail,rows:[row],nextCursor:null});
 for(const value of [{...list,book:'other'},{...list,tail:'OTHER'},{...list,rows:[row,row]},{...list,nextCursor:id},{...list,rows:[{...row,legacySample:null}]}])
   assert.throws(()=>decodeF6HistoryList(value,scope,tail),/INVALID HISTORICAL LIST RECEIPT/);
 assert.throws(()=>decodeF6HistoryList(list,scope,tail,id),/INVALID HISTORICAL LIST RECEIPT/);
});
test('historical selection is read-only while F6 OFF, separate from list and clears on generation change',async()=>{
 let context={...scope},reads=[],lists=[];
 const history=createF6HistoryRuntime({context:()=>context,storage:storage(),canWrite:()=>false,
   request:async(p,s)=>{reads.push([p,s]);return empty;},listRequest:async(t,c,s)=>{lists.push([t,c,s]);return list;}});
 await history.list(tail);assert.equal(reads.length,0);
 await history.select(tail,id);assert.equal(history.state().phase,'READY');
 assert.equal(history.state().selection.flightId,id);assert.equal(history.state().calibrationEligible,false);
 assert.deepEqual(reads[0][0],{action:'read',tail,flight:id});
 await assert.rejects(()=>history.save('invalid'),/HISTORICAL SYNC NOT READY/);
 context={...scope,generation:1};assert.equal(history.state().selection,null);assert.deepEqual(history.state().intervals,[]);
 assert.equal(reads.length,1);assert.equal(lists.length,1);
});
test('list response after changing book is not exposed',async()=>{
 let context={...scope},resolve;
 const history=createF6HistoryRuntime({context:()=>context,storage:storage(),canWrite:()=>false,
  request:async()=>empty,listRequest:()=>new Promise(r=>{resolve=r;})});
 const pending=history.list(tail);context={book:'other',generation:0};resolve(list);
 await assert.rejects(pending,/HISTORICAL CONTEXT CHANGED/);
 assert.equal(history.state().selection,null);
});
