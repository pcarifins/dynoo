import {
  collection, doc, getDocFromServer, documentId, getDocsFromServer, limit, onSnapshot, orderBy, query, Timestamp, where,
  type Firestore, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import { readJob } from './db';
import { witaWeeks,type Range } from './kpi';
import { inScope, type OrderScope, operationalSlices } from './operationalQueries';
import type { JobOrder, TestingAttempt } from '../types';

export const kpiPageSize = 50;
type Data = { received: JobOrder[]; completed: JobOrder[]; attempts: TestingAttempt[] };
export type KpiFeed = {
  loading: boolean; cached: boolean; pending: boolean; truncated: (keyof Data)[]; freshness?: number; error?: string; data: Data;
};
export const emptyKpiFeed: KpiFeed = { loading: true, cached: false, pending: false, truncated: [],
  data: { received: [], completed: [], attempts: [] } };

export function subscribeKpiFeeds(db: Firestore, range: Range, next: (value: KpiFeed) => void, scope: OrderScope = 'operations', weekly=false) {
  const jobs = collection(db, 'jobOrders');
  const attempts = collection(db, 'testingAttempts');
  const ranges=weekly?witaWeeks(range):[range];
  const parts=ranges.flatMap((_,i)=>[i*2,i*2+1]);
  const keys = ['received', 'completed', 'attempts'] as const;
  const snapshots = new Map<string, { docs: QueryDocumentSnapshot[]; cached: boolean; pending: boolean; freshness?: number }>();
  let error: string | undefined;
  function emit() {
    const values = [...snapshots.values()];
    const docs = (key: typeof keys[number]) => parts.flatMap((part) => snapshots.get(key + part)?.docs ?? []);
    // Keep confirmed committed documents even when another row in the same result has a pending write.
    const confirmed = (key: typeof keys[number]) => docs(key).filter((row) => !row.metadata.hasPendingWrites);
    const byJob = (row: QueryDocumentSnapshot) => readJob(row.id, row.data());
    const freshness = values.map((value) => value.freshness).filter((value): value is number => value !== undefined);
    next({
      loading: snapshots.size < keys.length * parts.length && !error, cached: values.some((value) => value.cached),
      pending: values.some((value) => value.pending), error,
      freshness: freshness.length === keys.length * parts.length ? Math.min(...freshness) : undefined,
      truncated: keys.filter((key) => parts.some((i) => snapshots.get(key + i)?.docs.length === kpiPageSize)),
      data: { received: confirmed('received').map(byJob), completed: confirmed('completed').map(byJob),
        attempts: confirmed('attempts').map((row) => ({ ...row.data(), id: row.id } as TestingAttempt)) },
    });
  }
  const subscriptions = keys.flatMap((key) => {
    const field = key === 'received' ? 'receiveDate' : key === 'completed' ? 'completedAt' : 'finishedAt';
    const source = key === 'attempts' ? attempts : jobs;
    return ranges.flatMap((slice,index)=>operationalSlices(source, key === 'attempts' ? 'joId' : scope === 'manual' ? 'joNumber' : documentId(), [
      where(field, '>=', Timestamp.fromMillis(slice.fromMs)), where(field, '<', Timestamp.fromMillis(slice.toMs)),
      orderBy(field, 'desc'), ...(key === 'attempts' ? [orderBy('joId', 'desc')] : scope === 'manual' ? [orderBy('joNumber','desc')] : []),
      orderBy(documentId(), 'desc'), limit(kpiPageSize),
    ], scope).map((request, i) => onSnapshot(request, { includeMetadataChanges: true }, (snapshot) => {
      const slot = key + (index*2+i);
      const cached = snapshot.metadata.fromCache;
      const pending = snapshot.metadata.hasPendingWrites;
      snapshots.set(slot, { docs: snapshot.docs, cached, pending,
        freshness: !cached && !pending ? Date.now() : snapshots.get(slot)?.freshness });
      emit();
    }, (cause) => {
      error = cause.code === 'permission-denied' ? 'Reporting access was denied by Firestore.' : cause.message;
      emit();
    })));
  });
  return () => subscriptions.forEach((stop) => stop());
}

export async function loadAttemptOrders(db: Firestore, ids: string[], scope: OrderScope = 'operations') {
  const requested = [...new Set(ids)].filter((id) => inScope(id, scope));
  if (scope === 'manual') {
    const docs = await Promise.all(requested.map((id) => getDocFromServer(doc(db, 'jobOrders', id))));
    return docs.filter((row) => row.exists()).map((row) => readJob(row.id, row.data()!));
  }
  const jobs: JobOrder[] = [];
  for (let index = 0; index < requested.length; index += 30) {
    const chunk = requested.slice(index, index + 30);
    const result = await getDocsFromServer(query(collection(db, 'jobOrders'), where(documentId(), 'in', chunk)));
    jobs.push(...result.docs.map((row) => readJob(row.id, row.data())));
  }
  return jobs;
}
