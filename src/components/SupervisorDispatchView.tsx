import { useEffect,useState } from 'react';
import { getFirebase } from '../services/firebase';
import {collection,onSnapshot,type DocumentData} from 'firebase/firestore';
import {standardRoomCodes} from '../services/roomMaster';
import { SlidersHorizontal } from 'lucide-react';
import type { JobOrder, Workstation } from '../types';
import { allocateWorkstation } from '../services/db';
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

  async function handleAllocation(job: JobOrder, stationCode: string) {
    setError('');
    if(job.productId && mapping[job.productId]?.engine &&
      !window.confirm('Confirm the actual dyno capacity, fixture and model capability for this job before assignment.'))return;
    setPendingOrder(job.id);
    try {
      await allocateWorkstation({
        joId: job.id, workflowVersion: job.workflowVersion ?? 0,
        stationCode, queueOrder: job.queueOrder || 99,
      });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setPendingOrder('');
    }
  }

  const reviewOrders=jobOrders.filter(job=>['MRI Review','Retest Review'].includes(job.status));
  const load=(code:string)=>jobOrders.filter(j=>j.status==='In Performance'&&j.assignedStationCode===code).length;
  const readyOrders = jobOrders.filter((job) => job.status === 'In Performance' && (job.gltStatus === 'GOOD' || job.route === 'Direct Cylinder') &&
    [job.joNumber, job.model, job.componentName].some((value) => value.toLowerCase().includes(searchQuery.trim().toLowerCase())));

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
          <p className="text-xs text-slate-600">Recommendation uses compatible, non-maintenance stations ranked by observed assigned JO load. Supervisor must verify capability and approve each assignment; no automatic allocation.</p>
          {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
          {!readyOrders.length && <p className="text-sm text-slate-600">No matching job orders are awaiting performance testing.</p>}
          {readyOrders.map((job) => {
            const policy=job.productId&&job.compatibilityRequired?mapping[job.productId]:undefined;
            const stations = workstations.filter((station) => station.status !== 'Maintenance' &&
              ['Engine Dynamometer Bays', 'Power Train & Bench Stations'].includes(station.category) &&
              (job.route==='Direct Cylinder' ? station.code==='TB-CYL' : station.compatibleGroups.includes(job.group)) &&
              (!job.compatibilityRequired || (mappingReady && !!policy?.codes.includes(station.code))));
            const recommendation = !job.assignedStationCode&&!job.activeTest ? [...stations].sort((a,b)=>load(a.code)-load(b.code)||a.code.localeCompare(b.code))[0] : undefined;
            const choice = selections[job.id] ?? job.assignedStationCode ?? '';
            return (
              <div key={job.id} className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 pt-3 text-sm">
                <div>
                  {onDetail?<button type="button" className="font-semibold underline text-left" onClick={()=>onDetail(job)}>{job.joNumber} · {job.componentName}</button>:<p className="font-semibold">{job.joNumber} · {job.componentName}</p>}
                  <p className="text-slate-600">{job.assignedStation || 'Unassigned'}</p>
                  {recommendation&&<p className="text-xs text-blue-700">Suggested: {recommendation.name} · {load(recommendation.code)} assigned JO <button type="button" className="ml-1 underline" onClick={()=>setSelections(prev=>({...prev,[job.id]:recommendation.code}))}>Use suggestion</button></p>}
                  {job.compatibilityRequired && <p className="text-xs text-amber-700">{!mappingReady?'Loading standard mapping…':policy?.exception||!policy?'Exception: review Room Compatibility':policy.engine?'Confirm actual dyno capacity at assignment':'Standard / approved rooms'}</p>}
                </div>
                <div className="flex items-center gap-2">
                  <select aria-label={`Workstation for ${job.joNumber}`} className="rounded-md border border-slate-300 p-2" value={choice}
                    onChange={(event) => setSelections((previous) => ({ ...previous, [job.id]: event.target.value }))}>
                    <option value="">Select workstation</option>
                    {stations.map((station) => <option key={station.id} value={station.code}>{station.name}</option>)}
                  </select>
                  <button type="button" className="rounded-md bg-slate-900 px-3 py-2 text-white disabled:opacity-50"
                    disabled={!!pendingOrder || !!job.activeTest || !stations.some((station) => station.code === choice) || choice === job.assignedStationCode}
                    onClick={() => handleAllocation(job, choice)}>
                    {pendingOrder === job.id ? 'Saving…' : 'Assign'}
                  </button>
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
