import { useEffect,useState } from 'react';
import { getFirebase } from '../services/firebase';
import {collection,onSnapshot,type DocumentData} from 'firebase/firestore';
import {standardRoomCodes} from '../services/roomMaster';
import { SlidersHorizontal, Sparkles } from 'lucide-react';
import type { JobOrder, Workstation } from '../types';
import { allocateWorkstation,autoAllocate,moveQueue } from '../services/db';
import {stationQueue} from '../services/queue';
import { RetestReview } from './RetestReview';

export function SupervisorDispatchView({ jobOrders, workstations, initialTab='DISPATCH', onDetail }: {
  jobOrders: JobOrder[];
  workstations: Workstation[];
  initialTab?: 'DISPATCH'|'RETEST';
  onDetail?: (job:JobOrder)=>void;
}) {
  const [activeTab, setActiveTab] = useState<'DISPATCH' | 'RETEST'>(initialTab);
  const [searchQuery, setSearchQuery] = useState('');
  const [selections, setSelections] = useState<Record<string, string>>({});
  const [pendingOrder, setPendingOrder] = useState('');
  const [exceptions,setExceptions]=useState<Record<string,boolean>>({});const [reasons,setReasons]=useState<Record<string,string>>({});
  const [showSuggestions,setShowSuggestions]=useState(false);
  const [error, setError] = useState('');
  const [catalog,setCatalog]=useState<Record<string,DocumentData[]>>({});
  useEffect(()=>{
    const {db}=getFirebase();
    return (()=>{
      const stops=['catalogProducts','catalogRelationships','roomApprovals'].map(name=>
        onSnapshot(collection(db,name),{includeMetadataChanges:true},snap=>{
          if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)setCatalog(prev=>({...prev,[name]:snap.docs.map(d=>({...d.data(),id:d.id}))}));
        },cause=>setError(String(cause.message??cause))));
      return()=>stops.forEach(stop=>stop());
    })();
  },[]);
  const mappingReady=['catalogProducts','catalogRelationships','roomApprovals'].every(key=>catalog[key]);
  const byId=new Map((catalog.catalogRelationships??[]).map(r=>[r.id,r]));
  const overrides=new Map((catalog.roomApprovals??[]).map(d=>[d.id,d]));
  const mapping:Record<string,{codes:string[];exception:boolean;engine:boolean}>=Object.fromEntries((catalog.catalogProducts??[]).map(p=>{
    const approved=overrides.get(p.id);
    const standard=standardRoomCodes({active:p.active,compGroup:p.compGroup,unitModel:p.unitModel,component:p.component},byId.get(p.id+'--Performance'));
    const codes:string[]=p.compGroup==='Cylinder'&&standard.includes('TB-CYL')?standard:
      approved?(approved.productId===p.id && Array.isArray(approved.stationCodes)?approved.stationCodes:[]):standard;
    return [p.id,{codes,exception:!codes.length,engine:p.compGroup==='Engine'&&!approved}];
  }));

  async function handleAllocation(job: JobOrder, stationCode: string, queueOrder:number, overrideReason?:string) {
    setError('');
    if(job.inspectionPurpose==='Independent Retest'&&!job.assignedStationCode&&!window.confirm('Approve Performance-only retest and confirm GLT is not required for this job?'))return;
    if(overrideReason&&!window.confirm('Confirm this workstation can safely test the actual component, fixtures, capacity and approved procedure. Record a JO-specific exception?'))return;
    if(!overrideReason&&job.productId && mapping[job.productId]?.engine &&
      !window.confirm('Confirm the actual dyno capacity, fixture and model capability for this job before assignment.'))return;
    setPendingOrder(job.id);
    try {
      await allocateWorkstation({
        joId: job.id, workflowVersion: job.workflowVersion ?? 0,
        stationCode, queueOrder, overrideReason,
      });
      setExceptions(old=>({...old,[job.id]:false}));setReasons(old=>({...old,[job.id]:''}));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPendingOrder('');
    }
  }

  const reviewOrders=jobOrders.filter(job=>['MRI Review','Retest Review'].includes(job.status));
  const load=(code:string)=>jobOrders.filter(j=>j.status==='In Performance'&&j.assignedStationCode===code).length;
  const eligible=(job:JobOrder)=>job.status==='In Performance'&&(job.gltStatus==='GOOD'||job.route==='Direct Cylinder'||job.route==='Performance Only');
  const allReady=jobOrders.filter(eligible);
  const readyOrders=allReady.filter(job=>[job.joNumber,job.model,job.componentName].some(value=>value.toLowerCase().includes(searchQuery.trim().toLowerCase())));
  const eligibleStations=(job:JobOrder)=>workstations.filter(station=>station.status!=='Maintenance'&&
    ['Engine Dynamometer Bays','Power Train & Bench Stations'].includes(station.category)&&
    (job.route==='Direct Cylinder'?station.code==='TB-CYL':station.compatibleGroups.includes(job.group))&&
    (!job.compatibilityRequired||(mappingReady&&!!job.productId&&!!mapping[job.productId]?.codes.includes(station.code))));
  // Projected workload is advisory only. Include the whole queue, not just filtered rows.
  const projected=new Map(workstations.map(s=>[s.code,load(s.code)]));
  const endOfQueue=new Map(workstations.map(s=>[s.code,Math.max(0,...allReady.filter(j=>j.assignedStationCode===s.code).map(j=>j.queueOrder||0))]));
  const suggestions=new Map<string,{station:Workstation;queue:number}>();
  for(const job of allReady.filter(j=>!j.assignedStationCode&&!j.activeTest).sort((a,b)=>Number(b.priority==='Urgent')-Number(a.priority==='Urgent')||(Date.parse(a.receiveDate)||0)-(Date.parse(b.receiveDate)||0)||a.id.localeCompare(b.id))){
    const candidates=eligibleStations(job);
    const override=selections[job.id];
    const station=candidates.find(s=>s.code===override)??[...candidates].sort((a,b)=>(projected.get(a.code)??0)-(projected.get(b.code)??0)||a.code.localeCompare(b.code))[0];
    if(!station)continue;
    const queue=Math.min(999,(endOfQueue.get(station.code)??0)+1);
    endOfQueue.set(station.code,queue);
    projected.set(station.code,(projected.get(station.code)??0)+1);
    suggestions.set(job.id,{station,queue});
  }

  return (
    <div className="space-y-6">
      <header className="flex flex-wrap justify-between gap-3">
        <h1 className="flex items-center gap-2 font-bold text-2xl"><SlidersHorizontal className="h-6 w-6" /> Supervisor Control Center</h1>
        <div className="flex flex-wrap gap-2 text-sm">
          <button type="button" onClick={() => setActiveTab('DISPATCH')} aria-pressed={activeTab === 'DISPATCH'}
            className="rounded-lg border bg-white px-3 py-2 aria-pressed:bg-slate-200">Workstation allocation</button>
          <button type="button" onClick={() => setActiveTab('RETEST')} aria-pressed={activeTab === 'RETEST'} className="rounded-lg border bg-white px-3 py-2 aria-pressed:bg-slate-200">MRI / Retest ({reviewOrders.length})</button>
        </div>
      </header>
      {activeTab === 'DISPATCH' ? (
        <section className="space-y-3 rounded-xl border border-slate-200 bg-white p-5">
          <label className="block text-sm font-medium">
            Find a job order ready for Performance
            <input className="mt-1 block w-full max-w-md rounded-md border border-slate-300 p-2"
              value={searchQuery} onChange={(event) => setSearchQuery(event.target.value)} placeholder="JO number, model or component" />
          </label>
          <div className="flex items-center gap-2"><button type="button" aria-expanded={showSuggestions} className="flex items-center gap-1 rounded-full border border-blue-200 text-blue-800 px-3 py-1 text-xs font-semibold" onClick={()=>setShowSuggestions(v=>!v)}><Sparkles className="h-4 w-4"/>AI suggestion</button><span className="text-xs text-slate-500">GLT GOOD auto-routes verified models · SPV overrides exceptions</span><button type="button" disabled={!!pendingOrder||!readyOrders.some(j=>!j.assignedStationCode&&!j.activeTest)} className="rounded border px-2 py-1 text-xs disabled:opacity-40" onClick={async()=>{setPendingOrder('auto');setError('');try{for(const j of allReady.filter(j=>!j.assignedStationCode&&!j.activeTest))await autoAllocate(j.id);}catch(cause){setError(String(cause));}finally{setPendingOrder('');}}}>Retry auto allocation</button></div>
          {showSuggestions&&<div className="rounded-lg bg-blue-50 p-3 text-sm"><b>Dispatch suggestion</b><p>{readyOrders.filter(j=>!j.assignedStationCode&&!j.activeTest).length} unassigned in this view. Compatible non-maintenance rooms ranked by projected queue load, urgent JO first; change room with Assign; up/down adjusts the confirmed waiting queue. Rule-based recommendation, not generative AI.</p></div>}
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {!readyOrders.length && <p className="text-sm text-slate-600">No matching job orders are awaiting performance testing.</p>}
          {readyOrders.map((job) => {
            const policy=job.productId&&job.compatibilityRequired?mapping[job.productId]:undefined;
            const standardStations=eligibleStations(job);
            const showException=!!exceptions[job.id];
            const extra=job.compatibilityRequired&&job.route!=='Direct Cylinder'&&mappingReady?workstations.filter(st=>st.status!=='Maintenance'&&st.code!=='TB-CYL'&&['Engine Dynamometer Bays','Power Train & Bench Stations'].includes(st.category)&&st.compatibleGroups.includes(job.group)&&!standardStations.some(s=>s.code===st.code)):[];
            const stations=[...standardStations,...(showException?extra:extra.filter(s=>s.code===job.assignedStationCode))];
            const suggestion=suggestions.get(job.id);
            const recommendation=suggestion?.station;
            const choice = selections[job.id] ?? job.assignedStationCode ?? recommendation?.code ?? '';
            const overrideNeeded=extra.some(st=>st.code===choice)&&choice!==job.assignedStationCode;
            const nextQueue=Math.min(999,Math.max(0,...jobOrders.filter(j=>j.id!==job.id&&j.status==='In Performance'&&j.assignedStationCode===choice).map(j=>j.queueOrder||0))+1);
            const queue=choice===job.assignedStationCode?job.queueOrder||1:nextQueue;
            const actual=stationQueue(jobOrders,job.assignedStationCode??'');
            const position=actual.findIndex(j=>j.id===job.id);
            const rank=choice===job.assignedStationCode&&position>=0?position+1:stationQueue(jobOrders,choice).length+1;
            const move=async(direction:-1|1)=>{const other=actual[position+direction];if(!other)return;setPendingOrder(job.id);setError('');try{await moveQueue({joId:job.id,otherId:other.id,stationCode:job.assignedStationCode!,version:job.workflowVersion??0,otherVersion:other.workflowVersion??0,direction,ordered:actual.map(j=>({id:j.id,version:j.workflowVersion??0}))});}catch(cause){setError(String(cause));}finally{setPendingOrder('');}};
            return (
              <div key={job.id} className="grid gap-3 border-t border-slate-200 pt-3 text-sm xl:grid-cols-[minmax(0,1fr)_minmax(0,1.3fr)] xl:items-center">
                <div className="min-w-0 break-words">
                  {onDetail?<button type="button" className="font-semibold underline text-left" onClick={()=>onDetail(job)}>{job.joNumber} · {job.componentName}</button>:<p className="font-semibold">{job.joNumber} · {job.componentName}</p>}
                  <p className="text-slate-600">{job.model} · {job.assignedStation || 'Unassigned'}</p>
                  {job.inspectionPurpose==='Independent Retest'&&<p className="text-xs text-amber-800 break-words">Independent retest · {job.notes}{job.previousReference?' · Ref '+job.previousReference:''}</p>}
                  {job.allocationOverride&&<p className="text-xs text-amber-800 break-words">Manual exception: {job.allocationOverride.reason} · {job.allocationOverride.approvedBy}</p>}
                  {recommendation&&<p className="text-xs text-blue-700">Suggested: {recommendation.name} · {load(recommendation.code)} assigned JO · projected waiting queue {rank}</p>}
                  {job.compatibilityRequired && <p className="text-xs text-amber-700">{!mappingReady?'Loading standard mapping…':policy?.exception||!policy?'Exception: review Room Compatibility':policy.engine?'Confirm actual dyno capacity at assignment':'Standard / approved rooms'}</p>}
                </div>
                <div className="min-w-0 space-y-2">
                  {!job.activeTest&&extra.length>0&&<label className="flex items-center gap-2 text-xs text-slate-700"><input type="checkbox" checked={showException} disabled={!!pendingOrder} onChange={e=>{setExceptions(old=>({...old,[job.id]:e.target.checked}));setSelections(old=>({...old,[job.id]:job.assignedStationCode??recommendation?.code??''}));}}/>Show other eligible workstations (manual exception)</label>}
                  <div className="grid grid-cols-[minmax(0,1fr)_auto_auto] items-end gap-2">
                  <select aria-label={`Workstation for ${job.joNumber}`} className="min-w-0 w-full rounded-md border border-slate-300 p-2" value={choice}
                    disabled={!!job.activeTest||!!pendingOrder} onChange={(event) => setSelections((previous) => ({ ...previous, [job.id]: event.target.value }))}>
                    <option value="">Select workstation</option>
                    {stations.map((station) => <option key={station.id} value={station.code}>{station.name}{extra.some(s=>s.code===station.code)?' · Exception':''}</option>)}
                  </select>
                  {job.activeTest?<span className="whitespace-nowrap rounded bg-blue-50 px-3 py-2 text-xs font-semibold text-blue-800">Running</span>:<div className="text-xs"><span>Queue</span><div className="flex items-center gap-1"><button type="button" aria-label={'Move '+job.joNumber+' up'} className="rounded border px-2 py-1 disabled:opacity-30" disabled={!!pendingOrder||choice!==job.assignedStationCode||position<=0} onClick={()=>void move(-1)}>↑</button><b aria-label={'Queue for '+job.joNumber} className="min-w-6 text-center tabular-nums">{rank}</b><button type="button" aria-label={'Move '+job.joNumber+' down'} className="rounded border px-2 py-1 disabled:opacity-30" disabled={!!pendingOrder||choice!==job.assignedStationCode||position<0||position>=actual.length-1} onClick={()=>void move(1)}>↓</button></div></div>}
                  <button type="button" className="rounded-md bg-slate-900 px-3 py-2 text-white disabled:opacity-50"
                    disabled={!!pendingOrder || !!job.activeTest || !stations.some((station) => station.code === choice) || !Number.isInteger(queue)||queue<1||queue>999||choice === job.assignedStationCode||(overrideNeeded&&(reasons[job.id]??'').trim().length<5)}
                    onClick={() => handleAllocation(job, choice,queue,overrideNeeded?reasons[job.id]:undefined)}>
                    {pendingOrder === job.id ? 'Saving…' : 'Assign'}
                  </button></div>
                  {overrideNeeded&&<label className="block text-xs text-amber-800">Technical reason (JO-specific exception)<textarea aria-label={'Exception reason for '+job.joNumber} className="block w-full rounded border border-amber-300 p-2" maxLength={500} rows={2} value={reasons[job.id]??''} onChange={e=>setReasons(old=>({...old,[job.id]:e.target.value}))}/></label>}
                </div>
              </div>
            );
          })}
        </section>
      ) : (
        <RetestReview jobs={reviewOrders} onDetail={onDetail}/>
      )}
    </div>
  );
};
