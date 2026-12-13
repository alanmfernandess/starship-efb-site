import json, pathlib, hashlib, math, collections
p=pathlib.Path(__file__).parent
files=list(p.parent.glob('*.png'))
def source(t):
    f=next(x for x in files if t in x.name)
    return {'filename':f.name,'sha256':hashlib.sha256(f.read_bytes()).hexdigest()}
rows=[]; tables=[]; missing=[]; table=None
for line in (p/'tables.txt').read_text().splitlines():
    if line.startswith('#'): continue
    if line.startswith('@'):
        n,isa,w1,w2,t=line[1:].split(); table={'id':int(n),'isa_delta_c':int(isa),'weights_lb':[int(w1),int(w2)],'source':source(t),'row_count':0,'points':0};tables.append(table);continue
    a,io,oa,*v=line.split(); assert len(v)==10
    table['row_count']+=1
    for w,vs in zip(table['weights_lb'],[v[:5],v[5:]]):
        base=dict(table=table['id'],isa_delta_c=table['isa_delta_c'],weight_lb=w,pressure_alt_ft=int(a),ioat_c=int(io),oat_c=int(oa))
        if vs==['-']*5: missing.append(base);continue
        tq,ff,fft,ias,tas=map(int,vs)
        rows.append(dict(base,torque_pct_per_engine=tq,fuel_flow_lb_hr_per_engine=ff,fuel_flow_lb_hr_total=fft,ias_kt=ias,tas_kt=tas));table['points']+=1
assert len(rows)==628 and len(missing)==8 and len(tables)==16
assert len({(r['isa_delta_c'],r['weight_lb'],r['pressure_alt_ft']) for r in rows})==628
# IAS used as a CAS proxy, solely for diagnostic screening.
def tas_proxy(ias,alt,oat):
    g=9.80665;R=287.05287;gamma=1.4;T0=288.15;p0=101325;L=.0065;h=alt*.3048
    p11=p0*(1-L*11000/T0)**(g/(R*L))
    P=p0*(1-L*h/T0)**(g/(R*L)) if h<=11000 else p11*math.exp(-g*(h-11000)/(R*216.65))
    a0=math.sqrt(gamma*R*T0); V=ias*1852/3600
    qc=p0*((1+(gamma-1)/2*(V/a0)**2)**(gamma/(gamma-1))-1)
    M=math.sqrt(2/(gamma-1)*((1+qc/P)**((gamma-1)/gamma)-1))
    return M*math.sqrt(gamma*R*(oat+273.15))*3600/1852
flags=[]
for r in rows:
    reasons=[]; d=r['tas_kt']-tas_proxy(r['ias_kt'],r['pressure_alt_ft'],r['oat_c'])
    if abs(d)>8: reasons.append('IAS_AS_CAS_TAS_RESIDUAL_GT_8_KT')
    if r['fuel_flow_lb_hr_total']!=2*r['fuel_flow_lb_hr_per_engine']: reasons.append('FUEL_FLOW_TOTAL_MISMATCH')
    if r['isa_delta_c']==-30 and r['pressure_alt_ft']==33000: reasons.append('ABRUPT_COLD_ENDPOINT_CHANGE')
    if (r['table'],r['weight_lb'],r['pressure_alt_ft']) in [(8,11000,12000),(15,13000,4000)]: reasons.append('CROSS_WEIGHT_SPEED_PATTERN_REVIEW')
    if reasons: flags.append({**{k:r[k] for k in ['table','isa_delta_c','weight_lb','pressure_alt_ft','ias_kt','tas_kt']},'tas_residual_kt':round(d,2),'reasons':reasons})
manifest={'status':'prototype_only_not_qualified_for_runtime','rpm':1600,'fuel':'Jet A','tables':tables,'points':rows,'blank_groups':missing,'complementary_charts':[{'type':'speed_at_rcp','weight_lb':12500,'isa_delta_c':[-30,0,37],'source':source('20.31.12')},{'type':'range_profile_rcp','ramp_weight_lb':15010,'isa_delta_c':0,'wind_kt':0,'fuel_loads_lb':[1500,2000,2500,3000,3752],'example':{'pressure_alt_ft':29000,'fuel_lb':3200,'range_nm':1055},'source':source('20.32.36')}],'notes':{'anti_ice_torque_relative_change_approx':-.20,'anti_ice_tas_change_kt_approx':-35,'anti_ice_fuel_flow_relative_change_approx':-.10,'normal_ice_additional_tas_change_kt_approx':-40},'screening':{'method':'ISA pressure at pressure altitude, actual tabulated OAT, IAS used as approximate CAS; 8 kt provisional screening threshold, not acceptance criterion','flags':flags}}
manifest['transcription_review']={'scope':'manual review of source tables; two IOAT corrections verified in image crops; not independently audited','corrections':[{'table':3,'pressure_alt_ft':24000,'field':'ioat_c','before':-41,'after':-40},{'table':13,'pressure_alt_ft':22000,'field':'ioat_c','before':12,'after':11}]}
(p/'rcp-raw.json').write_text(json.dumps(manifest,indent=2,ensure_ascii=False)+'\n')
print('tables',len(tables),'rows',len(rows),'missing',len(missing),'flags',len(flags))
for f in flags: print(f)
print('fuel mismatches',sum(r['fuel_flow_lb_hr_total']!=2*r['fuel_flow_lb_hr_per_engine'] for r in rows))
print([(t['id'],t['points']) for t in tables])
