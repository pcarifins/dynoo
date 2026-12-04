import {useEffect,useState} from 'react';
import type {JobOrder,Workstation} from '../types';
import {LiveElapsed,useServerNow} from './ProcessTiming';
import {getFirebase} from '../services/firebase';
import {emptyKpiFeed,subscribeKpiFeeds} from '../services/kpiFeeds';
import {calculateKpis,witaDay,witaRange} from '../services/kpi';
import type {OrderScope} from '../services/operationalQueries';

const groups=[
  {title:'GLT Inspection Gates',codes:['GLT-E','GLT-PT']},
  {title:'Engine Test Stations',codes:['D1','D2','D3','TB-CYL']},
  {title:'Power Train & Bench Stations',codes:['TB1','TB2','TB3','MB']},
];
export function SupervisorWorkspace({scope,jobs,stations,ready,onControl,onPipeline,onCapacity,onDetail}:{
  scope:OrderScope;jobs:JobOrder[];stations:Workstation[];ready:boolean;
  onControl:(tab:'DISPATCH'|'RETEST'|'SLA')=>void;onPipeline:()=>void;onCapacity:()=>void;onDetail:(job:JobOrder)=>void;
}){
  const now=useServerNow();
  const day=now===undefined?undefined:witaDay(now);
  const [daily,setDaily]=useState<{day:string;feed:typeof emptyKpiFeed}>();
  useEffect(()=>{
    setDaily(undefined);
    if(!day||!ready)return;
    return subscribeKpiFeeds(getFirebase().db,witaRange(day,day),feed=>setDaily({day,feed}),scope);
  },[scope,day,ready]);
  const feed=daily?.day===day?daily?.feed:undefined;
  const report=ready&&day&&feed&&!feed.loading&&!feed.error&&!feed.cached&&!feed.pending&&!feed.truncated.length
    ?calculateKpis({scope,...feed.data,active:jobs,related:[],stations,range:witaRange(day,day),now,filters:{group:'',product:'',model:''},grain:'day',dimension:'group'}):undefined;
  const active=jobs.filter(j=>j.status!=='Done');
  const waiting=active.filter(j=>!j.activeTest&&['In GLT','In Performance'].includes(j.status));
  const unassigned=waiting.filter(j=>j.status==='In Performance'&&!j.assignedStationCode&&(j.gltStatus==='GOOD'||j.route==='Direct Cylinder'));
  const review=active.filter(j=>['MRI Review','Retest Review'].includes(j.status));
  return <section aria-label="Supervisor workspace" className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3"><div><p className="text-xs uppercase tracking-wide font-semibold text-blue-700">Command & Governance · SPV</p><h1 className="text-2xl font-bold">Realtime Operations Dashboard</h1><p className="text-sm text-slate-600">{day??'Waiting for server clock'} · WITA · {ready?'Confirmed workspace':'Awaiting confirmed data'}</p></div>
      <button type="button" className="rounded-lg bg-[#142e50] px-4 py-2 text-white text-sm" onClick={onCapacity}>Live Capacity / Fullscreen</button></header>
    <div className="grid grid-cols-2 lg:grid-cols-4 gap-2">
      {[{label:'Received today',n:report?.received,color:'text-slate-900'},{label:'Waiting JO',n:ready?waiting.length:undefined,color:'text-amber-700'},{label:'Active testing',n:ready?active.filter(j=>!!j.activeTest).length:undefined,color:'text-blue-700'},{label:'Final GOOD today',n:report?.completed,color:'text-emerald-700'}].map(k=><div key={k.label} className="rounded-xl border border-slate-200 bg-white p-3"><p className="text-xs text-slate-600">{k.label}</p><p className={'text-2xl font-bold tabular-nums '+k.color}>{k.n??'—'}</p></div>)}
    </div>
    {!report&&<p className="text-xs text-slate-500">Daily totals unavailable until reporting data and server clock are confirmed.</p>}
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-3" aria-label="Workstation monitoring">
      <h2 className="font-bold">Workstation Monitoring</h2>
      {groups.map(g=><div key={g.title}><h3 className="text-xs font-semibold uppercase tracking-wide text-slate-600 mb-2">{g.title}</h3><div className="grid grid-cols-2 md:grid-cols-4 gap-2">
        {g.codes.map(code=>{
          const station=stations.find(s=>s.code===code);
          const running=active.filter(j=>j.activeTest?.stationCode===code);
          const queue=waiting.filter(j=>code.startsWith('GLT')?j.status==='In GLT'&&!!station?.compatibleGroups.includes(j.group):j.status==='In Performance'&&j.assignedStationCode===code);
          const status=!ready?'Unconfirmed':!station?'Unavailable':running.length?'Testing':station.status==='Maintenance'?'Maintenance':queue.length?'Waiting':station.status==='Idle'&&!station.activeJoId?'Available':'Unconfirmed';
          const tone=status==='Testing'?'text-blue-700':status==='Waiting'||status==='Maintenance'?'text-amber-700':'text-slate-600';
          const job=running[0];
          return <article key={code} aria-label={code} className="min-w-0 rounded-lg border border-slate-200 p-3 space-y-1">
            <p className="font-bold">{code}</p><p className={'text-xs font-semibold '+tone}>{status}</p>
            {ready&&job&&<><button className="break-all text-left text-sm font-semibold underline" type="button" onClick={()=>onDetail(job)}>{job.joNumber}</button><p className="text-xs break-words">{job.model} · {job.componentName}</p><p className="text-sm font-bold tabular-nums"><LiveElapsed since={job.activeTest?.startedAt} pending={job.pendingTiming}/></p></>}
            <p className="text-xs text-slate-500">Queue · {ready&&station?queue.length:'—'}</p>
          </article>;
        })}
      </div></div>)}
    </section>
    <section aria-label="Supervisor actions" className="grid sm:grid-cols-2 gap-2">
      <button type="button" onClick={()=>onControl('DISPATCH')} className="text-left rounded-xl border border-slate-200 bg-white p-4"><span className="block text-xs text-slate-600">Pending allocation</span><strong className="block text-xl">{ready?unassigned.length:'—'} JO</strong><span className="text-sm text-blue-700">Open allocation</span></button>
      <button type="button" onClick={()=>onControl('RETEST')} className="text-left rounded-xl border border-slate-200 bg-white p-4"><span className="block text-xs text-slate-600">Pending MRI / retest review</span><strong className="block text-xl text-red-700">{ready?review.length:'—'} JO</strong><span className="text-sm text-blue-700">Review corrective action</span></button>
    </section>
    <section className="rounded-xl border border-slate-200 bg-white p-4 space-y-2"><div className="flex justify-between gap-2"><h2 className="font-bold">Urgent open JO</h2><button type="button" className="text-sm underline" onClick={onPipeline}>View JO Pipeline</button></div>
      {!ready?<p className="text-sm">Awaiting confirmed data.</p>:!active.some(j=>j.priority==='Urgent')?<p className="text-sm text-slate-500">No urgent open JO.</p>:active.filter(j=>j.priority==='Urgent').slice(0,5).map(j=><div key={j.id} className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 pt-2"><button className="font-semibold underline break-all" type="button" onClick={()=>onDetail(j)}>{j.joNumber}</button><span className="text-xs">{j.model} · {j.status}</span><span className="text-xs"><LiveElapsed since={j.receivedAt} pending={j.pendingTiming}/></span></div>)}
    </section>
  </section>;
}
