import {useEffect,useState,type FormEvent} from 'react';
import {initializeApp,deleteApp} from 'firebase/app';
import {initializeAuth,inMemoryPersistence,connectAuthEmulator,createUserWithEmailAndPassword,signInWithEmailAndPassword,updatePassword} from 'firebase/auth';
import {collection,doc,onSnapshot,runTransaction,updateDoc,type DocumentData} from 'firebase/firestore';
import {getFirebase} from '../services/firebase';
import {testingStations} from '../services/stationAccess';
import {BulkStaffSetup} from './BulkStaffSetup';
import {authLogin,normalizeUsername,minimumStaffPasswordLength,initialStaffPassword} from '../services/bulkStaff';
import type {StaffRole} from '../types';

export function NamedStaffManager({managerRole='admin'}:{managerRole?:StaffRole}){
  const [name,setName]=useState('');const [email,setEmail]=useState('');const [password,setPassword]=useState('');
  const [existingUid,setExistingUid]=useState('');const [role,setRole]=useState<StaffRole>('operator');
  const [stations,setStations]=useState<string[]>([]);const [busy,setBusy]=useState(false);
  const [message,setMessage]=useState('');const [error,setError]=useState('');
  const [rows,setRows]=useState<DocumentData[]>([]);
  const [bulkBusy,setBulkBusy]=useState(false);
  const [editUid,setEditUid]=useState('');const [editName,setEditName]=useState('');const [editRole,setEditRole]=useState<StaffRole>('operator');const [editStations,setEditStations]=useState<string[]>([]);
  const [passwordUid,setPasswordUid]=useState('');const [passwordUsername,setPasswordUsername]=useState('');const [oldPassword,setOldPassword]=useState('');const [newPassword,setNewPassword]=useState('');const [confirmPassword,setConfirmPassword]=useState('');
  const [showNew,setShowNew]=useState(false);
  function clearPassword(){setPasswordUid('');setPasswordUsername('');setOldPassword('');setNewPassword('');setConfirmPassword('');setShowNew(false);}
  function canManage(row:DocumentData){return ['operator','supervisor'].includes(row.role)&&row.uid!==getFirebase().auth.currentUser?.uid;}
  function openEdit(row:DocumentData){clearPassword();setEditUid(row.uid);setEditName(row.displayName);setEditRole(row.role);setEditStations(Array.isArray(row.stationCodes)?row.stationCodes:[]);setError('');setMessage('');}
  async function saveEdit(e:FormEvent,row:DocumentData){
    e.preventDefault();if(busy||bulkBusy||!canManage(row))return;
    if(!editName.trim()||!['operator','supervisor'].includes(editRole)||(editRole==='operator'&&!editStations.length)){setError('Enter a label and valid role/workstation.');return;}
    if(row.active&&(editRole!==row.role||JSON.stringify(editStations)!==JSON.stringify(row.stationCodes))){setError('Deactivate the account after completing active work before changing role or workstation.');return;}
    setBusy(true);setError('');setMessage('');
    try{const {db}=getFirebase();await runTransaction(db,async tx=>{
      const target=doc(db,'staff',row.uid);const snap=await tx.get(target);const data=snap.data();
      if(!data||!['operator','supervisor'].includes(data.role)||data.manualOnly||data.uatOnly)throw Error('Account is no longer eligible.');
      if(data.active!==row.active||data.role!==row.role||JSON.stringify(data.stationCodes)!==JSON.stringify(row.stationCodes))throw Error('Account changed. Refresh the edit form.');
      tx.update(target,{displayName:editName.trim(),role:editRole,stationCodes:editRole==='operator'?editStations:[]});
    });setEditUid('');setMessage('Account profile updated; UID retained.');}catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}
  }
  async function changeStaffPassword(e:FormEvent,row:DocumentData){
    e.preventDefault();if(busy||bulkBusy||!canManage(row)||passwordUid!==row.uid)return;
    if(newPassword.length<minimumStaffPasswordLength(row.role!=='operator')||newPassword!==confirmPassword||newPassword===oldPassword){setError('Enter and confirm a different password meeting the minimum length.');return;}
    setBusy(true);setError('');setMessage('');let secondary:ReturnType<typeof initializeApp>|undefined;
    try{const {auth}=getFirebase();secondary=initializeApp(auth.app.options,'managed-password-'+crypto.randomUUID());
      const temporary=initializeAuth(secondary,{persistence:inMemoryPersistence});
      if(auth.emulatorConfig)connectAuthEmulator(temporary,auth.emulatorConfig.protocol+'://'+auth.emulatorConfig.host+':'+auth.emulatorConfig.port);
      const target=(await signInWithEmailAndPassword(temporary,authLogin(normalizeUsername(passwordUsername)),oldPassword)).user;
      if(target.uid!==row.uid)throw Error('Username does not match the selected account.');
      await updatePassword(target,newPassword);clearPassword();setMessage('Staff password changed; UID retained. Distribute the new password securely.');
    }catch{setError('Password change failed. Check the selected username, current password and Firebase password policy.');}
    finally{setBusy(false);if(secondary)await deleteApp(secondary);}
  }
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
    {rows.map(row=><div key={row.uid} className="flex flex-wrap items-center gap-2 rounded-lg bg-white border p-3 text-sm"><div className="flex-1"><b>{row.displayName}</b><p>{row.role} · {row.active?'Active':'Inactive'}</p><p>{Array.isArray(row.stationCodes)?row.stationCodes.join(', '):''}</p></div>{canManage(row)&&<><button type="button" className="rounded border px-3 py-1" disabled={busy||bulkBusy} onClick={()=>openEdit(row)}>Edit account</button><button type="button" className="rounded border px-3 py-1" disabled={busy||bulkBusy} onClick={()=>{setEditUid('');clearPassword();setPasswordUid(row.uid);setError('');setMessage('');}}>Change staff password</button></>}{row.role!=='admin'&&!(managerRole==='qaMaster'&&row.role==='qaMaster')&&<button className="rounded border px-3 py-1" disabled={busy||bulkBusy} onClick={()=>void toggle(row)}>{row.active?'Deactivate':'Restore'}</button>}
      {editUid===row.uid&&canManage(row)&&<form className="w-full border-t pt-2 space-y-2" onSubmit={e=>void saveEdit(e,row)}><fieldset disabled={busy||bulkBusy} className="space-y-2"><label className="block">Edit account label<input required maxLength={120} className="block w-full rounded border p-2" value={editName} onChange={e=>setEditName(e.target.value)}/></label><label className="block">Edit role<select disabled={row.active} className="block w-full rounded border p-2" value={editRole} onChange={e=>{setEditRole(e.target.value as StaffRole);setEditStations([]);}}><option value="operator">operator</option><option value="supervisor">supervisor</option></select></label>{editRole==='operator'&&<fieldset disabled={row.active} className="flex flex-wrap gap-2"><legend>Edit workstations</legend>{testingStations.map(code=><label key={code}><input type="checkbox" checked={editStations.includes(code)} onChange={e=>setEditStations(old=>e.target.checked?[...old,code]:old.filter(s=>s!==code))}/> {code}</label>)}</fieldset>}<p className="text-xs text-slate-600">Complete active work and deactivate before changing role or workstation.</p><button type="submit" className="rounded bg-slate-900 text-white px-3 py-1">Save account</button> <button type="button" onClick={()=>setEditUid('')}>Cancel</button></fieldset></form>}
      {passwordUid===row.uid&&canManage(row)&&<form className="w-full border-t pt-2 space-y-2" onSubmit={e=>void changeStaffPassword(e,row)}><fieldset disabled={busy||bulkBusy} className="space-y-2"><p className="text-xs text-slate-600">Requires the current staff password. Forgotten-password recovery requires authorized Firebase administration.</p><label className="block">Staff username<input required className="block w-full rounded border p-2" autoComplete="off" value={passwordUsername} onChange={e=>setPasswordUsername(e.target.value)}/></label><label className="block">Current staff password<input required type="password" autoComplete="off" className="block w-full rounded border p-2" value={oldPassword} onChange={e=>setOldPassword(e.target.value)}/></label><label className="block">New staff password<input required minLength={minimumStaffPasswordLength(row.role!=='operator')} type={showNew?'text':'password'} autoComplete="new-password" className="block w-full rounded border p-2" value={newPassword} onChange={e=>setNewPassword(e.target.value)}/></label><button type="button" className="underline" onClick={()=>{const p=initialStaffPassword(row.role!=='operator');setNewPassword(p);setConfirmPassword(p);setShowNew(true);}}>Generate staff password</button><label className="block">Confirm staff password<input required type={showNew?'text':'password'} autoComplete="new-password" className="block w-full rounded border p-2" value={confirmPassword} onChange={e=>setConfirmPassword(e.target.value)}/></label><label className="block"><input type="checkbox" checked={showNew} onChange={e=>setShowNew(e.target.checked)}/> Show new password</label><button type="submit" className="rounded bg-slate-900 text-white px-3 py-1">Save staff password</button> <button type="button" onClick={clearPassword}>Cancel</button></fieldset></form>}
      </div>)}
  </section>;
}
