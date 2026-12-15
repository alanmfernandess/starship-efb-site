// Generates only synthetic test payloads for disposable database integration.
import {createF6WaypointSession} from '../data-card/f6-waypoint-session.js';
import {importF6Routes} from '../supabase/functions/simbrief-uplink/f6-navlog.mjs';
import {DIVERSION_PROFILE} from '../data-card/f6-diversion-connector.js';
const f=(ident,type,stage,altitude_feet,distance,time_leg)=>({ident,type,stage,altitude_feet,distance,time_leg,oat_isa_dev:18,track_true:90,wind_dir:90,wind_spd:0});
const raw={origin:{icao_code:'SBGL'},destination:{icao_code:'SBGR',elevation:2461},alternate:{icao_code:'SBKP',elevation:2170},
  navlog:{fix:[f('DUP','wpt','CRZ',26000,0,0),f('DUP','wpt','CRZ',26000,20,200),f('SBGR','apt','DSC',5000,60,500)]},
  alternate_navlog:{fix:[f('REORI','wpt','CLB',5100,6,111),f('NEXT','wpt','CLB',7900,4,81),f('SBKP','apt','DSC',5000,50,400)]}};
const data={origin:'SBGL',destination:'SBGR',registration:'N123TEST',generatedAt:1800000000,zeroFuelWeightLb:11878,f6Routes:importF6Routes(raw)};
const s=createF6WaypointSession(data,{regime:'MNOP',antiIce:'off',routeOptions:{MAIN:{initialFuelLb:1000}}});
const records=[];
s.setActual('MAIN',2,900);records.push(s.exportArchive());
s.activateDiversion({confirmed:true,profile:DIVERSION_PROFILE,distanceNm:6,timeSeconds:111});records.push(s.exportArchive());
s.setActual('ALTERNATE',0,850.25);records.push(s.exportArchive());
s.setActual('ALTERNATE',0,840.125);records.push(s.exportArchive());
s.setActual('ALTERNATE',0,null);records.push(s.exportArchive());
if(process.argv.includes('--json')){console.log(JSON.stringify({data,records}));process.exit(0);}
console.log('create temp table fixture_archive(rev integer primary key, archive jsonb);');
for(let i=0;i<records.length;i++)console.log("insert into fixture_archive values ("+(i+1)+",$fixture$"+JSON.stringify(records[i])+"$fixture$::jsonb);");
