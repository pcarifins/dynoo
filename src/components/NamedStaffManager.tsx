import {useEffect,useState,type FormEvent} from 'react';
import {initializeApp,deleteApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,createUserWithEmailAndPassword} from 'firebase/auth';
import {collection,doc,onSnapshot,runTransaction,updateDoc,type DocumentData} from 'firebase/firestore';
import {getFirebase} from '../services/firebase';
import {testingStations} from '../services/stationAccess';
import {BulkStaffSetup} from './BulkStaffSetup';
import {authLogin,normalizeUsername,minimumStaffPasswordLength} from '../services/bulkStaff';
import type {StaffRole} from '../types';

export function NamedStaffManager({managerRole='admin'}:{managerRole?:StaffRole}){
  const [name,setName]=useState('');const [email,setEmail]=useState('');const [password,setPassword]=useState('');
  const [existingUid,setExistingUid]=useState('');const [role,setRole]=useState<StaffRole>('operator');
  const [stations,setStations]=useState<string[]>([]);const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');const [error,setError]=useState('');
  const [rows,setRows]=useState<DocumentData[]>([]);
  const [bulkBusy,setBulkBusy]=useState(false);
  useEffect(()=>{
    const {db}=getFirebase();
    return onSnapshot(collection(db,'staff'),{includeMetadataChanges:true},snap=>{
      if(!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites)setRows(snap.docs.map((d):DocumentData=>({...d.data(),uid:d.id})).filter(d=>d.manualOnly!==true&&d.uatOnly!==true));
    },cause=>setError(cause.message));
  },[]);
  async function submit(e:FormEvent){
    e.preventDefault();setBusy(true);setMessage('');setError('');
    const {auth,db}=getFirebase();let uid=existingUid.trim();let secondary:ReturnType<typeof initializeApp>|undefined;
    try{
      if(role==='operator'&&!stations.length)throw Error('Select at least one authorized workstation.');
      if(!name.trim())throw Error('Enter a staff name.');
      if(!uid){
        if(password.length<minimumStaffPasswordLength(role!=='operator'))throw Error('Password is too short for this role.');
        secondary=initializeApp(auth.app.options,'staff-provision-'+crypto.randomUUID());
        const temporary=initializeAuth(secondary,{persistence:inMemoryPersistence});
        if(auth.emulatorConfig)connectAuthEmulator(temporary,auth.emulatorConfig.protocol+'://'+auth.emulatorConfig.host+':'+auth.emulatorConfig.port);
        uid=(await createUserWithEmailAndPassword(temporary,authLogin(normalizeUsername(email)),password)).user.uid;
      }
      if(uid===auth.currentUser?.uid)throw Error('Cannot replace your own administrator profile.');
      await runTransaction(db,async tx=>{
        const ref=doc(db,'staff',uid);
        if((await tx.get(ref)).exists())throw Error('A staff profile already exists. It was not changed.');
        tx.set(ref,{active:true,displayName:name.trim(),role,stationCodes:role==='operator'?stations:[]});
      });
      setMessage('Named staff account authorized. Sign in from any device with the username and password.');
      setName('');setEmail('');setExistingUid('');setStations([]);
    }catch(cause){setError((cause instanceof Error?cause.message:String(cause))+(uid?' · Auth UID: '+uid+' (retain for recovery; no existing profile overwritten)':''));}
    finally{setPassword('');setBusy(false);if(secondary)await deleteApp(secondary);}
  }
  async function toggle(row:DocumentData){
    if(row.role==='admin'||(managerRole==='qaMaster'&&row.role==='qaMaster')||!window.confirm(row.active?'Confirm there are no active attempts owned by this staff member before deactivation.':'Restore this named staff account?'))return;
    setBusy(true);setError('');
    try{
      const {db}=getFirebase();
      await updateDoc(doc(db,'staff',row.uid),{active:!row.active});
      setMessage(row.active?'Named staff access deactivated; history retained.':'Named staff access restored.');
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}
    finally{setBusy(false);}
  }
  return <section className="rounded-xl border border-slate-200 bg-slate-50 p-4 space-y-3">
    <h2 className="text-lg font-bold text-slate-900">Provision workstation / role account</h2>
    <p className="text-sm text-slate-600">No browser registration. Use the standard workshop preset below for all station accounts. QA Master manages workstation accounts. Existing historical identities are preserved. Shared station accounts identify the workstation, not individual people.</p>
    <BulkStaffSetup disabled={busy} onBusyChange={setBulkBusy} qaManager={managerRole==='qaMaster'}/>
    <details><summary className="cursor-pointer text-sm font-medium">Add individual account / recover Auth UID</summary>
    <form onSubmit={submit} className="space-y-3"><fieldset disabled={busy||bulkBusy} className="space-y-3">
      <label className="block text-sm">Account label<input className="block w-full rounded border p-2" value={name} required maxLength={120} onChange={e=>setName(e.target.value)}/></label>
      <label className="block text-sm">Existing Auth UID (optional, for recovery)<input className="block w-full rounded border p-2" value={existingUid} onChange={e=>setExistingUid(e.target.value)}/></label>
      {!existingUid.trim()&&<div className="grid sm:grid-cols-2 gap-2"><label className="block text-sm">Username<input type="text" autoCapitalize="none" spellCheck={false} required className="block w-full rounded border p-2" value={email} onChange={e=>setEmail(e.target.value)}/></label><label className="block text-sm">Initial password<input type="password" autoComplete="new-password" required minLength={minimumStaffPasswordLength(role!=='operator')} className="block w-full rounded border p-2" value={password} onChange={e=>setPassword(e.target.value)}/></label></div>}
      <label className="block text-sm">Role<select className="block w-full rounded border p-2" value={role} onChange={e=>setRole(e.target.value as StaffRole)}>
        {(managerRole==='qaMaster'?['operator','supervisor']:['operator','supervisor','qaMaster']).map(r=><option key={r}>{r}</option>)}
      </select></label>
      {role==='operator'&&<fieldset className="grid grid-cols-2 sm:grid-cols-5 gap-2"><legend>Authorized workstations</legend>
        {testingStations.map(code=><label key={code} className="rounded border bg-white p-2 text-sm"><input type="checkbox" checked={stations.includes(code)} onChange={e=>setStations(old=>e.target.checked?[...old,code]:old.filter(s=>s!==code))}/> {code}</label>)}
      </fieldset>}
      <button disabled={busy} className="rounded-lg bg-slate-900 text-white px-4 py-2 disabled:opacity-50">{busy?'Provisioning…':'Create account'}</button>
    </fieldset></form></details>
    {error&&<p role="alert" className="text-sm text-red-700">{error}</p>}{message&&<p role="status" className="text-sm text-emerald-700">{message}</p>}
    <h3 className="font-semibold pt-3 border-t">Workstation and role accounts</h3>
    {rows.map(row=><div key={row.uid} className="flex flex-wrap items-center gap-2 rounded-lg bg-white border p-3 text-sm"><div className="flex-1"><b>{row.displayName}</b><p>{row.role} · {row.active?'Active':'Inactive'}</p><p>{Array.isArray(row.stationCodes)?row.stationCodes.join(', '):''}</p></div>{row.role!=='admin'&&!(managerRole==='qaMaster'&&row.role==='qaMaster')&&<button className="rounded border px-3 py-1" disabled={busy||bulkBusy} onClick={()=>void toggle(row)}>{row.active?'Deactivate':'Restore'}</button>}</div>)}
  </section>;
}
