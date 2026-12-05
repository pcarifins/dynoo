import {useState} from 'react';
import {initializeApp,deleteApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,updatePassword} from 'firebase/auth';
import {doc,runTransaction} from 'firebase/firestore';
import {getFirebase} from '../services/firebase';
import {bulkHeader,parseStaffRoster,initialStaffPassword,minimumStaffPasswordLength,staffPasswordTable,workshopRoster,authLogin,type BulkStaffRow} from '../services/bulkStaff';

type Result=BulkStaffRow&{status:'Created'|'Failed';uid?:string;password?:string;error?:string};

export function BulkStaffSetup({disabled,onBusyChange,qaManager=false}:{disabled:boolean;onBusyChange:(busy:boolean)=>void;qaManager?:boolean}){
  const [raw,setRaw]=useState('');const [plan,setPlan]=useState<BulkStaffRow[]>([]);
  const [results,setResults]=useState<Result[]>([]);const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');const [progress,setProgress]=useState(0);
  const [reveal,setReveal]=useState('');const [showAll,setShowAll]=useState(false);const [copied,setCopied]=useState(false);const [editUsername,setEditUsername]=useState('');const [replacement,setReplacement]=useState('');const [confirmReplacement,setConfirmReplacement]=useState('');
  function closeEdit(){setEditUsername('');setReplacement('');setConfirmReplacement('');}
  async function changeInitialPassword(row:Result){
    if(busy||disabled||row.status!=='Created'||!row.password||!row.uid)return;
    const minimum=minimumStaffPasswordLength(row.role!=='operator');
    if(replacement.length<minimum||replacement!==confirmReplacement||replacement===row.password){setError('Enter and confirm a different password of at least '+minimum+' characters.');return;}
    setBusy(true);onBusyChange(true);setError('');setCopied(false);
    const {auth}=getFirebase();let secondary:ReturnType<typeof initializeApp>|undefined;
    try{
      secondary=initializeApp(auth.app.options,'initial-password-'+crypto.randomUUID());
      const temporary=initializeAuth(secondary,{persistence:inMemoryPersistence});
      if(auth.emulatorConfig)connectAuthEmulator(temporary,auth.emulatorConfig.protocol+'://'+auth.emulatorConfig.host+':'+auth.emulatorConfig.port);
      const account=(await signInWithEmailAndPassword(temporary,authLogin(row.username),row.password)).user;
      if(account.uid!==row.uid)throw Error('Account identity mismatch.');
      await updatePassword(account,replacement);
      setResults(old=>old.map(r=>r.uid===row.uid?{...r,password:replacement}:r));
      closeEdit();
    }catch{setError('Password change failed. The original credentials may be outdated. Verify sign-in before retrying.');}
    finally{setBusy(false);onBusyChange(false);if(secondary)await deleteApp(secondary);}
  }
  function preview(){
    setError('');setPlan([]);
    try{const rows=parseStaffRoster(raw);if(qaManager&&rows.some(r=>r.role==='qaMaster'))throw Error('QA Master can provision operator and supervisor accounts only.');setPlan(rows);}catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
  }
  async function provision(){
    if(!plan.length||busy||disabled)return;
    if(!window.confirm('Create '+plan.length+' workstation / role accounts with these exact roles and station permissions? Existing accounts will not be overwritten.'))return;
    setBusy(true);onBusyChange(true);setError('');setResults([]);setProgress(0);setShowAll(false);setCopied(false);setReveal('');
    const {auth,db}=getFirebase();
    let secondary:ReturnType<typeof initializeApp>|undefined;
    try{
      secondary=initializeApp(auth.app.options,'bulk-staff-'+crypto.randomUUID());
      const temporary=initializeAuth(secondary,{persistence:inMemoryPersistence});
      if(auth.emulatorConfig)connectAuthEmulator(temporary,auth.emulatorConfig.protocol+'://'+auth.emulatorConfig.host+':'+auth.emulatorConfig.port);
      for(const row of plan){
        let uid:string|undefined;
        const password=initialStaffPassword(row.role!=='operator');
        try{
          uid=(await createUserWithEmailAndPassword(temporary,authLogin(row.username),password)).user.uid;
          if(uid===auth.currentUser?.uid)throw Error('Cannot replace administrator profile.');
          const target=doc(db,'staff',uid);
          await runTransaction(db,async tx=>{
            if((await tx.get(target)).exists())throw Error('Staff profile exists; not overwritten.');
            tx.set(target,{active:true,displayName:row.name,role:row.role,stationCodes:row.stationCodes});
          });
          setResults(old=>[...old,{...row,uid,status:'Created',password}]);
        }catch(cause){
          const code=(cause as {code?:string}).code??'';
          const reason=code==='auth/email-already-in-use'?'Username already registered; unchanged.':
            code==='auth/too-many-requests'?'Firebase rate limit. Remaining rows not attempted.':
            cause instanceof Error?cause.message:String(cause);
          setResults(old=>[...old,{...row,uid,status:'Failed',error:reason}]);
          if(code==='auth/too-many-requests'||code==='permission-denied'||code==='auth/network-request-failed'){setError(reason+' Review results before retrying.');break;}
        }finally{setProgress(n=>n+1);}
      }
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);onBusyChange(false);setPlan([]);if(secondary)await deleteApp(secondary);}
  }
  return <section className="rounded-xl border bg-white p-4 space-y-3">
    <h3 className="font-bold text-slate-900">Bulk Staff Setup</h3>
    <p className="text-sm text-slate-600">Load the standard workshop preset to provision workstation accounts. No personal name or email required. Edit the roster only when necessary. Each account has a separate password and assigned role/workstation.</p>
    <button type="button" className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm" disabled={busy||disabled||results.some(r=>r.password)} onClick={()=>{const roster=parseStaffRoster(workshopRoster()).filter(r=>!qaManager||r.role!=='qaMaster');const preset=[bulkHeader,...roster.map(r=>[r.name,r.username,r.role,r.stationCodes.join(';')].join('\t'))].join('\n');setRaw(preset);setPlan(roster);setError('');}}>Load standard workshop accounts ({qaManager?11:12})</button>
    <button type="button" className="rounded border px-3 py-2 text-sm" disabled={busy||disabled} onClick={async()=>{try{await navigator.clipboard.writeText(bulkHeader);}catch{setError('Clipboard unavailable. Copy the column labels manually.');}}}>Copy Excel header</button>
    <label className="block text-sm">Paste staff roster
      <textarea className="block w-full h-32 mt-1 rounded border p-2 text-sm font-mono" value={raw} disabled={busy||disabled||results.some(r=>r.password)} placeholder={bulkHeader} onChange={e=>{setRaw(e.target.value);setPlan([]);setError('');}}/>
    </label>
    <button type="button" className="rounded border px-3 py-2 text-sm" disabled={busy||disabled||results.some(r=>r.password)} onClick={preview}>Validate roster</button>
    {!!plan.length&&<div className="space-y-2"><p className="text-sm font-semibold">{plan.length} valid rows · Review before creating</p><div className="overflow-auto max-h-72"><table className="w-full text-xs text-left"><thead><tr>{['Account label','Username','Role','Workstations'].map(h=><th key={h} className="p-2">{h}</th>)}</tr></thead><tbody>{plan.map(r=><tr key={r.username} className="border-t"><td className="p-2">{r.name}</td><td className="p-2">{r.username}</td><td className="p-2">{r.role}</td><td className="p-2">{r.stationCodes.join(', ')||'—'}</td></tr>)}</tbody></table></div>
      <button type="button" className="rounded-lg bg-slate-900 text-white px-4 py-2 disabled:opacity-50" disabled={busy||disabled} onClick={()=>void provision()}>Create {plan.length} staff accounts</button>
    </div>}
    {busy&&<p role="status" className="text-sm">Processed {progress} / {plan.length}</p>}
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}
    {!!results.length&&<div className="space-y-2"><p className="font-semibold text-sm">{results.filter(r=>r.status==='Created').length} created · {results.filter(r=>r.status==='Failed').length} failed</p>
      <p className="text-xs text-slate-600">Passwords are available only in this page session. Store them in an approved password manager before leaving. Username accounts have no email inbox; email reset is not available. Failed rows with Auth UID can be recovered in the individual form. Existing accounts are not overwritten. After signing in, open the account menu and select Change password to set your own password.</p>
      {results.some(r=>r.status==='Created'&&r.password)&&<div className="flex flex-wrap items-center gap-2"><button type="button" disabled={busy} className="rounded border px-3 py-2 text-sm" onClick={()=>{setShowAll(v=>!v);setReveal('');}}>{showAll?'Hide all passwords':'Show all passwords'}</button><button type="button" disabled={busy} className="rounded bg-slate-900 text-white px-3 py-2 text-sm" onClick={async()=>{if(!window.confirm('Copy all newly created credentials to the clipboard? Paste into an approved secure password manager, then clear your clipboard.'))return;try{await navigator.clipboard.writeText(staffPasswordTable(results));setCopied(true);}catch{setError('Clipboard unavailable. Use Show all passwords and record them securely.');}}}>Copy all credentials</button>{copied&&<span role="status" className="text-xs text-emerald-700">Credentials copied. Clear clipboard after secure storage.</span>}</div>}
      {results.map(r=><div key={r.username} className="border rounded p-2 text-sm flex flex-wrap gap-2 items-center"><div className="flex-1"><b>{r.name}</b><p>{r.username} · {r.status}</p>{r.error&&<p className="text-red-700">{r.error}{r.uid?' · Auth UID: '+r.uid:''}</p>}</div>{r.password&&<><button type="button" className="rounded border px-3 py-1" disabled={showAll} onClick={()=>setReveal(old=>old===r.username?'':r.username)}>{showAll?'Password shown':reveal===r.username?'Hide password':'Show initial password'}</button>{(showAll||reveal===r.username)&&<code className="select-all">{r.password}</code>}<button type="button" className="rounded border px-3 py-1" onClick={async()=>{try{await navigator.clipboard.writeText(r.password!);}catch{setError('Clipboard unavailable. Reveal and record the password securely.');}}}>Copy initial password</button><button type="button" className="rounded border px-3 py-1" disabled={busy||disabled} onClick={()=>{closeEdit();setEditUsername(r.username);setError('');}}>Change initial password</button>{editUsername===r.username&&<form className="w-full space-y-2 border-t pt-2" onSubmit={e=>{e.preventDefault();void changeInitialPassword(r);}}><label className="block">New initial password<input className="block w-full rounded border p-2" type="password" autoComplete="new-password" required minLength={minimumStaffPasswordLength(r.role!=='operator')} value={replacement} onChange={e=>setReplacement(e.target.value)} disabled={busy}/></label><label className="block">Confirm initial password<input className="block w-full rounded border p-2" type="password" autoComplete="new-password" required value={confirmReplacement} onChange={e=>setConfirmReplacement(e.target.value)} disabled={busy}/></label><div className="flex gap-2"><button type="submit" disabled={busy||disabled} className="rounded bg-slate-900 text-white px-3 py-1">Save initial password</button><button type="button" disabled={busy} onClick={closeEdit}>Cancel</button></div><p className="text-xs text-slate-600">Available only while the original password is known in this session. Copy the updated credentials again after saving.</p></form>}</>}</div>)}
      <button type="button" disabled={busy} className="rounded border px-3 py-2 text-sm" onClick={()=>{if(window.confirm('Clear all result details and initial passwords? Accounts remain active.')){setResults([]);setRaw('');setError('');setReveal('');setShowAll(false);setCopied(false);closeEdit();}}}>Clear results and passwords</button>
    </div>}
  </section>;
}
