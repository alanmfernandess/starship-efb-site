import { readFileSync } from "node:fs";
function audit(raw){
 const alts=[0,2000,4000,6000,8000,10000,12000,14000,16000,18000,20000,22000,24000,26000,28000,29000,31000,33000,35000,37000,39000,41000],isas=[-30,-20,-10,0,10,20,30,37],weights=[11000,12000,13000,14500],keys=new Set(),groups=new Set(),points=[];let blanks=0;
 if(raw.tables.length!==16||raw.rpm!==1600)throw Error("inventory");
 for(const t of raw.tables){if(!isas.includes(t.isaDeviationC)||t.weightsLb.length!==2||!t.weightsLb.every(w=>weights.includes(w))||!/^[0-9a-f]{64}$/.test(t.sha256))throw Error("metadata");
 for(const [j,row] of t.rows.entries()){const [h,ioat,oat,a,b]=row;if(row.length!==5||h!==alts[j]||!Number.isFinite(ioat)||!Number.isFinite(oat))throw Error("row");
 for(const [k,v] of [a,b].entries()){if(v===null){blanks++;continue}if(v.length!==4||!v.every(x=>Number.isFinite(x)&&x>0)||v[0]>100||v[1]%2!==0)throw Error("data");const w=t.weightsLb[k],group=`${t.isaDeviationC}/${w}`,key=`${group}/${h}`;if(keys.has(key))throw Error("duplicate");keys.add(key);groups.add(group);
 const H=h*.3048,r=H<=11000?Math.pow(1-.0065*H/288.15,5.25588):Math.pow(1-.0065*11000/288.15,5.25588)*Math.exp(-9.80665*(H-11000)/(287.05287*216.65));const a0=Math.sqrt(1.4*287.05287*288.15),qc=Math.pow(1+.2*Math.pow(v[2]*.514444/a0,2),3.5)-1,m=Math.sqrt(5*(Math.pow(1+qc/r,2/7)-1)),pred=m*Math.sqrt(1.4*287.05287*(oat+273.15))/.514444;
 points.push({key,table:t.table,iasKt:v[2],tasKt:v[3],predictedTasKt:+pred.toFixed(1),residualKt:+(v[3]-pred).toFixed(1)});
 }}}
 if(points.length!==628||groups.size!==32||blanks!==8)throw Error("count");
 for(const i of isas)for(const w of weights)if(!groups.has(`${i}/${w}`))throw Error("missing group");
 return {points,groups:groups.size,blanks,outliers:points.filter(p=>Math.abs(p.residualKt)>8).sort((a,b)=>Math.abs(b.residualKt)-Math.abs(a.residualKt))};
}
const a = audit(JSON.parse(readFileSync(new URL("./rcp-raw.json", import.meta.url), "utf8")));
console.log(JSON.stringify({points:a.points.length,groups:a.groups,blanks:a.blanks,outliers:a.outliers},null,2));
