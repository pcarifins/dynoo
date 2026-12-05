import {useState,type FormEvent} from 'react';
import {EmailAuthProvider,reauthenticateWithCredential,updatePassword} from 'firebase/auth';
import {getFirebase} from '../services/firebase';
import {initialStaffPassword,minimumStaffPasswordLength} from '../services/bulkStaff';
export function ChangePassword({disabled,privileged=false}:{disabled:boolean;privileged?:boolean}){
  const [open,setOpen]=useState(false);const [current,setCurrent]=useState('');
  const [next,setNext]=useState('');const [confirm,setConfirm]=useState('');
  const [visible,setVisible]=useState(false);const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');const [message,setMessage]=useState('');
  const minimum=minimumStaffPasswordLength(privileged);
  async function submit(e:FormEvent){
    e.preventDefault();setError('');setMessage('');
    const user=getFirebase().auth.currentUser;
    if(disabled||busy||!user?.email||user.isAnonymous)return;
    if(next.length<minimum||next!==confirm||next===current){setError('Use a new password of at least '+minimum+' characters and confirm it.');return;}
    setBusy(true);
    try{
      await reauthenticateWithCredential(user,EmailAuthProvider.credential(user.email,current));
      await updatePassword(user,next);
      setCurrent('');setNext('');setConfirm('');setVisible(false);setOpen(false);
      setMessage('Password changed. Use your new password on every device.');
    }catch(cause){
      const code=(cause as {code?:string}).code;
      setError(code==='auth/weak-password'?'The new password does not meet Firebase policy.':code==='auth/too-many-requests'?'Too many attempts. Try again later.':code==='auth/network-request-failed'?'Network unavailable. Verify your connection before retrying.':'Password change failed. Check the current password and try again.');
    }finally{setBusy(false);}
  }
  return <div className="border-t mt-2 pt-2">
    <button type="button" disabled={disabled||busy} className="block underline py-1" onClick={()=>{setOpen(!open);setCurrent('');setNext('');setConfirm('');setVisible(false);setError('');setMessage('');}}>Change password</button>
    {open&&<form onSubmit={submit} className="space-y-2 text-sm">
      <label className="block">Current password<input required type="password" autoComplete="current-password" className="block w-full rounded border p-1" value={current} onChange={e=>setCurrent(e.target.value)}/></label>
      <label className="block">New password<input required minLength={minimum} type={visible?'text':'password'} autoComplete="new-password" className="block w-full rounded border p-1" value={next} onChange={e=>setNext(e.target.value)}/></label>
      <button type="button" disabled={busy} className="underline" onClick={()=>{const value=initialStaffPassword(privileged);setNext(value);setConfirm(value);setVisible(true);}}>Generate easy-to-type password</button>
      <label className="block">Confirm new password<input required minLength={minimum} type={visible?'text':'password'} autoComplete="new-password" className="block w-full rounded border p-1" value={confirm} onChange={e=>setConfirm(e.target.value)}/></label>
      <label className="flex items-center gap-1"><input type="checkbox" checked={visible} onChange={e=>setVisible(e.target.checked)}/> Show new password</label>
      <p className="text-xs text-slate-600">Save the new password securely before updating. Do not reuse another account's password.</p>
      <button disabled={busy||disabled} className="rounded bg-slate-900 text-white px-2 py-1">Update password</button>
      {error&&<p role="alert" className="text-red-700">{error}</p>}
    </form>}
    {message&&<p role="status" className="text-emerald-700">{message}</p>}
  </div>;
}
