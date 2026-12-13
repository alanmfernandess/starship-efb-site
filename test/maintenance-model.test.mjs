import test from 'node:test';
import assert from 'node:assert/strict';
import {maintenanceCatalog} from '../data-card/maintenance-catalog.js';
import {nextMilestone,hourlyStatus,addMonths,calendarStatus,totalMinutes,schedule,inspectionChecklist,completeMilestones,calendarItems,validateConcurrent,maintenanceAttention,defaultBaselineRecord,readMaintenanceWithDefault} from '../data-card/maintenance-model.js';
test('228 numbered tasks, unique IDs, sections A–N',()=>{
 assert.equal(maintenanceCatalog.length,228);assert.equal(new Set(maintenanceCatalog.map(x=>x.id)).size,228);
 assert.deepEqual([...new Set(maintenanceCatalog.map(x=>x.section))],[...'ABCDEFGHIJKLMN']);
});
test('fixed marks including first D at 4800',()=>{
 assert.equal(nextMilestone('D'),4800*60);assert.equal(nextMilestone('D',4800*60),7200*60);
 assert.throws(()=>nextMilestone('D',2400*60));assert.equal(nextMilestone('A',200*60),300*60);
});
test('inclusive tolerance and unknown',()=>{
 assert.equal(hourlyStatus(190*60,200*60),'WINDOW OPEN');assert.equal(hourlyStatus(210*60,200*60),'DUE');
 assert.equal(hourlyStatus(210*60+1,200*60),'OVERDUE');assert.equal(hourlyStatus(null,6000),'UNKNOWN');
});
test('calendar month clamp and strict dates',()=>{
 assert.equal(addMonths('2024-02-29',36),'2027-02-28');assert.equal(addMonths('2026-02-30',24),null);
 assert.equal(calendarStatus('2027-03-01','2027-02-28'),'OVERDUE');
});
test('reset or incomplete F6 data prevents false totals',()=>{
 const b={generation:3,offsetMinutes:6000};const s={minutes:120,completed:2,timed:2};
 assert.equal(totalMinutes(b,s,3),6120);assert.equal(totalMinutes(b,s,4),null);assert.equal(totalMinutes(b,{...s,timed:1},3),null);
});
test('overdue unresolved milestone does not vanish',()=>{
 const s=schedule(700*60,{lastNominal:{A:0,B:0,C:0,D:0},lastCDate:'2024-02-29'},'2027-03-01');
 assert.equal(s[0].due,6000);assert.equal(s[0].status,'OVERDUE');assert.equal(s[2].calendarStatus,'OVERDUE');
});
test('first A stars and SB applicability',()=>{
 let list=inspectionChecklist(['A'],{firstA:true});
 assert(list.some(x=>x.id==='L.9'));assert(list.some(x=>x.id==='K.12'));assert(!list.some(x=>x.id==='N.1'));
 assert(!inspectionChecklist(['A'],{sbModified:true}).some(x=>x.id==='K.12'));
 assert(inspectionChecklist(['B'],{sbModified:true}).some(x=>x.id==='K.12'));
});
test('completion never skips milestones',()=>{
 assert.deepEqual(completeMilestones({A:0,B:0},{A:6000}),{A:6000,B:0});
 assert.throws(()=>completeMilestones({A:0},{A:12000}));
});

test('24 month calendar dates and unknown',()=>{
 assert.deepEqual(calendarItems({altimeterStatic:'2024-02-29',transponder:'2025-01-31'},'2026-03-01'),[
 {key:'altimeterStatic',due:'2026-02-28',status:'OVERDUE'},{key:'transponder',due:'2027-01-31',status:'NOT DUE'}]);
 assert.throws(()=>completeMilestones({},{A:6000}));
});
test('concurrent inspections require same unresolved milestone',()=>{
 const b={lastNominal:{A:6000,B:0,C:0,D:0}};
 const rows=schedule(12000,b,'2026-12-13');
 assert.throws(()=>validateConcurrent(rows,[rows[1]],b.lastNominal));
 assert.equal(validateConcurrent(rows,rows.slice(0,2),b.lastNominal),true);
 const older={lastNominal:{A:0,B:0,C:0,D:0}},r=schedule(12000,older,'2026-12-13');
 assert.throws(()=>validateConcurrent(r,r.slice(0,2),older.lastNominal));
});
test('attention responds to overdue, unknown and reset',()=>{
 const state={baseline:{generation:2,offsetMinutes:0,lastNominal:{A:0,B:0,C:0,D:0},lastCDate:'2026-01-01',altimeterStatic:'2026-01-01',transponder:'2026-01-01'}};
 const summary={minutes:6660,completed:1,timed:1};
 assert.equal(maintenanceAttention({state,summary,performanceGeneration:2},'2026-12-13'),'MAINTENANCE OVERDUE');
 assert.equal(maintenanceAttention({state,summary,performanceGeneration:3},'2026-12-13'),'MAINTENANCE BASELINE RECONCILIATION REQUIRED');
});

test('independent manual inspection classification audit',()=>{
 const source={"A":[28,[16],[10,18,19,25,28],[],[4,7,12,26]],"B":[31,[16],[10,18,19,25,30,31],[],[4,7,12,26]],"C":[7,[],[5,7],[],[]],"D":[21,[],[1,2,6,7,10,13,16,17,18,19,20],[21],[5,6,7]],"E":[16,[9],[2,5,6,7,11,13,14,15],[16],[3,7]],"F":[20,[15],[1,3,17,19],[20],[2,3,18]],"G":[7,[],[1,2],[7],[]],"H":[27,[],[1,3,5,7,9,11,13,18],[27],[2,3,18,22]],"I":[7,[],[],[],[]],"J":[7,[],[],[],[]],"K":[13,[],[],[],[5]],"L":[9,[],[],[],[1,2,3,4,5,6,7,8,9]],"M":[30,[],[20,21],[],[]],"N":[5,[2,5],[],[],[]]};
 for(const [section,[count,A,C,D,stars]] of Object.entries(source))for(let i=1;i<=count;i++){
  const item=maintenanceCatalog.find(t=>t.id===section+'.'+i);
  const checks=section==='N'&&[1,4].includes(i)?[]:section==='K'&&i===12?['A','B']:A.includes(i)?['A']:C.includes(i)?['C']:D.includes(i)?['D']:['B'];
  assert.deepEqual(item.checks,checks,item.id);assert.equal(item.firstA,stars.includes(i),item.id);
 }
});

test('automatic zero baseline retains existing F6 flight minutes and starts virtual calendar clocks',()=>{
 const r={revision:0,state:null,performanceGeneration:3,summary:{minutes:90,completed:1,timed:1}};
 const x=defaultBaselineRecord(r,'2026-12-13'),b=x.state.baseline;
 assert.equal(b.offsetMinutes,0);assert.equal(totalMinutes(b,r.summary,3),90);
 assert.deepEqual(b.lastNominal,{A:0,B:0,C:0,D:0});assert.equal(b.firstA,true);assert.equal(b.sbModified,null);
 assert.equal(x.entry.actualMinutes,90);assert.equal(x.entry.kind,'BASELINE');
 assert.equal(schedule(90,b,'2026-12-13')[2].dateDue,'2029-12-13');
 assert.equal(calendarItems(b,'2026-12-13')[0].due,'2028-12-13');
 assert.equal(defaultBaselineRecord({...r,revision:1,state:x.state},'2026-12-13'),null);
 assert.equal(defaultBaselineRecord({...r,summary:{...r.summary,timed:0}},'2026-12-13'),null);
 assert.equal(totalMinutes(b,r.summary,4),null);
});
test('automatic baseline initialization persists once and respects concurrent writers',async()=>{
 let r={revision:0,state:null,performanceGeneration:0,summary:{minutes:0,completed:0,timed:0},snapshot:'s'};
 let writes=0;
 const call=async(action,p)=>{if(action==='append'){writes++;assert.equal(p.expectedRevision,0);assert.equal(p.snapshot,'s');r={...r,revision:1,state:p.state};return {saved:true};}return r;};
 const read=()=>readMaintenanceWithDefault(call,'read',{tail:'PS-MBB'},'2026-12-13',()=> 'id');
 assert.equal((await read()).state.baseline.offsetMinutes,0);await read();assert.equal(writes,1);
 const initial={...r,state:null,revision:0};let first=true;
 const racing=async(action,p)=>{if(action==='append')throw Error('MAINTENANCE RECORD CHANGED');if(first){first=false;return initial;}return r;};
 assert.equal((await readMaintenanceWithDefault(racing,'status',{tail:'PS-MBB'},'2026-12-13',()=> 'id')).revision,1);
});
