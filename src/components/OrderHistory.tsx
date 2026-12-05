import {doc,getDocFromServer,runTransaction,serverTimestamp} from 'firebase/firestore';
import { getFirebase } from '../services/firebase';
import { loadCertificateEvidence, verifyCertificateStaff } from '../services/certificate';
import { useEffect, useRef, useState } from 'react';
import { formatFirestoreTimestamp, subscribeOrderAttempts } from '../services/db';
import { durationBetween, formatDuration } from '../services/leadTime';
import { LiveElapsed } from './ProcessTiming';
import {loadSheet,type Field} from '../services/checksheets';
import type { JobOrder, TestingAttempt, StaffRole, InspectionApproval } from '../types';

export function OrderHistory({ job, onClose, role }: { job: JobOrder; onClose: () => void; role:StaffRole }) {
  const [attempts, setAttempts] = useState<TestingAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState('');

  const [downloading, setDownloading] = useState(false);
  const [certificateError, setCertificateError] = useState('');
  const open = useRef(false);
  useEffect(() => {
    open.current = true;
    return () => { open.current = false; };
  }, []);

  async function download() {
    setDownloading(true);
    setCertificateError('');
    try {
      const { db, auth } = getFirebase();
      const uid = auth.currentUser?.uid;
      if (!uid) throw new Error('Sign in to verify certificate evidence.');
      function checkSession() {
        if (!open.current || auth.currentUser?.uid !== uid) throw new Error('The certificate session ended.');
      }
      const evidence = await loadCertificateEvidence(db, uid, job.id);
      checkSession();
      const { downloadCertificate } = await import('../services/certificatePdf');
      await downloadCertificate(evidence, async () => {
        checkSession();
        await verifyCertificateStaff(db, uid);
        checkSession();
      });
    } catch (cause) {
      if (open.current) setCertificateError((cause as { code?: string })?.code === 'permission-denied'
        ? 'Firebase denied access to the certificate evidence.'
        : cause instanceof Error ? cause.message : String(cause));
    } finally {
      if (open.current) setDownloading(false);
    }
  }

  useEffect(() => subscribeOrderAttempts(job.id, (rows, fromCache) => {
    setAttempts(rows);
    setCached(fromCache);
    setLoading(false);
  }, (cause) => {
    setAttempts([]);
    setError(cause.message);
    setLoading(false);
  }), [job.id]);

  return (
    <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/65 p-4">
      <section role="dialog" aria-modal="true" aria-labelledby="history-heading"
        className="max-h-[85vh] w-full max-w-2xl overflow-auto rounded-xl bg-white p-5 shadow-xl space-y-4">
        <header className="flex items-start justify-between gap-4">
          <div>
            <h2 id="history-heading" className="font-bold">Test history · {job.joNumber}</h2>
            <p className="text-sm text-slate-600">{job.componentName} · {job.model} · {job.status}</p>
          </div>
          <button type="button" className="rounded-md border border-slate-300 px-2 py-1 text-sm" onClick={onClose}>Close</button>
        </header>
        {job.inspectionPurpose==='Independent Retest'&&<section className="rounded-lg border border-slate-200 p-3 text-sm space-y-1"><b>Independent retest · GLT N/A</b><p>{job.notes}</p>{job.previousReference&&<p>Reference: {job.previousReference}</p>}<p>{job.independentRetestApproval?'Approved by '+job.independentRetestApproval.approvedBy+' · '+formatFirestoreTimestamp(job.independentRetestApproval.approvedAt):'Pending SPV approval'}</p></section>}
        <dl className="grid grid-cols-2 gap-3 rounded-lg bg-slate-50 p-3 text-sm">
          <div><dt>Received · WITA</dt><dd>{formatFirestoreTimestamp(job.receivedAt)}</dd></div>
          <div><dt>{job.status === 'Done' ? 'Total Lead Time' : 'Current aging'}</dt><dd>{job.status === 'Done'
            ? formatDuration(durationBetween(job.receivedAt, job.finalGoodAt))
            : <LiveElapsed since={job.receivedAt} pending={job.pendingTiming} />}</dd></div>
          <div><dt>GLT waiting</dt><dd>{formatDuration(durationBetween(job.receivedAt, job.firstGltStartedAt))}</dd></div>
          <div><dt>Testing waiting</dt><dd>{formatDuration(durationBetween(job.gltGoodAt, job.firstPerformanceStartedAt))}</dd></div>
          {job.finalGoodAt && <div><dt>Final GOOD · WITA</dt><dd>{formatFirestoreTimestamp(job.finalGoodAt)}</dd></div>}
          {job.retest && <div><dt>Retest authorized · WITA</dt><dd>{formatFirestoreTimestamp(job.retest.authorizedAt)}</dd></div>}
        </dl>
        {job.inspectionMode !== 'manual' && job.gltStatus!=='Not Applicable' && job.status === 'Done' && job.performanceStatus === 'GOOD' && !job.id.startsWith('UAT-')
          ? <button type="button" disabled={downloading} onClick={download}
            className="rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-60">
            {downloading ? 'Verifying evidence…' : 'Download PDF'}
          </button>
          : <p className="text-sm text-slate-600">Certificate unavailable · {job.inspectionMode === 'manual' ? 'Manual judgment has no digital measurement evidence.' : job.gltStatus==='Not Applicable'?'Performance-only: use the saved inspection record below.':job.id.startsWith('UAT-')
            ? 'UAT order.' : 'A completed Performance GOOD order is required.'}</p>}
        {certificateError && <p role="alert" className="text-sm text-red-700">Certificate unavailable · {certificateError}</p>}
        {loading && <p role="status" className="text-sm">Loading test attempts…</p>}
        {cached && !error && <p role="status" className="text-sm">Cached history · waiting for Firestore</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {!loading && !cached && !error && !attempts.length && <p className="text-sm">No saved test attempts.</p>}
        {attempts.length === 50 && <p className="text-sm">Showing the 50 most recent attempts.</p>}
        {attempts.map((attempt) => (
          <details key={attempt.id} className="rounded-lg border border-slate-200 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">
              {attempt.inspectionMode === 'manual' ? 'Manual judgment · ' : attempt.sheetRevisionId ? 'Digital · ' : ''}{attempt.testType} #{attempt.attemptNumber} · {attempt.overallResult} · {formatFirestoreTimestamp(attempt.createdAt)}
            </summary>
            <p className="my-2 text-slate-600">{attempt.operator} · {attempt.stationName}</p>
            {attempt.sheetRevisionId && <p className="mb-2 text-slate-600">Approved snapshot {attempt.sheetRevisionId}</p>}
            {attempt.templateVersion && <p className="mb-2 text-slate-600">Template version {attempt.templateVersion}</p>}
            <p className="my-2">{attempt.retest ? 'Retest process' : 'First-pass process'} · {formatDuration(durationBetween(attempt.startedAt, attempt.finishedAt))}</p>
            <p>Start · {formatFirestoreTimestamp(attempt.startedAt)} WITA</p>
            <p>Finish · {formatFirestoreTimestamp(attempt.finishedAt)} WITA</p>
            {attempt.retest && <div className="my-2">
              <p>Retest waiting · {formatDuration(durationBetween(attempt.retest.previousFinishedAt, attempt.startedAt))}</p>
              <p>Authorized by {attempt.retest.authorizedBy} · {formatFirestoreTimestamp(attempt.retest.authorizedAt)} WITA</p>
              <p>Corrective action · {attempt.retest.correctiveAction}</p>
            </div>}
            <dl className="space-y-1">
              {Object.entries(attempt.measurements ?? {}).map(([key, measure]) => (
                <div className="flex justify-between gap-3" key={key}>
                  <dt>{key.replaceAll('_', ' ')}</dt>
                  <dd>{String(measure.value)} {measure.unit} · {measure.result}</dd>
                </div>
              ))}
            </dl>
            {attempt.notes && <p className="mt-2 whitespace-pre-wrap text-slate-600">{attempt.notes}</p>}
            {attempt.overallResult==='NG'&&<AttemptPhoto id={attempt.id}/>}
            <AttemptReport role={role} job={job} attempt={attempt} disabled={cached||loading||!!error}/>
          </details>
        ))}
      </section>
    </div>
  );
}

function AttemptPhoto({id}:{id:string}){const [image,setImage]=useState('');const [message,setMessage]=useState('');const [busy,setBusy]=useState(false);return <div className="mt-2"><button type="button" className="underline text-xs" disabled={busy} onClick={async()=>{if(image){setImage('');return;}setBusy(true);setMessage('');try{const row=(await getDocFromServer(doc(getFirebase().db,'attemptEvidence',id))).data();if(typeof row?.image==='string'&&row.image.startsWith('data:image/jpeg;base64,'))setImage(row.image);else setMessage('No photo evidence saved.');}catch{setMessage('Photo unavailable or access denied.');}finally{setBusy(false);}}}>{busy?'Loading photo…':image?'Hide evidence':'View NG photo evidence'}</button>{message&&<p className="text-xs">{message}</p>}{image&&<img src={image} alt="NG evidence" className="max-h-72 max-w-full object-contain rounded border mt-2"/>}</div>;}

function AttemptReport({job,attempt,disabled,role}:{job:JobOrder;attempt:TestingAttempt;disabled:boolean;role:StaffRole}){
 const [busy,setBusy]=useState(false);const [error,setError]=useState('');const [approval,setApproval]=useState<InspectionApproval>();const [checked,setChecked]=useState(false);
 async function fetchApproval(){const {db}=getFirebase();const row=(await getDocFromServer(doc(db,'inspectionApprovals',attempt.id))).data();const value=row as InspectionApproval|undefined;if(value&&value.joId!==job.id)throw Error('Approval does not match this record.');setApproval(value);setChecked(true);return value;}
 async function approve(){if(!window.confirm('Approve this recorded inspection result as QC Product Test Supervisor? This does not change GOOD/NG or authorize retest.'))return;setBusy(true);setError('');try{const {db,auth}=getFirebase();const uid=auth.currentUser?.uid;if(!uid)throw Error('Sign in to approve.');await runTransaction(db,async tx=>{const staff=(await tx.get(doc(db,'staff',uid))).data();const saved=(await tx.get(doc(db,'testingAttempts',attempt.id))).data();const ref=doc(db,'inspectionApprovals',attempt.id);const existing=await tx.get(ref);if(staff?.active!==true||staff.role!=='supervisor'||saved?.joId!==job.id||saved.operatorUid===uid)throw Error('Supervisor approval requires a saved attempt by another account.');if(!existing.exists())tx.set(ref,{attemptId:attempt.id,joId:job.id,approvedByUid:uid,approvedBy:staff.displayName,approvedAt:serverTimestamp()});});await fetchApproval();}catch(cause){setError(String(cause));}finally{setBusy(false);}}
 async function download(){setBusy(true);setError('');try{const {db,auth}=getFirebase();const uid=auth.currentUser?.uid;if(!uid)throw Error('Sign in to download evidence.');const confirmed=(await getDocFromServer(doc(db,'testingAttempts',attempt.id))).data();if(!confirmed||confirmed.joId!==job.id||auth.currentUser?.uid!==uid)throw Error('Attempt unavailable.');const review=await fetchApproval();let fields:Field[]=[];if(confirmed.sheetRevisionId)fields=(await loadSheet(db,confirmed.sheetRevisionId)).fields;const {downloadInspectionRecord}=await import('../services/inspectionPdf');await downloadInspectionRecord(job,{...confirmed,id:attempt.id} as TestingAttempt,()=>auth.currentUser?.uid===uid,review,fields);}catch(cause){setError(String(cause));}finally{setBusy(false);}}
 return <div className="mt-3 space-y-2 rounded border border-slate-200 p-2"><p className="text-xs font-medium">SPV review: {approval?'Approved · '+approval.approvedBy:checked?'Pending approval':'Not checked'}</p><div className="flex flex-wrap gap-2"><button type="button" disabled={busy||disabled} className="rounded border px-3 py-1 text-xs disabled:opacity-40" onClick={()=>void download()}>{busy?'Processing…':'Download inspection record'}</button><button type="button" disabled={busy||disabled} className="rounded border px-3 py-1 text-xs disabled:opacity-40" onClick={async()=>{setBusy(true);setError('');try{await fetchApproval();}catch(cause){setError(String(cause));}finally{setBusy(false);}}}>Check approval</button>{role==='supervisor'&&!approval&&<button type="button" disabled={busy||disabled} className="rounded bg-[#142e50] text-white px-3 py-1 text-xs disabled:opacity-40" onClick={()=>void approve()}>Approve inspection record</button>}</div>{error&&<p role="alert" className="text-xs text-red-700">{error}</p>}</div>;
}
