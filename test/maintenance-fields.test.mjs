import test from 'node:test';
import assert from 'node:assert/strict';
import {normalizeEntry,completeEntry,finalizeEntry} from '../data-card/field-entry.js';
test('maintenance duration supports accumulated hours but rejects invalid minutes and symbols',()=>{
 assert.equal(finalizeEntry('duration','12530'),'125:30');
 assert.equal(finalizeEntry('duration','0'),'0:00');
 assert.equal(finalizeEntry('duration','100:00'),'100:00');
 assert.equal(finalizeEntry('duration','9999999:59'),'9999999:59');
 for(const x of ['12:60','-12:30','12.5','1:2','10099','1000000000','12345678:00'])assert.equal(finalizeEntry('duration',x),null,x);
 assert.equal(normalizeEntry('duration','1:6'),null);
 assert.equal(completeEntry('duration','10099'),false);
 assert.equal(normalizeEntry('time','2400'),null);
});
test('historical date mask verifies Gregorian calendar and rejects future dates',()=>{
 assert.equal(normalizeEntry('history-date','20241'),'2024-1');
 assert.equal(normalizeEntry('history-date','20240229'),'2024-02-29');
 assert.equal(finalizeEntry('history-date','20240229'),'2024-02-29');
 for(const x of ['20230229','20240230','20241301','20240001','20240100','00000101','99991231','2024/02/29','2024-02-2'])assert.equal(finalizeEntry('history-date',x),null,x);
 assert.equal(finalizeEntry('history-date',''),'');
});
test('nominal maintenance hours are unsigned bounded integers',()=>{
 assert.equal(finalizeEntry('maintenance-hours','000100'),'100');
 for(const x of ['-100','100.5','1e3','100x','10000000'])assert.equal(finalizeEntry('maintenance-hours',x),null,x);
 assert.equal(finalizeEntry('maintenance-hours',''),'');
});
