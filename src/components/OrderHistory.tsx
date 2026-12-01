import { useEffect, useState } from 'react';
import { formatFirestoreTimestamp, subscribeOrderAttempts } from '../services/db';
import type { JobOrder, TestingAttempt } from '../types';

export function OrderHistory({ job, onClose }: { job: JobOrder; onClose: () => void }) {
  const [attempts, setAttempts] = useState<TestingAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [cached, setCached] = useState(false);
  const [error, setError] = useState('');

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
        {job.status === 'Done' && <p className="text-sm text-slate-600">Certificate issuance is disabled until Phase 5.</p>}
        {loading && <p role="status" className="text-sm">Loading test attempts…</p>}
        {cached && !error && <p role="status" className="text-sm">Cached history · waiting for Firestore</p>}
        {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
        {!loading && !cached && !error && !attempts.length && <p className="text-sm">No saved test attempts.</p>}
        {attempts.length === 50 && <p className="text-sm">Showing the 50 most recent attempts.</p>}
        {attempts.map((attempt) => (
          <details key={attempt.id} className="rounded-lg border border-slate-200 p-3 text-sm">
            <summary className="cursor-pointer font-semibold">
              {attempt.testType} #{attempt.attemptNumber} · {attempt.overallResult} · {formatFirestoreTimestamp(attempt.createdAt)}
            </summary>
            <p className="my-2 text-slate-600">{attempt.operator} · {attempt.stationName}</p>
            {attempt.templateVersion && <p className="mb-2 text-slate-600">Template version {attempt.templateVersion}</p>}
            <dl className="space-y-1">
              {Object.entries(attempt.measurements ?? {}).map(([key, measure]) => (
                <div className="flex justify-between gap-3" key={key}>
                  <dt>{key.replaceAll('_', ' ')}</dt>
                  <dd>{String(measure.value)} {measure.unit} · {measure.result}</dd>
                </div>
              ))}
            </dl>
            {attempt.notes && <p className="mt-2 text-slate-600">{attempt.notes}</p>}
          </details>
        ))}
      </section>
    </div>
  );
}
