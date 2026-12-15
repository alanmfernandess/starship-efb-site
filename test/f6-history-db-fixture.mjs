// Synthetic history fixture; no live flight or credential data.
import {execFileSync} from 'node:child_process';
import {restoreF6WaypointSession} from '../data-card/f6-waypoint-session.js';
const {records}=JSON.parse(execFileSync(process.execPath,['test/f6-waypoint-db-fixture.mjs','--json'],{encoding:'utf8'}));
const s=restoreF6WaypointSession(records.at(-1));
s.setActual('MAIN',0,1000);records.push(s.exportArchive());
s.setActual('MAIN',1,950);records.push(s.exportArchive());
s.setActual('MAIN',0,1010);records.push(s.exportArchive());
s.setActual('MAIN',1,null);records.push(s.exportArchive());
console.log('create temp table fixture_archive(rev integer primary key, archive jsonb);');
for(let i=0;i<records.length;i++)console.log("insert into fixture_archive values ("+(i+1)+",$fixture$"+JSON.stringify(records[i])+"$fixture$::jsonb);");
