import { LEGACY_BASIS, LEGACY_PROFILE, RCP_APPROVED, factorScope, classifySample, checkNewSample, scopedSamples, factorFor } from './f6-regime-contract.mjs';
export function testF6RegimeContract() {
  const cases=[];
  const assert=(x)=>{if(!x)throw new Error('assertion failed');};
  const test=(name,fn)=>{try{fn();cases.push({name,pass:true});}catch(e){cases.push({name,pass:false,error:String(e)});}};
  const book='test-book-a',tail='NTEST',flight='123/KAAA/KBBB/NTEST';
  const scope={book,tail,regime:'MNOP'};
  const legacy={tail,flight,basis:LEGACY_BASIS,profile:LEGACY_PROFILE,stable:true,rpm:1600};
  const confirmed={...legacy,regime:'MNOP',regimeEvidence:'MANUAL_STABLE_INTERVAL'};
  const check=sample=>checkNewSample({tail,flight,sample});
  test('RCP gate remains false',()=>assert(RCP_APPROVED===false));
  test('legacy is not retrospectively confirmed',()=>assert(classifySample(legacy)==='LEGACY_MNOP'));
  test('unknown basis is unclassified',()=>assert(classifySample({...legacy,basis:'UNKNOWN'})==='UNCLASSIFIED'));
  test('foreign profile is unclassified',()=>assert(classifySample({...legacy,profile:'OTHER'})==='UNCLASSIFIED'));
  test('explicit RCP cannot pass as legacy',()=>assert(classifySample({...legacy,regime:'RCP'})==='UNCLASSIFIED'));
  test('null regime cannot pass as missing',()=>assert(classifySample({...legacy,regime:null})==='UNCLASSIFIED'));
  test('explicit stable MNOP evidence',()=>assert(classifySample(confirmed)==='CONFIRMED_MNOP'&&check(confirmed)===null));
  test('F2 selection is not evidence',()=>assert(check({...confirmed,regimeEvidence:'F2_SELECTION'})!==null));
  test('new legacy-shaped sample requires evidence',()=>assert(check(legacy)!==null));
  test('new RCP locked',()=>assert(check({...confirmed,regime:'RCP'})==='RCP NOT QUALIFIED'));
  test('unstable interval rejected',()=>assert(check({...confirmed,stable:false})!==null));
  test('incorrect RPM rejected',()=>assert(check({...confirmed,rpm:1800})!==null));
  test('wrong sample tail rejected',()=>assert(check({...confirmed,tail:'NOTHER'})==='INVALID FLIGHT SCOPE'));
  test('wrong sample flight rejected',()=>assert(check({...confirmed,flight:'456/KAAA/KBBB/NTEST'})==='INVALID FLIGHT SCOPE'));
  test('flight ID tail conflict rejected',()=>assert(checkNewSample({tail,flight:'123/KAAA/KBBB/NOTHER',sample:{...confirmed,flight:'123/KAAA/KBBB/NOTHER'}})!==null));
  test('three-part factor scope differs across regimes',()=>assert(factorScope(scope)!==factorScope({...scope,regime:'RCP'})));
  test('scope differs across books and tails',()=>assert(factorScope(scope)!==factorScope({...scope,book:'test-book-b'})&&factorScope(scope)!==factorScope({...scope,tail:'NOTHER'})));
  test('unknown regime rejected',()=>{let failed=false;try{factorScope({...scope,regime:'OTHER'});}catch{failed=true;}assert(failed);});
  const rows=[{book,tail,sample:legacy},{book,tail,sample:confirmed},{book,tail,sample:{...confirmed,regime:'RCP'}},{book:'test-book-b',tail,sample:confirmed},{book,tail:'NOTHER',sample:confirmed},{book,tail,sample:{...legacy,tail:'NOTHER'}},{book,tail,sample:{...legacy,flight:'123/KAAA/KBBB/NOTHER'}}];
  test('MNOP scope preserves legacy and confirmed, excludes foreign rows',()=>assert(scopedSamples(rows,scope).length===2));
  test('RCP population remains empty',()=>assert(scopedSamples(rows,{...scope,regime:'RCP'}).length===0));
  const registry=new Map([[factorScope(scope),{factor:2.5,revision:42}],[factorScope({...scope,regime:'RCP'}),{factor:3,revision:43}]]);
  test('MNOP factor and revision preserved',()=>assert(factorFor(registry,scope).factor===2.5&&factorFor(registry,scope).revision===42));
  test('RCP never borrows MNOP factor or exposes stored value',()=>assert(factorFor(registry,{...scope,regime:'RCP'}).factor===null));
  test('foreign book and aircraft get independent defaults',()=>assert(factorFor(registry,{...scope,book:'test-book-b'}).factor===0&&factorFor(registry,{...scope,tail:'NOTHER'}).revision===0));
  test('invalid factor state rejected',()=>{let failed=false;try{factorFor(new Map([[factorScope(scope),{factor:6,revision:42}]]),scope);}catch{failed=true;}assert(failed);});
  return cases;
}
if (typeof process !== 'undefined' && process.argv[1] && import.meta.url.endsWith('/f6-regime-contract.test.mjs')) {
  const cases=testF6RegimeContract();console.log(JSON.stringify(cases,null,2));if(cases.some(x=>!x.pass))process.exitCode=1;
}
