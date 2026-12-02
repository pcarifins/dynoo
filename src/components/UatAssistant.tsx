import { useState } from 'react';
import { formatFirestoreTimestamp } from '../services/db';
import { actorLabels, actors, runStagingUat, stationPlan, verifyStagingUatAccount, type AccountResult, type Actor, type Credentials, type Result } from '../services/uat';
import type { ChecksheetTemplate, Workstation } from '../types';

export function UatAssistant({ stations, templates }: { stations: Workstation[]; templates: ChecksheetTemplate[] }) {
  const [credentials, setCredentials] = useState(() => Object.fromEntries(actors.map((actor) => [actor, { email: '', password: '' }])) as Credentials);
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [accounts, setAccounts] = useState<Partial<Record<Actor, AccountResult>>>({});
  let plan: ReturnType<typeof stationPlan> | undefined;
  try { plan = stationPlan(stations); } catch { /* Master data may still be loading. */ }

  const reportAccount = (row: AccountResult) => setAccounts((previous) => ({ ...previous, [row.actor]: row }));
  const ready = (actor: Actor) => Boolean(credentials[actor].email.trim() && credentials[actor].password);

  async function execute(actor?: Actor) {
    setBusy(true);
    setError('');
    if (actor) setAccounts((previous) => ({ ...previous, [actor]: undefined }));
    else { setAccounts({}); setResults([]); }
    try {
      if (actor) await verifyStagingUatAccount(actor, credentials[actor], reportAccount);
      else await runStagingUat(credentials, templates, reportAccount, (row) => setResults((previous) => [...previous, row]));
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Staging UAT could not be reached.');
    } finally {
      if (!actor) setCredentials((previous) => Object.fromEntries(
        actors.map((role) => [role, { email: previous[role].email, password: '' }]),
      ) as Credentials);
      setBusy(false);
    }
  }

  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
    <h1 className="text-xl font-bold">Staging UAT Assistant</h1>
    <ol className="list-decimal space-y-1 pl-5 text-sm">
      <li>In the dynodyn-staging Firebase Console, create or reuse four dedicated Email/Password users. Use your approved temporary-password process.</li>
      <li>Create a Firestore staff document keyed by each user's Auth UID. Set active and uatOnly to true, enter a displayName, and set uatExpiresAt to the test window end as a timestamp. Use the roles and station codes below.</li>
      <li>Enable systemConfig/uat in the default Firestore database. Verify each account, then run both scenarios after QA publishes the required checksheets. Passwords stay in memory and clear after a run.</li>
    </ol>
    <fieldset disabled={busy} className="space-y-4">
      {!plan && <p role="alert">Initialize compatible GLT, Dyno and Test Bench workstations first.</p>}
      {actors.map((actor) => <div key={actor} className="space-y-2 border-t border-slate-200 pt-2">
        <p className="text-sm font-semibold">{actorLabels[actor]} · {actor === 'supervisor' ? 'supervisor' : 'operator'} · stationCodes {JSON.stringify(plan?.[actor] ?? [])}</p>
        {(['email', 'password'] as const).map((field) => <label key={field} className="mr-3 inline-block text-sm">
          {actorLabels[actor]} {field}
          <input className="ml-2 rounded border px-2 py-1" type={field} autoComplete={field === 'password' ? 'new-password' : 'off'}
            value={credentials[actor][field]} onChange={(event) => {
              const value = event.target.value;
              setAccounts((previous) => ({ ...previous, [actor]: undefined }));
              setCredentials((previous) => ({ ...previous, [actor]: { ...previous[actor], [field]: value } }));
            }} />
        </label>)}
        <button type="button" disabled={!plan || !ready(actor)} className="rounded border px-3 py-1 text-sm disabled:opacity-50"
          onClick={() => void execute(actor)}>Verify {actorLabels[actor]} account</button>
        {accounts[actor] && <p role={accounts[actor].outcome === 'FAIL' ? 'alert' : 'status'} className={accounts[actor].outcome === 'FAIL' ? 'text-sm text-red-700' : 'text-sm text-slate-800'}>
          {actorLabels[actor]} · {accounts[actor].outcome} · {accounts[actor].detail}
        </p>}
      </div>)}
      <button type="button" disabled={!plan || !actors.every(ready)}
        className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" onClick={() => void execute()}>
        Run both UAT scenarios
      </button>
    </fieldset>
    {busy && <p role="status">Checking staging access…</p>}
    {error && <p role="alert" className="text-red-700">FAIL · Preflight · {error}</p>}
    {results.length > 0 && <ol className="space-y-1 text-sm" aria-label="UAT results">
      {results.map((row) => <li key={row.order + row.step} className={row.outcome === 'FAIL' ? 'text-red-700' : 'text-slate-800'}>
        <strong>{row.outcome}</strong> · {row.order} · {row.step}{row.at && <> · {formatFirestoreTimestamp(row.at)} WITA</>}
        {row.detail && <p>{row.detail}</p>}
      </li>)}
    </ol>}
  </section>;
}
