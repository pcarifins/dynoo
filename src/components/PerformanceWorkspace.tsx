import { Gauge, Clock, AlertTriangle, Plus } from 'lucide-react';
import type { JobOrder, Workstation } from '../types';
import {stationQueue} from '../services/queue';
import { LiveElapsed } from './ProcessTiming';

export function PerformanceWorkspace({station, stations, jobs, uid, ready, busy, locked, onStation, onReceive, onReceiveRetest, onRun, onDetail}:{
  station:Workstation; stations:Workstation[]; jobs:JobOrder[]; uid:string;
  ready:boolean; busy:boolean; locked:boolean;
  onStation:(station:Workstation)=>void; onReceive?:()=>void; onReceiveRetest?:()=>void;
  onRun:(job:JobOrder)=>void; onDetail:(job:JobOrder)=>void;
}){
  const authorized=stations.some(s=>s.code===station.code);
  const scope=jobs.filter(j=>j.assignedStationCode===station.code&&
    (j.route==='Direct Cylinder'?station.code==='TB-CYL':(j.gltStatus==='GOOD'||j.route==='Performance Only')&&station.compatibleGroups.includes(j.group)));
  const active=scope.filter(j=>j.activeTest?.stationCode===station.code&&j.activeTest.testType==='Performance');
  const queue=stationQueue(scope,station.code);
  const mri=scope.filter(j=>['Retest Review','MRI Review'].includes(j.status)&&j.performanceStatus==='NG');
  const canStart=authorized&&ready&&!busy&&station.status!=='Maintenance'&&!active.length&&!station.activeJoId;
  return <section aria-label="Performance workspace" className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-blue-700">Performance Testing · My Workbench</p>
        <h1 className="text-2xl font-bold">{authorized?station.name:'Station unavailable'} — {authorized?station.code:'—'}</h1>
        </div>
      <div className="flex flex-wrap items-center gap-3">
        {authorized&&<span className={'rounded border px-2 py-1 text-xs '+(station.status==='Maintenance'?'bg-amber-50 text-amber-800':active.length?'bg-blue-50 text-blue-800':'bg-slate-50 text-slate-700')}>{station.status==='Maintenance'?'Maintenance':active.length?'Testing':'No active test'}</span>}
        {stations.length>1&&<label className="text-sm">Authorized workstation<select className="block rounded-lg border p-2" value={station.code} disabled={locked||busy||!ready} onChange={e=>{const next=stations.find(s=>s.code===e.target.value);if(next)onStation(next);}}>{stations.map(s=><option key={s.code} value={s.code}>{s.code} — {s.name}</option>)}</select></label>}
        {onReceiveRetest&&<button type="button" disabled={!authorized||!ready||station.status==='Maintenance'} onClick={onReceiveRetest} className="rounded-lg border border-blue-700 px-4 py-3 text-sm font-semibold text-blue-800 disabled:opacity-40">+ Receive Retest</button>}
        {onReceive&&station.code==='TB-CYL'&&<button type="button" disabled={!authorized||!ready} onClick={onReceive} className="flex items-center gap-2 rounded-lg bg-blue-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40"><Plus className="h-4 w-4"/>Receive JO</button>}
      </div>
    </header>
    <div className="grid grid-cols-3 gap-2">
      {[{label:'Assigned Queue',value:queue.length,color:'text-amber-700',icon:Clock},{label:'Active Test',value:active.length,color:'text-blue-700',icon:Gauge},{label:'MRI-B',value:mri.length,color:'text-red-700',icon:AlertTriangle}].map(k=><div key={k.label} className="rounded-xl border border-slate-200 bg-white p-3"><div className="flex items-center gap-1.5 text-xs text-slate-600"><k.icon className="h-4 w-4 shrink-0"/>{k.label}</div><p className={'mt-1 text-2xl font-bold tabular-nums '+k.color}>{k.value}</p></div>)}
    </div>
    <section aria-label="Active performance test" className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <h2 className="font-bold">Active Performance Test</h2>
      {!active.length&&<p className="text-sm text-slate-500">No active test at this workstation.</p>}
      {active.map(j=><div key={j.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
        <div><b>{j.joNumber}</b><p className="text-sm">{j.model} · {j.componentName}</p>{j.retest&&<p className="text-xs font-semibold text-amber-700">Retest</p>}</div>
        <div className="text-blue-800"><p className="text-xs">Process elapsed</p><strong className="text-2xl tabular-nums"><LiveElapsed since={j.activeTest?.startedAt} pending={j.pendingTiming}/></strong></div>
        <button type="button" disabled={!authorized||!ready||busy||station.status==='Maintenance'||j.activeTest?.operatorUid!==uid} onClick={()=>onRun(j)} className="rounded-lg bg-[#142e50] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">{(j.retest||j.inspectionPurpose==='Independent Retest')?'Continue Retest':'Continue testing'}</button>
      </div>)}
    </section>
    <section aria-label="Assigned queue" className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <h2 className="font-bold">My Workbench Queue</h2>
      {!queue.length&&<p className="text-sm text-slate-500">No assigned job orders waiting for testing.</p>}
      {queue.map(j=><div key={j.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
        <div><b>{j.joNumber}</b><p className="text-sm">{j.model} · {j.componentName}</p><p className="text-xs text-slate-600">Queue #{queue.findIndex(row=>row.id===j.id)+1} · {j.priority}{j.retest?' · Retest approved':''}</p></div>
        <div className="text-amber-800"><p className="text-xs">{j.retest?'Since retest approval':j.gltStatus==='Not Applicable'?'Waiting since receipt':'Waiting since GLT GOOD'}</p><strong className="tabular-nums"><LiveElapsed since={j.retest?.authorizedAt??(j.gltStatus==='Not Applicable'?j.receivedAt:j.gltGoodAt)} pending={j.pendingTiming}/></strong></div>
        <button type="button" disabled={!canStart||!!j.pendingTiming} onClick={()=>onRun(j)} className="rounded-lg bg-[#142e50] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">{(j.retest||j.inspectionPurpose==='Independent Retest')?'Start Retest':'Start Testing'}</button>
      </div>)}
    </section>
    <section aria-label="MRI-B review" className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
      <h2 className="font-bold">MRI-B · Awaiting review</h2>
      {!mri.length&&<p className="text-sm text-slate-500">No performance NG orders awaiting review.</p>}
      {mri.map(j=><div key={j.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 p-3">
        <div><b>{j.joNumber}</b><p className="text-sm">{j.model} · {j.componentName}</p></div>
        <div className="flex flex-wrap gap-2 items-center"><span className="rounded bg-amber-50 px-2 py-1 text-xs font-medium text-amber-800">Retest pending SPV</span><button type="button" className="rounded border px-3 py-2 text-sm" onClick={()=>onDetail(j)}>JO Detail</button></div>
      </div>)}
    </section>
  </section>;
}
