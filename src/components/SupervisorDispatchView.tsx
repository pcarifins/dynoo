import { useEffect,useState } from 'react';
import { getFirebase } from '../services/firebase';
import {collection,onSnapshot,type DocumentData} from 'firebase/firestore';
import {standardRoomCodes} from '../services/roomMaster';
import { Calendar, Clock, Plus, SlidersHorizontal } from 'lucide-react';
import type { JobOrder, Workstation } from '../types';
import { allocateWorkstation } from '../services/db';
import { RetestReview } from './RetestReview';

export function SupervisorDispatchView({ jobOrders, workstations, initialTab='DISPATCH', onDetail }: {
  jobOrders: JobOrder[];
  workstations: Workstation[];
  initialTab?: 'DISPATCH'|'RETEST'|'SLA';
  onDetail?: (job:JobOrder)=>void;
}) {
  const [activeTab, setActiveTab] = useState<'DISPATCH' | 'RETEST' | 'SLA'>(initialTab);
  const [overrideDate, setOverrideDate] = useState('');
  const [overrideType, setOverrideType] = useState('Holiday (Zero Hours)');
  const [overrideDesc, setOverrideDesc] = useState('');
  const [overridesList, setOverridesList] = useState<Array<{ date: string; type: string; desc: string }>>([]);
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

  function handleAddOverride(event: React.FormEvent) {
    event.preventDefault();
    if (!overrideDate) return;
    setOverridesList((previous) => [...previous, { date: overrideDate, type: overrideType, desc: overrideDesc }]);
    setOverrideDate('');
    setOverrideDesc('');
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
          <button type="button" onClick={() => setActiveTab('SLA')} aria-pressed={activeTab === 'SLA'}
            className="rounded-lg border bg-white px-3 py-2 aria-pressed:bg-slate-200">SLA working hours</button>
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
      ) : activeTab==='RETEST' ? (
        <RetestReview jobs={reviewOrders} onDetail={onDetail}/>
      ) : (
        /* SLA Working Hours View */
        <div className="space-y-6">
          
          {/* Info bar */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-2 text-xs text-slate-700">
            <Clock className="w-4 h-4 text-slate-500" />
            <span>Local planning only. No operating schedule is configured for reporting.</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left Card: Add Schedule Override */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 border-b border-slate-100 pb-3">
                <Calendar className="w-4 h-4 text-slate-700" />
                <span>Add Schedule Override</span>
              </div>

              <form onSubmit={handleAddOverride} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={overrideDate}
                    onChange={(e) => setOverrideDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Exception Type</label>
                  <select
                    value={overrideType}
                    onChange={(e) => setOverrideType(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="Holiday (Zero Hours)">Holiday (Zero Hours)</option>
                    <option value="Half Day (4 Hours)">Half Day (4 Hours)</option>
                    <option value="Overtime Shift (+4 Hours)">Overtime Shift (+4 Hours)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. Eid al-Fitr / Year-End Push"
                    value={overrideDesc}
                    onChange={(e) => setOverrideDesc(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 bg-black hover:bg-neutral-800 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Override</span>
                </button>
              </form>
            </div>

            {/* Right Card: Configured SLA Schedule Exceptions */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-6">
                  <h3 className="text-xs font-bold text-slate-900">Configured SLA Schedule Exceptions</h3>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Total: {overridesList.length} pengecualian
                  </span>
                </div>

                {overridesList.length === 0 ? (
                  <div className="py-16 text-center text-slate-400 space-y-2">
                    <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
                    <p className="text-xs font-medium text-slate-500">
                      No schedule overrides entered.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {overridesList.map((item, idx) => (
                      <div key={idx} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                        <div>
                          <strong className="text-slate-900 font-mono">{item.date}</strong> — <span>{item.type}</span>
                          {item.desc && <p className="text-[11px] text-slate-500 mt-0.5">{item.desc}</p>}
                        </div>
                        <button
                          onClick={() => setOverridesList((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-red-600 text-xs"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

          </div>

        </div>
      )}

    </div>
  );
};
