import test from 'node:test';
import assert from 'node:assert/strict';
import {maintenanceCatalog} from '../data-card/maintenance-catalog.js';
import {nextMilestone,hourlyStatus,addMonths,calendarStatus,totalMinutes,schedule,inspectionChecklist,completeMilestones,calendarItems,validateConcurrent,maintenanceAttention} from '../data-card/maintenance-model.js';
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
