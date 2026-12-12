import {readFileSync} from "node:fs";
function verify(raw,audit){
 let fields=0,ff=0,blanks=0;const flags=new Set();
 if(audit.tables.length!==raw.tables.length)throw Error("table count");
 if(new Set(raw.tables.map(t=>t.sha256)).size!==audit.sourceHashesVerified.length||!raw.tables.every(t=>audit.sourceHashesVerified.includes(t.sha256)))throw Error("hash inventory");
 for(const [i,t] of raw.tables.entries()){
 const a=audit.tables[i];if(a.table!==t.table||JSON.stringify(a.weightsLb)!==JSON.stringify(t.weightsLb)||a.rows.length!==t.rows.length)throw Error("metadata");
 for(const [j,r] of t.rows.entries()){
 const [h,ioat,oat,p1,p2]=r;if(a.pressureAltitudeFt[j]!==h)throw Error("altitude");
 const expected=[ioat,oat,...(p1?[p1[0],p1[2],p1[3]]:[null,null,null]),...(p2?[p2[0],p2[2],p2[3]]:[null,null,null])];
 if(a.rows[j].length!==8)throw Error("column count");for(const [k,x] of expected.entries()){if(x!==a.rows[j][k])throw Error(`mismatch table ${i+1}, altitude ${h}, column ${k}`);if(x!==null)fields++}
 for(const [k,p] of [p1,p2].entries()){const v=a.fuelFlowPerEngineLbHr[k][j];if(p===null){if(v!==null)throw Error("blank mismatch");blanks++;continue;}if(!Number.isFinite(v)||v*2!==p[1])throw Error("fuel mismatch");ff++}
 }}
 if(fields!==2520||ff!==628||blanks!==8)throw Error("count mismatch");
 return {fields,ff,blanks,differences:0};
}
const read=name=>JSON.parse(readFileSync(new URL(name,import.meta.url),"utf8"));
console.log(verify(read("./rcp-raw.json"),read("./rcp-second-reading.json")));
