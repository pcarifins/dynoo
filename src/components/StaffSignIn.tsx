import { useEffect, useState, type FormEvent, type ReactNode } from 'react';
import { browserLocalPersistence, signInAnonymously, browserSessionPersistence, setPersistence, signInWithEmailAndPassword, type Auth } from 'firebase/auth';
import { manualStaging } from '../services/deployment';
import { connectionDeadline } from '../services/connection';

export function AccessPage({ children }: { children: ReactNode }) {
  return (
    <main className="min-h-screen grid place-items-center bg-slate-50 p-4 text-slate-900">
      <section className="w-full max-w-md rounded-xl border border-slate-200 bg-white p-7 shadow-sm space-y-4">
        <h1 className="text-2xl font-extrabold">DynoDyn</h1>
        {children}
      </section>
    </main>
  );
}

export function StaffSignIn({ auth, sessionError }: { auth: Auth; sessionError: string }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    if (!submitting) return;
    const timer = window.setTimeout(() => setSlow(true), connectionDeadline);
    return () => window.clearTimeout(timer);
  }, [submitting]);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError('');
    setSlow(false);
    setSubmitting(true);
    try {
      await setPersistence(auth, browserSessionPersistence);
      await signInWithEmailAndPassword(auth, email.trim(), password);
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
              : 'Sign-in failed. Check your staff email and password.');
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <AccessPage>
      <h2 className="text-base font-semibold">Staff sign-in</h2>
      <form onSubmit={submit} className="space-y-4">
        <label className="block text-sm font-medium">
          Staff email
          <input className="mt-1 block w-full rounded-lg border border-slate-300 p-2" type="email"
            autoComplete="username" required value={email} onChange={(event) => setEmail(event.target.value)} />
        </label>
        <label className="block text-sm font-medium">
          Password
          <input className="mt-1 block w-full rounded-lg border border-slate-300 p-2" type="password"
            autoComplete="current-password" required value={password} onChange={(event) => setPassword(event.target.value)} />
        </label>
        {submitting && slow && <p role="alert" className="text-sm text-amber-900">Firebase Authentication is taking longer than expected. Check the network.
          <button type="button" className="ml-2 underline" onClick={() => window.location.reload()}>Reload sign-in</button>
        </p>}
        {(error || sessionError) && <p role="alert" className="text-sm text-red-700">{error || sessionError}</p>}
        <button className="rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white disabled:opacity-60" disabled={submitting}>
          {submitting ? 'Signing in…' : 'Sign in'}
        </button>
      </form>
      {manualStaging() && <button type="button" disabled={submitting} className="rounded-lg border px-4 py-2 text-sm" onClick={async () => {
        setSubmitting(true);
        try { await setPersistence(auth, browserLocalPersistence); await signInAnonymously(auth); }
        catch { setError('Device registration failed. Check the connection and staging Anonymous Authentication provider.'); }
        finally { setSubmitting(false); }
      }}>Request staging device access</button>}
    </AccessPage>
  );
}
