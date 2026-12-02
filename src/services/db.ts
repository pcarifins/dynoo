import { inScope, type OrderScope, operationalSlices } from './operationalQueries';
import {
  collection, doc, documentId, getDocFromServer, limit, onSnapshot, orderBy, query, Timestamp, where,
  type DocumentData, type Firestore, type Query, type QueryDocumentSnapshot,
} from 'firebase/firestore';
import type { ChecksheetTemplate, JobOrder, TestingAttempt, Workstation } from '../types';
import { getFirebase } from './firebase';
import { createWorkflow } from './workflow';

function asDate(value: unknown): Date | undefined {
  if (value instanceof Timestamp) return value.toDate();
  if (typeof value !== 'string' && typeof value !== 'number') return;
  const date = new Date(value);
  if (!Number.isNaN(date.getTime())) return date;
}

export function formatFirestoreTimestamp(value: unknown) {
  const date = asDate(value);
  return date ? new Intl.DateTimeFormat('en-GB', {
    dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Makassar',
  }).format(date) : '–';
}

export function calculateAging(value: unknown, now?: number) {
  const date = asDate(value);
  if (!date || now === undefined) return { text: '–', hours: 0, isOverdue: false };
  const minutes = Math.floor(Math.max(0, now - date.getTime()) / 60000);
  const hours = minutes / 60;
  const text = hours < 1 ? `${minutes}m` : hours < 24
    ? `${Math.floor(hours)}h ${minutes % 60}m` : `${Math.floor(hours / 24)} days`;
  return { text, hours, isOverdue: hours > 4 };
}

function entity<T>(snap: QueryDocumentSnapshot<DocumentData>): T {
  return { ...snap.data(), id: snap.id } as T;
}

export function readJob(id: string, data: DocumentData): JobOrder {
  return {
    ...data,
    id,
    receiveDate: asDate(data.receiveDate)?.toISOString() ?? '',
    assemblyDate: asDate(data.assemblyDate)?.toISOString() ?? '',
    gltFinishDate: asDate(data.gltFinishDate)?.toISOString() ?? null,
    perfFinishDate: asDate(data.perfFinishDate)?.toISOString() ?? null,
    completedAt: asDate(data.completedAt)?.toISOString() ?? null,
    workflowVersion: data.workflowVersion ?? 0,
    receivedAt: data.receiveDate instanceof Timestamp ? data.receiveDate : undefined,
    gltGoodAt: data.gltFinishDate instanceof Timestamp ? data.gltFinishDate : undefined,
    finalGoodAt: data.completedAt instanceof Timestamp ? data.completedAt : undefined,
  } as JobOrder;
}

export type FeedData = {
  activeOrders: JobOrder[];
  completedOrders: JobOrder[];
  workstations: Workstation[];
  templates: ChecksheetTemplate[];
};

export type Feed = keyof FeedData;
export type FeedEvent = { [K in Feed]:
  { feed: K; rows: FeedData[K]; fromCache: boolean; pending: boolean }
}[Feed] | { feed: Feed; error: string };

export const recentHistoryLimit = 100;

export function subscribeWorkspace(onEvent: (event: FeedEvent) => void, db: Firestore = getFirebase().db, scope: OrderScope = 'operations') {
  const jobs = collection(db, 'jobOrders');

  function listen<K extends Feed>(feed: K, source: Query, map: (doc: QueryDocumentSnapshot) => FeedData[K][number]) {
    return onSnapshot(source, { includeMetadataChanges: true }, (snapshot) => {
      onEvent({
        feed, rows: snapshot.docs.filter((row) => feed !== 'activeOrders' || inScope(row.id, scope)).map(map), fromCache: snapshot.metadata.fromCache,
        pending: snapshot.metadata.hasPendingWrites,
      } as FeedEvent);
    }, (error) => {
      onEvent({ feed, error: error.code === 'permission-denied'
        ? 'Access was denied. Check your staff role and deployed Firestore rules.'
        : error.message });
    });
  }

  const job = (row: QueryDocumentSnapshot) => ({ ...readJob(row.id, row.data()), pendingTiming: row.metadata.hasPendingWrites });
  const completedParts = operationalSlices(jobs, scope === 'manual' ? 'joNumber' : documentId(), [
    where('status', '==', 'Done'), orderBy('completedAt', 'desc'), ...(scope === 'manual' ? [orderBy('joNumber', 'desc')] : []), orderBy(documentId(), 'desc'), limit(recentHistoryLimit),
  ], scope);
  const completed = new Map<number, Extract<FeedEvent, { feed: 'completedOrders' }>>();
  let completedError = false;
  const subscribeCompleted = completedParts.map((source, index) => onSnapshot(source, { includeMetadataChanges: true }, (snapshot) => {
    completed.set(index, { feed: 'completedOrders', rows: snapshot.docs.map(job),
      fromCache: snapshot.metadata.fromCache, pending: snapshot.metadata.hasPendingWrites });
    if (completedError || completed.size !== completedParts.length) return;
    const values = [...completed.values()];
    const rows = values.flatMap((value) => value.rows)
      .sort((a, b) => (Date.parse(b.completedAt ?? '') || 0) - (Date.parse(a.completedAt ?? '') || 0))
      .slice(0, recentHistoryLimit);
    onEvent({ feed: 'completedOrders', rows, fromCache: values.some((value) => value.fromCache),
      pending: values.some((value) => value.pending) });
  }, (error) => {
    completedError = true;
    onEvent({ feed: 'completedOrders', error: error.message });
  }));
  const subscriptions = [
    ...subscribeCompleted,
    listen('activeOrders', query(jobs, where('status', 'in', ['In GLT', 'In Performance', 'MRI Review', 'Retest Review']), ...(scope === 'manual' ? [where('joNumber', '>=', 'TEST-'), where('joNumber', '<', 'TEST.')] : [])), job),
    listen('workstations', collection(db, 'workstations'), entity<Workstation>),
    listen('templates', collection(db, 'checksheetTemplates'), entity<ChecksheetTemplate>),
  ];
  return () => subscriptions.forEach((stop) => stop());
}

export async function findJobOrder(number: string) {
  const id = number.trim().toUpperCase();
  if (!/^[A-Z0-9][A-Z0-9_-]{0,63}$/.test(id)) throw new Error('Enter a valid job order number.');
  const { db } = getFirebase();
  const found = await getDocFromServer(doc(db, 'jobOrders', id));
  return found.exists() ? readJob(found.id, found.data()) : null;
}

export function subscribeOrderAttempts(id: string, next: (attempts: TestingAttempt[], fromCache: boolean) => void, onError: (error: Error) => void) {
  const { db } = getFirebase();
  const history = query(collection(db, 'testingAttempts'), where('joId', '==', id), orderBy('createdAt', 'desc'), limit(50));
  return onSnapshot(history, { includeMetadataChanges: true }, (snapshot) => {
    next(snapshot.docs.map(entity<TestingAttempt>), snapshot.metadata.fromCache);
  }, onError);
}

let pendingWrites = 0;
const observers = new Set<() => void>();

export function getPendingWrites() {
  return pendingWrites;
}

export function subscribePendingWrites(observer: () => void) {
  observers.add(observer);
  return () => { observers.delete(observer); };
}

function updatePending(delta: number) {
  pendingWrites += delta;
  observers.forEach((observer) => observer());
}

type Workflow = ReturnType<typeof createWorkflow>;

function trackWrite<Params extends unknown[], Result>(
  operation: (workflow: Workflow, ...params: Params) => Promise<Result>,
) {
  return async (...params: Params) => {
    const { db, auth } = getFirebase();
    if (!auth.currentUser) throw new Error('Sign in to save changes.');
    const service = createWorkflow(db, auth.currentUser.uid);
    updatePending(1);
    try {
      return await operation(service, ...params);
    } finally {
      updatePending(-1);
    }
  };
}

export const createJobOrder = trackWrite((service, input: Parameters<Workflow['createJobOrder']>[0]) => service.createJobOrder(input));
export const allocateWorkstation = trackWrite((service, input: Parameters<Workflow['allocateWorkstation']>[0]) => service.allocateWorkstation(input));
export const submitGltInspection = trackWrite((service, input: Parameters<Workflow['submitGltInspection']>[0]) => service.submitGltInspection(input));
export const submitPerformanceTest = trackWrite((service, input: Parameters<Workflow['submitPerformanceTest']>[0]) => service.submitPerformanceTest(input));
export const startTest = trackWrite((service, input: Parameters<Workflow['startTest']>[0]) => service.startTest(input));
export const authorizeRetest = trackWrite((service, input: Parameters<Workflow['authorizeRetest']>[0]) => service.authorizeRetest(input));
export const initializeMasterData = trackWrite((service) => service.initializeMasterData());

export const submitDigital = trackWrite((service, input: Parameters<Workflow['submitDigital']>[0]) => service.submitDigital(input));
