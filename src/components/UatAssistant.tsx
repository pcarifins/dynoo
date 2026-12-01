import { useState } from 'react';
import { formatFirestoreTimestamp } from '../services/db';
import { actors, runStagingUat, stationPlan, type Credentials, type Result } from '../services/uat';
import type { ChecksheetTemplate, Workstation } from '../types';

export function UatAssistant({ stations, templates }: { stations: Workstation[]; templates: ChecksheetTemplate[] }) {
  const [credentials, setCredentials] = useState(() => Object.fromEntries(actors.map((actor) => [actor, { email: '', password: '' }])) as Credentials);
  const [results, setResults] = useState<Result[]>([]);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [domain, setDomain] = useState('');
  let plan: ReturnType<typeof stationPlan> | undefined;
  try { plan = stationPlan(stations); } catch { /* Master data may still be loading. */ }

  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
    <h1 className="text-xl font-bold">Staging UAT Assistant</h1>
    <p className="text-sm">Use four dedicated Firebase accounts. Create or reuse them in the staging Firebase Console with the staff profiles shown below. Set uatOnly to true and uatExpiresAt to the end of the test window.</p>
    <fieldset disabled={busy} className="space-y-4">
      <label className="block text-sm">Managed test email domain
        <input value={domain} onChange={(event) => setDomain(event.target.value)} className="ml-2 rounded border px-2 py-1" />
      </label>
      <button type="button" disabled={!/^[a-z0-9-]+(?:\.[a-z0-9-]+)+$/i.test(domain.trim())}
        className="rounded border px-3 py-1 disabled:opacity-50" onClick={() => {
          setCredentials(Object.fromEntries(actors.map((actor) => [actor, {
            email: `dynodyn-uat-${actor}@${domain.trim().toLowerCase()}`,
            password: `Uat!${crypto.randomUUID()}`,
          }])) as Credentials);
        }}>Generate setup credentials</button>
      {!plan && <p role="alert">Initialize compatible GLT, Dyno and Test Bench workstations first.</p>}
      {actors.map((actor) => <div key={actor} className="space-y-2 border-t border-slate-200 pt-2">
        <p className="text-sm font-semibold">{actor} · {actor === 'supervisor' ? 'supervisor' : 'operator'} · stations {JSON.stringify(plan?.[actor] ?? [])}</p>
        {(['email', 'password'] as const).map((field) => <label key={field} className="mr-3 text-sm">
          {actor} {field}
          <input className="ml-2 rounded border px-2 py-1" type={field} autoComplete={field === 'password' ? 'new-password' : 'off'}
            value={credentials[actor][field]} onChange={(event) => setCredentials((previous) => ({
              ...previous, [actor]: { ...previous[actor], [field]: event.target.value },
            }))} />
        </label>)}
      </div>)}
      <button type="button" disabled={!plan || actors.some((actor) => !credentials[actor].email || !credentials[actor].password)}
        className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" onClick={async () => {
          setBusy(true); setResults([]); setError('');
          try { await runStagingUat(credentials, stations, templates, (row) => setResults((previous) => [...previous, row])); }
          catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
          finally {
            setBusy(false);
            setCredentials((previous) => Object.fromEntries(actors.map((actor) => [actor, { email: previous[actor].email, password: '' }])) as Credentials);
          }
        }}>Run both UAT scenarios</button>
    </fieldset>
    {busy && <p role="status">Running staging transactions…</p>}
    {error && <p role="alert" className="text-red-700">FAIL · Preflight · {error}</p>}
    {results.length > 0 && <ol className="space-y-1 text-sm" aria-label="UAT results">
      {results.map((row) => <li key={row.order + row.step} className={row.outcome === 'FAIL' ? 'text-red-700' : 'text-slate-800'}>
        <strong>{row.outcome}</strong> · {row.order} · {row.step}{row.at && <> · {formatFirestoreTimestamp(row.at)} WITA</>}
        {row.detail && <p>{row.detail}</p>}
      </li>)}
    </ol>}
  </section>;
}
