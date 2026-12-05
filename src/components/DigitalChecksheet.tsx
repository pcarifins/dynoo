import { useEffect, useState } from 'react';
import {doc,getDocFromServer} from 'firebase/firestore';
import { getFirebase } from '../services/firebase';
import { submitManual, submitDigital } from '../services/db';
import { evaluateSheet, loadSheet, bindingId, type Process, type Sheet } from '../services/checksheets';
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
  const [reference,setReference]=useState<{name:string;approved:boolean;items:{id:string;label:string;acceptance:string}[]}>();const [referenceLoading,setReferenceLoading]=useState(false);
  const [referenceError,setReferenceError]=useState('');const [checked,setChecked]=useState<Record<string,boolean>>({});
  useEffect(()=>{
    let alive=true;setReference(undefined);setReferenceError('');setChecked({});
    if(selected.inspectionMode!=='manual'||!selected.productId)return;
    setReferenceLoading(true);
    const db=getFirebase().db;const key=bindingId(selected.productId,process);
    (async()=>{
      const binding=(await getDocFromServer(doc(db,'sheetBindings',key))).data();
      if(binding?.sheetId){const approved=await loadSheet(db,binding.sheetId);
        return {name:approved.name+' · approved r'+approved.templateRevision,approved:true,items:approved.fields.map(f=>({id:f.id,label:f.label,acceptance:f.kind==='number'?[f.min!==null?'Min '+f.min:'',f.max!==null?'Max '+f.max:'',f.unit].filter(Boolean).join(' · '):f.kind==='judgment'?'GOOD / NG':f.kind==='dropdown'?f.options.join(' / '):'Text'}))};}
      const relation=(await getDocFromServer(doc(db,'catalogRelationships',key))).data();
      if(!relation?.templateId)return undefined;
      const draft=(await getDocFromServer(doc(db,'catalogTemplates',relation.templateId))).data();
      if(!draft||!Array.isArray(draft.sections))return undefined;
      return {name:String(draft.name),approved:false,items:draft.sections.flatMap((sec:{items?:Record<string,unknown>[]})=>(sec.items??[]).filter(i=>i.active!==false).map(i=>({id:String(i.id),label:String(i.itemName),acceptance:String(i.inputType??'Inspection')})))};
    })().then(v=>{if(alive)setReference(v);},()=>{if(alive)setReferenceError('Checksheet reference unavailable; use the authorized paper checksheet.');}).finally(()=>{if(alive)setReferenceLoading(false);});
    return()=>{alive=false;};
  },[selected.productId,selected.inspectionMode,process]);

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
    <section role="dialog" aria-modal="true" aria-labelledby="digital-title" className="max-h-[92vh] w-full max-w-4xl overflow-auto rounded-xl bg-white p-5 space-y-4">
      <header className="flex justify-between gap-2">
        <h2 id="digital-title" className="font-bold">{process} checksheet · {selected.joNumber}</h2>
        <button type="button" disabled={busy} className="rounded border px-2 py-1 text-sm" onClick={close}>Close</button>
      </header>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 rounded-xl bg-slate-100 p-3 text-sm">{[['Unit model',selected.model],['Component',selected.componentName],['Workstation',station],['Serial number',selected.serialNumber||'—']].map(([label,v])=><div key={label}><p className="text-xs text-slate-500">{label}</p><b className="break-words">{v}</b></div>)}</div>
      <ProcessControls selected={selected} current={current} station={station} uid={uid} type={process} />
      {revisionId && !sheet && !error && <p role="status">Loading the approved revision…</p>}
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
       {selected.inspectionMode === 'manual' && <fieldset disabled={!canFinish || busy} className="space-y-3">
        <legend className="font-semibold">Manual operator judgment</legend>
        <div className="rounded-lg border p-3 space-y-2"><h3 className="font-semibold">Checking points</h3>
          <p className="text-xs text-slate-600">Manual trial: paper checksheet remains official. Review marks are local only and are not recorded as digital measurements.</p>
          {referenceLoading?<p className="text-sm">Loading reference…</p>:reference?<><p className="text-sm font-medium">{reference.name}</p><p className="text-xs text-amber-800">{reference.approved?'Approved reference; record actual readings on paper.':'DRAFT reference — verify against approved paper standard; no draft limits used.'}</p><p className="text-xs">{reference.items.filter(i=>checked[i.id]).length}/{reference.items.length} reviewed</p>{reference.items.map((i,n)=><label key={i.id} className="flex items-center gap-3 border-t p-2 text-sm"><input type="checkbox" checked={!!checked[i.id]} onChange={e=>setChecked(old=>({...old,[i.id]:e.target.checked}))}/><span className="flex-1"><b>{n+1}. {i.label}</b><small className="block text-slate-500">{i.acceptance}</small></span></label>)}</>:<p className="text-sm">{referenceError||'No linked checksheet reference. Follow the approved paper checksheet.'}</p>}
        </div>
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
        <div className="rounded-lg bg-slate-100 p-3"><p className="text-sm font-semibold">Required checks · {sheet.fields.filter(f=>f.required&&String(answers[f.id]??'').trim()).length} / {sheet.fields.filter(f=>f.required).length}</p><progress className="w-full accent-[#142e50]" max={Math.max(1,sheet.fields.filter(f=>f.required).length)} value={sheet.fields.filter(f=>f.required&&String(answers[f.id]??'').trim()).length}/></div>
        <fieldset disabled={!canFinish || busy} className="space-y-2">
          {sheet.fields.map((field) => {
            const options = field.kind === 'judgment' ? ['GOOD', 'NG'] : field.options;
            const props = { value: answers[field.id] ?? '', required: field.required,
              className: 'block w-full rounded border p-2',
              onChange: (event: React.ChangeEvent<HTMLInputElement | HTMLSelectElement>) =>
                setAnswers((previous) => ({ ...previous, [field.id]: event.target.value })) };
            let judgment='';try{if(String(answers[field.id]??'').trim())judgment=evaluateSheet({...sheet,fields:[field]},answers).result;}catch{judgment='Invalid';}
            return <label key={field.id} className="block rounded-lg border border-slate-200 p-3 text-sm space-y-1">
              <span className="font-semibold">{field.label}{field.required ? ' *' : ''}</span> {judgment&&<span className={'ml-2 text-xs font-bold '+(judgment==='GOOD'?'text-emerald-700':'text-red-700')}>{judgment}</span>} {field.unit && `(${field.unit})`}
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
