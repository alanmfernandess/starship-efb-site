import assert from 'node:assert/strict';
import test from 'node:test';
import { isOperationalEvent, validLogbookReport, operationalEventRecord, mergeLogbookReports, eventFlightValid } from '../data-card/logbook-model.js';
import { aircraftSummary } from '../data-card/aircraft-log.js';
const f={"id":"1796958000/CYBD/CYVR/N2000","tail":"N2000","route":"CYBD / CYVR"}, fields={"eventCategory":"WEATHER","phase":"CRUISE","date":"2026-12-11","time":"00:10","symptom":" Moderate turbulence ","action":"Reduced speed"}, key="12345678-1234-1234-1234-123456789abc";
const event=operationalEventRecord(f,fields,key);
const failure={...f,key:'22345678-1234-1234-1234-123456789abc',failure:'GENERATOR',phase:'CRUISE',date:'2026-12-11',time:'00:10',status:'OPEN'};
test('valid operational event retains flight, registration and existing sync envelope',()=>{assert.ok(validLogbookReport(event));assert.ok(isOperationalEvent(event));assert.equal(event.tail,f.tail);assert.equal(event.id,f.id);assert.equal(event.symptom,'Moderate turbulence');assert.equal(event.status,'RESOLVED');});
test('legacy failure remains valid and distinct',()=>{assert.ok(validLogbookReport(failure));assert.ok(!isOperationalEvent(failure));});
for(const bad of [{date:'2026-02-30'},{time:'24:00'},{eventCategory:'UNKNOWN'},{phase:'UNKNOWN'},{symptom:'  '},{symptom:'x'.repeat(241)},{action:'x'.repeat(241)}])
  test('invalid operational entry '+Object.keys(bad)[0],()=>assert.throws(()=>operationalEventRecord(f,{...fields,...bad},key)));
test('reject mismatched tail',()=>assert.ok(!eventFlightValid({...f,tail:'N2001'})));
test('postflight phase supported',()=>assert.ok(validLogbookReport(operationalEventRecord(f,{...fields,phase:'POSTFLIGHT'},key))));
test('sync merge preserves type and avoids duplicate entries',()=>{const rows=mergeLogbookReports([failure,event],[event]);assert.equal(rows.length,2);assert.ok(isOperationalEvent(rows.find(x=>x.key===key)));});
test('operational entries do not inflate fault counts',()=>{const summary=aircraftSummary(f.tail,[],[failure,event]);assert.equal(summary.reports,1);assert.equal(summary.open,1);assert.equal(summary.events,1);});
test('event count is isolated by tail',()=>{assert.equal(aircraftSummary('N2001',[],[event]).events,0);});
test('event cannot become open failure',()=>assert.ok(!validLogbookReport({...event,status:'OPEN'})));
