import {ThemeToggle} from './Theme';
import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { initializeApp, deleteApp } from 'firebase/app';
import { initializeAuth, inMemoryPersistence, updateCurrentUser, connectAuthEmulator, browserLocalPersistence, signInAnonymously, browserSessionPersistence, setPersistence, signInWithEmailAndPassword, sendPasswordResetEmail, type Auth } from 'firebase/auth';
import { manualStaging } from '../services/deployment';
import { connectionDeadline } from '../services/connection';
import {authLogin,usernameDomain} from '../services/bulkStaff';
import { QualityGateHub } from './QualityGateHub';

export function AccessPage({ children, hub }: { children: ReactNode; hub?: ReactNode }) {
  return (
    <main className="min-h-screen grid place-items-center bg-slate-50 p-4 text-slate-900">
      <section className={hub?"w-full max-w-6xl rounded-xl border border-slate-200 bg-white p-4 sm:p-6 shadow-sm space-y-5":"w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 shadow-sm space-y-4"}>
        <div className="border-b border-slate-200 pb-4"><div className="flex justify-end"><ThemeToggle/></div><p className="text-xs font-bold tracking-widest text-slate-500 uppercase">QA · Workshop control</p><h1 className="text-3xl font-extrabold text-slate-900">DynoDyn <span className="text-slate-500">V2.1</span></h1><p className="text-sm text-slate-600">Quality inspection and testing workspace</p></div>
        {hub?<div className="grid lg:grid-cols-[minmax(0,1.5fr)_minmax(0,1fr)] gap-6 items-start">{hub}<div className="rounded-xl border border-slate-200 p-4 space-y-4">{children}</div></div>:children}
      </section>
    </main>
  );
}

export function StaffSignIn({ auth, sessionError, renewRole }: { auth: Auth; sessionError: string; renewRole?: string }) {
  const [role, setRole] = useState(renewRole || 'operator');
  const [pin, setPin] = useState('');
  const [named, setNamed] = useState(!renewRole && !auth.currentUser?.isAnonymous);
  const [remember,setRemember]=useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);
  const [resetMessage,setResetMessage]=useState('');

  useEffect(() => {
    if (!submitting) return;
    const timer = window.setTimeout(() => setSlow(true), connectionDeadline);
    return () => window.clearTimeout(timer);
  }, [submitting]);

  async function submitPin(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSubmitting(true); setSlow(false); setError('');
    const app = initializeApp(auth.app.options, 'pin-' + crypto.randomUUID());
    try {
      const temporary = initializeAuth(app,{persistence:inMemoryPersistence});
      if (auth.emulatorConfig) connectAuthEmulator(temporary, auth.emulatorConfig.protocol+'://'+auth.emulatorConfig.host+':'+auth.emulatorConfig.port);
      const user = role === 'operator' || renewRole ? auth.currentUser : (await signInAnonymously(temporary)).user;
      if (!user?.isAnonymous) throw new Error('Register this browser before entering the operator PIN.');
      const response = await fetch('/api/pin',{method:'POST',headers:{'Content-Type':'application/json'},
        body:JSON.stringify({role,pin,renew:!!renewRole,idToken:await user.getIdToken()}),signal:AbortSignal.timeout(30000)});
      const body = await response.json().catch(() => ({}));
      if (!response.ok || body.message !== 'Authorized') {
        throw new Error(body.message || 'PIN service unavailable. Retry sign-in.');
      }
      await setPersistence(auth,browserLocalPersistence);
      if (!renewRole && role !== 'operator') await updateCurrentUser(auth,user);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Network error. Retry sign-in.'); }
    finally { setPin(''); setSubmitting(false); await deleteApp(app); }
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSlow(false);
    setSubmitting(true);
    try {
      await setPersistence(auth, remember?browserLocalPersistence:browserSessionPersistence);
      await signInWithEmailAndPassword(auth, authLogin(email), password);
    } catch (cause) {
      const code = (cause as { code?: string }).code;
      setError(code === 'auth/network-request-failed'
        ? 'Firebase Authentication is unreachable. Check your connection and try again.'
        : code === 'auth/too-many-requests'
          ? 'Too many sign-in attempts. Try again later.'
          : code === 'auth/operation-not-allowed'
            ? 'Email/password sign-in is disabled in this Firebase project.'
            : code === 'auth/invalid-api-key'
              ? 'Firebase rejected the configured API key. Contact your administrator.'
              : 'Sign-in failed. Check your username and password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AccessPage hub={named?<QualityGateHub username={email} disabled={submitting} onChoose={value=>{setEmail(value);setPassword('');setError('');setResetMessage('');}}/>:undefined}>
      {!named && role==='operator' && !auth.currentUser && <button type="button" disabled={submitting} onClick={async()=>{
        setSubmitting(true);
        try {await setPersistence(auth,browserLocalPersistence);await signInAnonymously(auth);}
        catch {setError('Device registration failed. Check the connection and retry.');}
        finally {setSubmitting(false);}
      }}>Register operator device</button>}
      {!named && auth.currentUser?.isAnonymous && role==='operator' && <p>Device UID <code className="break-all">{auth.currentUser.uid}</code></p>}
      {!named && <form className="space-y-4" onSubmit={submitPin}>
        {renewRole && <p>Session expired. Enter your PIN to continue with the same testing identity.</p>}
        <fieldset disabled={submitting || !!renewRole || !!auth.currentUser?.isAnonymous}><legend>Workshop role</legend>
          <div className="flex flex-wrap gap-2">{['supervisor','operator','monitoring'].map(value =>
            <button type="button" key={value} aria-pressed={role===value} onClick={()=>setRole(value)}
              className={'rounded border px-3 py-2 capitalize '+(role===value?'bg-slate-900 text-white':'')}>{value}</button>)}</div>
        </fieldset>
        <label className="block">Role PIN<input className="block w-full rounded border p-2" type="password" inputMode="numeric"
          autoComplete="off" required pattern="[0-9]{6,16}" maxLength={16} value={pin} onChange={e=>setPin(e.target.value)}/></label>
        <button className="rounded bg-slate-900 text-white px-4 py-2" disabled={submitting}>{submitting?'Checking access…':'Enter Workspace'}</button>
        {(error || sessionError || slow) && <p role="alert">{error || sessionError || 'Checking Firebase connectivity…'}</p>}
      </form>}
      {auth.currentUser?.isAnonymous && <button onClick={()=>auth.signOut()}>Sign out</button>}
      {!renewRole && manualStaging() && <button disabled={submitting} onClick={()=>{setNamed(!named);setError('');setPin('');}}>
        {named?'Legacy workshop PIN sign-in':'Username/password sign-in'}</button>}
      {named && <><h2 className="text-base font-semibold">Staff sign-in</h2>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Username or existing email
          <input className="mt-1 block w-full rounded-lg border border-slate-300 p-2" type="text" autoCapitalize="none" spellCheck={false} placeholder="opt-glt-eng"
            autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Password
          <input className="mt-1 block w-full rounded-lg border border-slate-300 p-2" type="password"
            autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={remember} onChange={e=>setRemember(e.target.checked)}/> Keep me signed in on this trusted device</label>
        {submitting && slow && <p role="alert" className="text-sm text-amber-900">Firebase Authentication is taking longer than expected. Check the network.
          <button type="button" className="ml-2 underline" onClick={() => window.location.reload()}>Reload sign-in</button>
        </p>}
        {(error || sessionError) && <p role="alert" className="text-sm text-red-700">{error || sessionError}</p>}
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
        <button type="button" disabled={submitting||!email.trim()} className="block text-sm underline text-slate-600" onClick={async()=>{
          setSubmitting(true);setError('');setResetMessage('');
          if(!email.includes('@')||email.toLowerCase().trim().endsWith('@'+usernameDomain)){setResetMessage('Workshop usernames have no email inbox. Contact the administrator for access recovery.');setSubmitting(false);return;}
          try{await sendPasswordResetEmail(auth,email.trim());setResetMessage('If the address belongs to an account, check your inbox for password reset instructions.');}
          catch(cause){const code=(cause as {code?:string}).code;setResetMessage(code==='auth/user-not-found'?'If the address belongs to an account, check your inbox for password reset instructions.':'Password reset could not be requested. Check your email address and connection or contact your administrator.');}
          finally{setSubmitting(false);}
        }}>Forgot password?</button>
        {resetMessage&&<p role="status" className="text-sm text-slate-700">{resetMessage}</p>}
      </form></>}
      {manualStaging() && named && <button type="button" disabled={submitting} className="rounded-lg border px-4 py-2 text-sm" onClick={async () => {
        setSubmitting(true);
        try { await setPersistence(auth, browserLocalPersistence); await signInAnonymously(auth); }
        catch { setError('Device registration failed. Check the connection and staging Anonymous Authentication provider.'); }
        finally { setSubmitting(false); }
      }}>Request staging device access</button>}
    </AccessPage>
  );
}
