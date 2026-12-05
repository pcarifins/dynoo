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

export type MonthlyOutput={month:string;ready:boolean;counts:{ENG:number;PT:number;CYL:number};error?:string};
export function subscribeMonthlyOutput(db:Firestore,month:string,scope:OrderScope,next:(value:MonthlyOutput)=>void){
 const from=Date.parse(month+'-01T00:00:00+08:00');const d=new Date(month+'-01T00:00:00Z');d.setUTCMonth(d.getUTCMonth()+1);const to=d.getTime()-8*3600000;
 const slots=new Map<number,{rows:QueryDocumentSnapshot[];ready:boolean}>();let error:string|undefined;
 const ranges:number[][]=[];for(let start=from;start<to;start+=7*86400000)ranges.push([start,Math.min(to,start+7*86400000)]);
 const requests=ranges.flatMap(([a,b])=>operationalSlices(collection(db,'jobOrders'),scope==='manual'?'joNumber':documentId(),[where('completedAt','>=',Timestamp.fromMillis(a)),where('completedAt','<',Timestamp.fromMillis(b)),orderBy('completedAt','desc'),...(scope==='manual'?[orderBy('joNumber','desc')]:[]),orderBy(documentId(),'desc'),limit(500)],scope));
 const emit=()=>{const counts={ENG:0,PT:0,CYL:0};const seen=new Set<string>();for(const slot of slots.values())for(const row of slot.rows){if(seen.has(row.id)||row.metadata.hasPendingWrites)continue;seen.add(row.id);const job=row.data();if(!inScope(row.id,scope)||job.status!=='Done'||job.performanceStatus!=='GOOD')continue;counts[job.route==='Direct Cylinder'?'CYL':job.group==='Engine'?'ENG':'PT']++;}const partial=[...slots.values()].some(s=>s.rows.length===500);next({month,counts,ready:!error&&!partial&&slots.size===requests.length&&[...slots.values()].every(s=>s.ready),error:error??(partial?'Monthly output exceeds reporting limit':'')});};
 const stops=requests.map((q,i)=>onSnapshot(q,{includeMetadataChanges:true},snap=>{slots.set(i,{rows:snap.docs,ready:!snap.metadata.fromCache&&!snap.metadata.hasPendingWrites});emit();},cause=>{error=cause.message;emit();}));
 return ()=>stops.forEach(stop=>stop());
}

// Historical reports are bounded snapshots, not long-lived subscriptions.
// Cache is scoped to the current authenticated UID, in memory only.
const reportCache=new WeakMap<Firestore,Map<string,{at:number;promise:Promise<KpiFeed>}>>();
const REPORT_TTL=120000;
export function loadKpiSnapshot(db:Firestore,range:Range,scope:OrderScope,uid:string,force=false):Promise<KpiFeed>{
  let cache=reportCache.get(db);if(!cache){cache=new Map();reportCache.set(db,cache);}
  const key=JSON.stringify([uid,scope,range.fromMs,range.toMs]);
  const previous=cache.get(key);if(previous&&(!force||Date.now()-previous.at<30000)&&Date.now()-previous.at<REPORT_TTL)return previous.promise;
  for(const [k,v] of cache)if(Date.now()-v.at>=REPORT_TTL||!k.startsWith(JSON.stringify([uid]).slice(0,-1)+','))cache.delete(k);
  const at=Date.now();
  const promise=(async():Promise<KpiFeed>=>{
    const keys=['received','completed','attempts'] as const;
    const ranges=witaWeeks(range);
    const results=await Promise.all(keys.map(async key=>{
      const field=key==='received'?'receiveDate':key==='completed'?'completedAt':'finishedAt';
      const source=collection(db,key==='attempts'?'testingAttempts':'jobOrders');
      const requests=ranges.flatMap(slice=>operationalSlices(source,key==='attempts'?'joId':scope==='manual'?'joNumber':documentId(),[
        where(field,'>=',Timestamp.fromMillis(slice.fromMs)),where(field,'<',Timestamp.fromMillis(slice.toMs)),orderBy(field,'desc'),
        ...(key==='attempts'?[orderBy('joId','desc')]:scope==='manual'?[orderBy('joNumber','desc')]:[]),orderBy(documentId(),'desc'),limit(kpiPageSize)
      ],scope));
      const snaps=await Promise.all(requests.map(q=>getDocsFromServer(q)));
      return {key,rows:snaps.flatMap(s=>s.docs).filter(d=>!d.metadata.hasPendingWrites),partial:snaps.some(s=>s.size===kpiPageSize),cached:snaps.some(s=>s.metadata.fromCache),pending:snaps.some(s=>s.metadata.hasPendingWrites)};
    }));
    const rows=(key:typeof keys[number])=>results.find(r=>r.key===key)!.rows;
    return {loading:false,cached:results.some(r=>r.cached),pending:results.some(r=>r.pending),truncated:results.filter(r=>r.partial).map(r=>r.key),freshness:at,data:{received:rows('received').map(r=>readJob(r.id,r.data())),completed:rows('completed').map(r=>readJob(r.id,r.data())),attempts:rows('attempts').map(r=>({...r.data(),id:r.id} as TestingAttempt))}};
  })();
  cache.set(key,{at,promise});
  void promise.then(feed=>{if((feed.cached||feed.pending)&&cache?.get(key)?.promise===promise)cache.delete(key);},()=>{if(cache?.get(key)?.promise===promise)cache.delete(key);});
  return promise;
}
