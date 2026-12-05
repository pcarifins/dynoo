import { inScope, type OrderScope, operationalSlices } from './operationalQueries';
import {
  collection, doc, documentId, getDocFromServer, getDocsFromServer, limit, onSnapshot, orderBy, query, startAfter, Timestamp, where,
  type QueryConstraint, type QuerySnapshot, type DocumentData, type Firestore, type Query, type QueryDocumentSnapshot,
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

export function subscribeWorkspace(onEvent: (event: FeedEvent) => void, db: Firestore = getFirebase().db, scope: OrderScope = 'operations', mode:'all'|'active'|'history'|'activeJobs'|'masters'='all',activeFilter?:{field:'group'|'assignedStationCode';value:string}) {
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
  function subscribeJobs(feed: 'activeOrders' | 'completedOrders', constraints: QueryConstraint[]) {
    const field = scope === 'manual' ? 'joNumber' : documentId();
    const requests = operationalSlices(jobs, field, constraints, scope);
    const parts = new Map<number, QuerySnapshot>();
    let failed = false;
    return requests.map((source, i) => onSnapshot(source, {includeMetadataChanges:true}, snapshot => {
      parts.set(i,snapshot);
      if (failed || parts.size !== requests.length) return;
      const values = [...parts.values()];
      let rows = values.flatMap(part => part.docs.map(job));
      if (feed === 'completedOrders') rows = rows.sort((a,b) =>
        Date.parse(b.completedAt ?? '') - Date.parse(a.completedAt ?? '')).slice(0,recentHistoryLimit);
      onEvent({feed,rows,fromCache:values.some(part=>part.metadata.fromCache),pending:values.some(part=>part.metadata.hasPendingWrites)} as FeedEvent);
    }, error => { failed=true; onEvent({feed,error:error.message}); }));
  }
  const subscriptions = [
    ...(mode!=='all'&&mode!=='history'?[]:subscribeJobs('completedOrders', [where('status','==','Done'), orderBy('completedAt','desc'),
      ...(scope === 'manual' ? [orderBy('joNumber','desc')] : []),orderBy(documentId(),'desc'),limit(recentHistoryLimit)])),
    ...(mode==='history'||mode==='masters'?[]:subscribeJobs('activeOrders', [where('status','in',['In GLT','In Performance','MRI Review','Retest Review']),...(activeFilter?[where(activeFilter.field,'==',activeFilter.value)]:[])])),
    ...(mode==='history'||mode==='activeJobs'?[]:[listen('workstations', collection(db, 'workstations'), entity<Workstation>),
    listen('templates', collection(db, 'checksheetTemplates'), entity<ChecksheetTemplate>)]),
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
export const autoAllocate = trackWrite((service, id:string) => service.autoAllocate(id));
export const moveQueue = trackWrite((service, input: Parameters<Workflow['moveQueue']>[0]) => service.moveQueue(input));
export const submitGltInspection = trackWrite((service, input: Parameters<Workflow['submitGltInspection']>[0]) => service.submitGltInspection(input));
export const submitPerformanceTest = trackWrite((service, input: Parameters<Workflow['submitPerformanceTest']>[0]) => service.submitPerformanceTest(input));
export const startTest = trackWrite((service, input: Parameters<Workflow['startTest']>[0]) => service.startTest(input));
export const authorizeRetest = trackWrite((service, input: Parameters<Workflow['authorizeRetest']>[0]) => service.authorizeRetest(input));
export const initializeMasterData = trackWrite((service) => service.initializeMasterData());

export const submitManual = trackWrite(async (service, input: Parameters<Workflow['submitManual']>[0]) => {await service.submitManual(input);if(input.testType==='GLT'&&input.result==='GOOD')try{await service.autoAllocate(input.joId);}catch(cause){console.warn('GLT committed; automatic assignment pending',cause);}});
export const submitDigital = trackWrite(async (service, input: Parameters<Workflow['submitDigital']>[0]) => {await service.submitDigital(input);if(input.testType==='GLT')try{await service.autoAllocate(input.joId);}catch(cause){console.warn('GLT committed; automatic assignment pending',cause);}});

// Explicit, bounded server query for the selected calendar period, independent of the recent-history feed.
export async function loadPipelinePeriod(scope:OrderScope,fromMs:number,toMs:number,field:'receiveDate'|'completedAt'){
  const {db}=getFirebase();const jobs=collection(db,'jobOrders');const size=100,maxPages=10;
  const constraints=[where(field,'>=',Timestamp.fromMillis(fromMs)),where(field,'<',Timestamp.fromMillis(toMs)),orderBy(field,'desc'),...(scope==='manual'?[orderBy('joNumber','desc')]:[]),orderBy(documentId(),'desc')];
  const requests=operationalSlices(jobs,scope==='manual'?'joNumber':documentId(),constraints,scope);
  const all=await Promise.all(requests.map(async request=>{
    const rows:JobOrder[]=[];let cursor:QueryDocumentSnapshot|undefined;
    for(let i=0;i<maxPages;i++){const snap=await getDocsFromServer(query(request,...(cursor?[startAfter(cursor)]:[]),limit(size)));
      rows.push(...snap.docs.map(d=>readJob(d.id,d.data())));if(snap.size<size)return {rows,partial:false};cursor=snap.docs[snap.size-1];}
    return {rows,partial:true};
  }));
  return {rows:[...new Map(all.flatMap(v=>v.rows).map(j=>[j.id,j])).values()],partial:all.some(v=>v.partial)};
}
