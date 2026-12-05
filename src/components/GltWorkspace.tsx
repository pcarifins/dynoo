import {useEffect,useRef} from 'react';
import {autoAllocate} from '../services/db';
import { ClipboardCheck, Clock, AlertTriangle, Plus } from 'lucide-react';
import type { JobOrder, Workstation } from '../types';
import { LiveElapsed } from './ProcessTiming';

export function GltWorkspace({station, stations, jobs, uid, ready, busy, locked, onStation, onReceive, onRun, onDetail}:{
  station:Workstation; stations:Workstation[]; jobs:JobOrder[]; uid:string;
  ready:boolean; busy:boolean; locked:boolean;
  onStation:(station:Workstation)=>void; onReceive:()=>void;
  onRun:(job:JobOrder)=>void; onDetail:(job:JobOrder)=>void;
}){
  const authorized=stations.some(s=>s.code===station.code);
  const scope=jobs.filter(j=>station.compatibleGroups.includes(j.group)&&j.gltStatus!=='Not Applicable');
  const queue=scope.filter(j=>j.status==='In GLT'&&!j.activeTest).sort((a,b)=>a.queueOrder-b.queueOrder||(Date.parse(a.receiveDate)||0)-(Date.parse(b.receiveDate)||0));
  const active=scope.filter(j=>j.activeTest?.stationCode===station.code&&j.activeTest.testType==='GLT');
  const mri=scope.filter(j=>['MRI Review','Retest Review'].includes(j.status)&&j.gltStatus==='NG');
  const attempted=useRef(new Set<string>());
  useEffect(()=>{if(!authorized||!ready||busy)return;const next=scope.find(j=>j.status==='In Performance'&&j.gltStatus==='GOOD'&&j.productId&&!j.assignedStationCode&&!attempted.current.has(j.id+':'+j.workflowVersion));if(next){attempted.current.add(next.id+':'+next.workflowVersion);void autoAllocate(next.id).catch(cause=>console.warn('Auto allocation pending',cause));}},[authorized,ready,busy,jobs,station.code]);
  const canStart=authorized&&ready&&!busy&&station.status!=='Maintenance'&&!active.length&&!station.activeJoId;
  return <section aria-label="GLT workspace" className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><p className="text-xs font-semibold uppercase tracking-wider text-emerald-700">GLT Inspection Gate</p>
        <h1 className="text-2xl font-bold">{authorized?station.name:'Station unavailable'} — {authorized?station.code:'—'}</h1>
        <p className="text-sm text-slate-500">Receive · Inspect · Submit</p></div>
      <div className="flex flex-wrap items-center gap-3">
        {stations.length>1&&<label className="text-sm">Authorized workstation<select className="block rounded-lg border p-2" value={station.code} disabled={locked||busy||!ready} onChange={e=>{const next=stations.find(s=>s.code===e.target.value);if(next)onStation(next);}}>{stations.map(s=><option key={s.code} value={s.code}>{s.code} — {s.name}</option>)}</select></label>}
        <button type="button" className="flex items-center gap-2 rounded-lg bg-emerald-700 px-4 py-3 text-sm font-semibold text-white disabled:opacity-40" disabled={!authorized||!ready} onClick={onReceive}><Plus className="h-4 w-4"/>Receive JO</button>
      </div>
    </header>
    <div className="grid grid-cols-3 gap-2">
      {[{label:'Waiting',value:queue.length,color:'text-amber-700',icon:Clock},{label:'Active Testing',value:active.length,color:'text-blue-700',icon:ClipboardCheck},{label:'MRI-A',value:mri.length,color:'text-red-700',icon:AlertTriangle}].map(k=><div key={k.label} className="rounded-xl border border-slate-200 bg-white p-3"><div className="flex items-center gap-1.5 text-xs text-slate-600"><k.icon className="h-4 w-4 shrink-0"/>{k.label}</div><p className={'mt-1 text-2xl font-bold tabular-nums '+k.color}>{k.value}</p></div>)}
    </div>
    <section aria-label="Active GLT" className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <h2 className="font-bold">Active GLT</h2>
      {!active.length&&<p className="text-sm text-slate-500">No active inspection at this workstation.</p>}
      {active.map(j=><div key={j.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-blue-200 bg-blue-50 p-3">
        <div><b>{j.joNumber}</b><p className="text-sm">{j.model} · {j.componentName}</p>{j.retest&&<p className="text-xs font-semibold text-amber-700">Reinspection</p>}</div>
        <div className="text-blue-800"><p className="text-xs">Process elapsed</p><strong className="text-2xl tabular-nums"><LiveElapsed since={j.activeTest?.startedAt} pending={j.pendingTiming}/></strong></div>
        <button type="button" disabled={!authorized||!ready||busy||station.status==='Maintenance'||j.activeTest?.operatorUid!==uid} onClick={()=>onRun(j)} className="rounded-lg bg-[#142e50] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">Continue testing</button>
      </div>)}
    </section>
    <section aria-label="Waiting queue" className="rounded-xl border border-slate-200 bg-white p-4 space-y-3">
      <h2 className="font-bold">Current Queue</h2><p className="text-xs text-slate-500">{scope.filter(j=>j.status==='In Performance'&&j.gltStatus==='GOOD'&&!j.assignedStationCode).length} GLT GOOD awaiting compatible room / exception review</p>
      {!queue.length&&<p className="text-sm text-slate-500">No job orders waiting for GLT.</p>}
      {queue.map(j=><div key={j.id} className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 p-3">
        <div><b>{j.joNumber}</b><p className="text-sm">{j.model} · {j.componentName}</p><p className="text-xs text-slate-600">{j.priority}{j.retest?' · Reinspection':''}</p></div>
        <div className="text-amber-800"><p className="text-xs">{j.retest?'Since retest approval':'Waiting since receipt'}</p><strong className="tabular-nums"><LiveElapsed since={j.retest?.authorizedAt??j.receivedAt} pending={j.pendingTiming}/></strong></div>
        <button type="button" disabled={!canStart||!!j.pendingTiming} onClick={()=>onRun(j)} className="rounded-lg bg-[#142e50] px-4 py-3 text-sm font-semibold text-white disabled:opacity-40">Start GLT</button>
      </div>)}
    </section>
    <section aria-label="MRI-A review" className="rounded-xl border border-slate-200 bg-white p-4 space-y-2">
      <h2 className="font-bold">MRI-A · Awaiting review</h2>
      {!mri.length&&<p className="text-sm text-slate-500">No GLT NG orders awaiting review.</p>}
      {mri.map(j=><div key={j.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-red-200 p-3">
        <div><b>{j.joNumber}</b><p className="text-sm">{j.model} · {j.componentName}</p></div>
        <button type="button" className="rounded border px-3 py-2 text-sm" onClick={()=>onDetail(j)}>View MRI / JO detail</button>
      </div>)}
    </section>
  </section>;
}
