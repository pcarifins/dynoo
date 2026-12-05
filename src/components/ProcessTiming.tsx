import { createContext, useContext, useEffect, useState, type ReactNode } from 'react';
import { doc, getDocFromServer, serverTimestamp, setDoc, Timestamp } from 'firebase/firestore';
import { getFirebase } from '../services/firebase';
import { startTest } from '../services/db';
import { formatDuration } from '../services/leadTime';
import type { JobOrder } from '../types';

const ServerNow = createContext<number | undefined>(undefined);

export function ServerClock({ uid, children }: { uid: string; children: ReactNode }) {
  const [sample, setSample] = useState<{ server: number; local: number }>();
  const [tick, setTick] = useState(() => performance.now());

  useEffect(() => {
    let closed = false;
    let inFlight = false;
    let lastRequest = -Infinity;
    async function sampleClock() {
      if (inFlight || !navigator.onLine || document.hidden || performance.now() - lastRequest < 30000) return;
      inFlight = true;
      lastRequest = performance.now();
      try {
        const ref = doc(getFirebase().db, 'clockSamples', uid);
        const start = performance.now();
        await setDoc(ref, { at: serverTimestamp() });
        const timestamp = (await getDocFromServer(ref)).data()?.at;
        const finish = performance.now();
        if (!closed && timestamp instanceof Timestamp && finish - start <= 5000) {
          setSample({ server: timestamp.toMillis(), local: (start + finish) / 2 });
          setTick(finish);
        }
      } catch {
        // The timer remains unavailable until a server sample is confirmed.
      } finally {
        inFlight = false;
      }
    }
    function onVisible() {
      if (!document.hidden) setTick(performance.now());
      void sampleClock();
    }
    void sampleClock();
    const calibration = window.setInterval(sampleClock, 300000);
    window.addEventListener('online', onVisible);
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      closed = true;
      window.clearInterval(calibration);
      window.removeEventListener('online', onVisible);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [uid]);

  useEffect(() => {
    const timer = window.setInterval(() => setTick(performance.now()), 1000);
    return () => window.clearInterval(timer);
  }, []);

  const now = sample && tick - sample.local < 900000 ? sample.server + tick - sample.local : undefined;
  return <ServerNow.Provider value={now}>{children}</ServerNow.Provider>;
}

export function useServerNow() { return useContext(ServerNow); }

export function LiveElapsed({ since, pending }: { since?: Timestamp | null; pending?: boolean }) {
  const now = useContext(ServerNow);
  if (pending) return <>Waiting for Firestore confirmation</>;
  if (!since) return <>Unavailable</>;
  return now === undefined ? <>Waiting for server clock</> : <>{formatDuration(Math.max(0, now - since.toMillis()))}</>;
}

export function canFinishRun(selected: JobOrder, current: JobOrder | undefined, uid: string, stationCode: string, type: 'GLT' | 'Performance') {
  const run = current?.activeTest;
  const version = (selected.workflowVersion ?? 0) + (selected.activeTest ? 0 : 1);
  return !!run?.startedAt && !current?.pendingTiming && current?.workflowVersion === version &&
    run.operatorUid === uid && run.stationCode === stationCode && run.testType === type;
}

export function ProcessControls({ selected, current, station, uid, type }: {
  selected: JobOrder; current?: JobOrder; station: string; uid: string; type: 'GLT' | 'Performance';
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const run = current?.activeTest;
  const canStart = current && !run && !selected.activeTest && !current.pendingTiming &&
    current.workflowVersion === selected.workflowVersion && current.status === (type === 'GLT' ? 'In GLT' : 'In Performance');

  async function start() {
    setBusy(true);
    setError('');
    try {
      await startTest({ joId: selected.id, workflowVersion: selected.workflowVersion ?? 0, stationCode: station, testType: type });
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setBusy(false);
    }
  }

  return <div className="rounded-lg border border-slate-200 p-3 text-sm">
    {!run && current?.pendingTiming && <p>Waiting for Firestore confirmation</p>}
    {run && <p className="text-base font-semibold text-blue-800">{(current?.retest||current?.inspectionPurpose==='Independent Retest') ? 'Retest elapsed' : 'Process elapsed'} · <LiveElapsed since={run.startedAt} pending={current?.pendingTiming} /></p>}
    {canStart && <button type="button" disabled={busy} onClick={start} className="rounded-md bg-slate-900 px-3 py-2 font-semibold text-white">
      {busy ? 'Confirming start…' : (current?.retest||current?.inspectionPurpose==='Independent Retest') ? 'Start Retest' : type === 'GLT' ? 'Start GLT' : 'Start Testing'}
    </button>}
    {!canStart && !canFinishRun(selected, current, uid, station, type) && !current?.pendingTiming &&
      <p>Only the operator who started this run at this station can finish it. Reopen the checksheet if the order changed.</p>}
    {error && <p role="alert" className="text-red-700">{error}</p>}
  </div>;
}
