import { useState } from 'react';
import { authorizeRetest } from '../services/db';
import type { JobOrder } from '../types';

export function RetestReview({ jobs,onDetail }: { jobs: JobOrder[];onDetail?:(job:JobOrder)=>void }) {
  return <section className="space-y-4">
    <h1 className="text-2xl font-bold">Retest authorization</h1>
    {jobs.length === 0 && <p>No orders awaiting retest authorization.</p>}
    {jobs.map((job) => <RetestForm key={job.id} job={job} onDetail={onDetail}/>)}
  </section>;
}

export function RetestForm({ job,onDetail,disabled=false }: { job: JobOrder;onDetail?:(job:JobOrder)=>void;disabled?:boolean }) {
  const [action, setAction] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  return <form className="space-y-2 rounded-lg border border-slate-200 bg-white p-4" onSubmit={async (event) => {
    event.preventDefault();
    if(disabled||busy)return;
    setBusy(true);
    setError('');
    try {
      await authorizeRetest({ joId: job.id, workflowVersion: job.workflowVersion ?? 0, correctiveAction: action });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }}>
    <h2 className="font-semibold">{job.joNumber} · {job.componentName} · {job.gltStatus === 'NG' ? 'GLT NG' : 'Performance NG'}</h2>
    {onDetail&&<button type="button" className="text-sm underline" onClick={()=>onDetail(job)}>View MRI / JO detail</button>}
    <label className="block text-sm">Corrective action
      <textarea className="mt-1 block w-full rounded-md border border-slate-300 p-2" required maxLength={4000}
        value={action} onChange={(event) => setAction(event.target.value)} />
    </label>
    <button type="submit" disabled={disabled || busy || !action.trim()} className="rounded-md bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Confirm retest</button>
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </form>;
}
