import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import raw from '../../supabase/functions/simbrief-uplink/rcp-raw.json' with {type:'json'};
import browserData from '../../data-card/rcp-calibration-data.js';
import {createRcpPrototype as browser} from '../../data-card/rcp-calibration-model.js';
import {createRcpPrototype as server} from '../../supabase/functions/simbrief-uplink/rcp-model.mjs';
test('browser RCP copy is identical to canonical model and chart coordinates',()=>{
 const read=p=>readFileSync(new URL(p,import.meta.url),'utf8');
 assert.equal(read('../../data-card/rcp-calibration-model.js'),read('../../supabase/functions/simbrief-uplink/rcp-model.mjs'));
 assert.equal(browserData.points.length,raw.points.length);
 for(let i=0;i<raw.points.length;i++)for(const k of Object.keys(browserData.points[i]))assert.equal(browserData.points[i][k],raw.points[i][k]);
 assert.deepEqual(browserData.screening.flags,raw.screening.flags.map(({isa_delta_c,weight_lb,pressure_alt_ft})=>({isa_delta_c,weight_lb,pressure_alt_ft})));
 assert.deepEqual(browser(browserData)({pressure_alt_ft:29000,weight_lb:13000,isa_delta_c:0}),server(raw)({pressure_alt_ft:29000,weight_lb:13000,isa_delta_c:0}));
});
