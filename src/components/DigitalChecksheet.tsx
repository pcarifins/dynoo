import { useEffect, useState } from 'react';
import { getFirebase } from '../services/firebase';
import { submitManual, submitDigital } from '../services/db';
import { evaluateSheet, loadSheet, type Process, type Sheet } from '../services/checksheets';
import { canFinishRun, ProcessControls } from './ProcessTiming';
import type { JobOrder } from '../types';

export function DigitalChecksheet({ selected, current, station, uid, process, close }: {
  selected: JobOrder; current?: JobOrder; station: string; uid: string; process: Process; close: () => void;
}) {
  const revisionId = current?.activeTest?.sheetRevisionId;
  const [sheet, setSheet] = useState<Sheet>();
  const [answers, setAnswers] = useState<Record<string, string>>({});
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let alive = true;
    setSheet(undefined); setAnswers({}); setError('');
    if (revisionId) loadSheet(getFirebase().db, revisionId).then(
      (result) => { if (alive) setSheet(result); },
      (cause) => { if (alive) setError(cause.message); },
    );
    return () => { alive = false; };
  }, [revisionId]);

  let result: string | undefined;
  try { if (sheet) result = evaluateSheet(sheet, answers).result; } catch { /* Show incomplete until the form is valid. */ }
  const canFinish = canFinishRun(selected, current, uid, station, process);

  return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/65 p-4">
    <section role="dialog" aria-modal="true" aria-labelledby="digital-title" className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-xl bg-white p-5 space-y-4">
      <header className="flex justify-between gap-2">
        <h2 id="digital-title" className="font-bold">{process} checksheet · {selected.joNumber}</h2>
        <button type="button" disabled={busy} className="rounded border px-2 py-1 text-sm" onClick={close}>Close</button>
      </header>
      <ProcessControls selected={selected} current={current} station={station} uid={uid} type={process} />
      {revisionId && !sheet && !error && <p role="status">Loading the approved revision…</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
       {selected.inspectionMode === 'manual' && <fieldset disabled={!canFinish || busy} className="space-y-3">
        <legend>Manual operator judgment</legend>
        <label>Observation (required for NG)<textarea className="block w-full border rounded p-2" value={notes} onChange={e=>setNotes(e.target.value)} /></label>
        {(['GOOD','NG'] as const).map(result=><button key={result} className="border rounded px-4 py-2" disabled={result==='NG' && !notes.trim()} onClick={async()=>{
          if (!current || !window.confirm('Record '+result+' for '+selected.joNumber+'?')) return;
          setBusy(true);
          try { await submitManual({joId:selected.id,workflowVersion:current.workflowVersion ?? 0,stationCode:station,testType:process,result,notes}); close(); }
          catch(cause){setError(String(cause));} finally {setBusy(false);}
        }}>Finish {result}</button>)}
      </fieldset>}
      {sheet && <form className="space-y-3" onSubmit={async (event) => {
        event.preventDefault();
        if (!canFinish || busy || !current) return;
        setBusy(true); setError('');
        try {
          await submitDigital({ joId: selected.id, workflowVersion: current.workflowVersion ?? 0, stationCode: station,
            testType: process, revisionId: sheet.id, answers, notes });
          close();
        } catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
        finally { setBusy(false); }
      }}>
        <p className="text-sm font-semibold">{sheet.name} · template r{sheet.templateRevision} · standard r{sheet.profileRevision}</p>
        <fieldset disabled={!canFinish || busy} className="space-y-2">
          {sheet.fields.map((field) => {
            const options = field.kind === 'judgment' ? ['GOOD', 'NG'] : field.options;
            const props = { value: answers[field.id] ?? '', required: field.required,
              className: 'block w-full rounded border p-2',
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
                setAnswers((previous) => ({ ...previous, [field.id]: event.target.value })) };
            return <label key={field.id} className="block text-sm">
              {field.label}{field.required ? ' *' : ''} {field.unit && `(${field.unit})`}
              {field.min !== null && ` · min ${field.min}`}{field.max !== null && ` · max ${field.max}`}
              {options.length ? <select {...props}><option value="">Select</option>
                {options.map((option) => <option key={option}>{option}</option>)}</select>
                : <input {...props} type={field.kind === 'number' ? 'number' : 'text'} step="any" maxLength={1000} />}
            </label>;
          })}
          <label className="block text-sm">Notes<textarea className="block w-full rounded border p-2" value={notes} maxLength={4000}
            onChange={(event) => setNotes(event.target.value)} /></label>
          <p role="status" className="text-sm">Judgment · {result ?? 'Incomplete'}</p>
          <button type="submit" disabled={!result} className="rounded bg-slate-900 px-3 py-2 text-sm text-white disabled:opacity-50">Submit checksheet</button>
        </fieldset>
      </form>}
    </section>
  </div>;
}
