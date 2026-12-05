import { Timestamp } from 'firebase/firestore';
import type { JobOrder, TestingAttempt, Workstation } from '../types';

const dayMs = 86400000;
const witaOffset = 8 * 3600000;
import { inScope, type OrderScope } from './operationalQueries';
export const operationalId = (id: string) => inScope(id);
export const witaDay = (ms: number) => new Date(ms + witaOffset).toISOString().slice(0, 10);

export function witaRange(from: string, through: string) {
  function start(day: string) {
    if (!/^\d{4}-\d{2}-\d{2}$/.test(day)) return NaN;
    const utc = Date.parse(day + 'T00:00:00Z');
    return Number.isFinite(utc) && new Date(utc).toISOString().slice(0, 10) === day ? utc - witaOffset : NaN;
  }
  const fromMs = start(from);
  const toMs = start(through) + dayMs;
  if (!Number.isFinite(fromMs) || !Number.isFinite(toMs) || toMs <= fromMs || toMs - fromMs > 93 * dayMs) {
    throw new Error('Select an inclusive reporting range of 1–93 WITA days.');
  }
  return { fromMs, toMs };
}

export type Range = ReturnType<typeof witaRange>;
export type Grain = 'day' | 'week' | 'month';
export function bucket(ms: number, grain: Grain) {
  const day = witaDay(ms);
  if (grain === 'month') return day.slice(0, 7);
  if (grain === 'day') return day;
  const date = new Date(day + 'T00:00:00Z');
  date.setUTCDate(date.getUTCDate() - (date.getUTCDay() + 6) % 7);
  return date.toISOString().slice(0, 10);
}

export function witaWeeks(range:Range):Range[] {
  const weeks:Range[]=[];
  for(let fromMs=range.fromMs;fromMs<range.toMs;){
    const monday=Date.parse(bucket(fromMs,'week')+'T00:00:00Z')-witaOffset;
    const toMs=Math.min(range.toMs,monday+7*dayMs);
    weeks.push({fromMs,toMs});fromMs=toMs;
  }
  return weeks;
}

export function dailyStationCompletions(orders:JobOrder[],attempts:TestingAttempt[],range:Range) {
  const counts=new Map<string,Set<string>>();
  function add(code:string,id:string){
    const jobs=counts.get(code)??new Set<string>();jobs.add(id);counts.set(code,jobs);
  }
  for(const j of orders)if(operationalId(j.id) && !j.pendingTiming && j.status==='Done' &&
    j.performanceStatus==='GOOD' && j.assignedStationCode && inRange(clock(j.finalGoodAt),range))add(j.assignedStationCode,j.id);
  for(const a of attempts)if(operationalId(a.joId) && a.testType==='GLT' && a.overallResult==='GOOD' &&
    inRange(clock(a.finishedAt),range))add(a.stationCode,a.joId);
  return new Map([...counts].map(([code,jobs])=>[code,jobs.size]));
}

const clock = (value: unknown) => value instanceof Timestamp ? value.toMillis() : undefined;
const inRange = (time: number | undefined, range: Range) => time !== undefined && time >= range.fromMs && time < range.toMs;

function length(start: unknown, end: unknown) {
  const a = clock(start);
  const b = clock(end);
  return a !== undefined && b !== undefined && b >= a ? b - a : undefined;
}

function summary(values: (number | undefined)[]) {
  const known = values.filter((value): value is number => value !== undefined);
  return { known: known.length, total: values.length,
    average: known.length ? known.reduce((sum, value) => sum + value, 0) / known.length : undefined };
}

function unique<T extends { id: string }>(rows: T[]) {
  return [...new Map(rows.map((row) => [row.id, row])).values()];
}

function occupied(intervals: [number, number][], start: number, end: number) {
  const ordered = intervals.map(([a, b]) => [Math.max(a, start), Math.min(b, end)] as const)
    .filter(([a, b]) => b > a).sort(([a], [b]) => a - b);
  let cursor = start;
  let time = 0;
  for (const [a, b] of ordered) {
    if (b > cursor) {
      time += b - Math.max(a, cursor);
      cursor = b;
    }
  }
  return time;
}

export type Dimension = 'group' | 'product' | 'model' | 'station';
export type Filters = { group: string; product: string; model: string; station?:string };

export function calculateKpis(input: {
  scope?: OrderScope; received: JobOrder[]; completed: JobOrder[]; active: JobOrder[]; attempts: TestingAttempt[];
  related: JobOrder[]; stations: Workstation[]; range: Range; now?: number;
  filters: Filters; grain: Grain; dimension: Dimension;
}) {
  const { range, now, filters, grain, dimension } = input;
  const operationalId = (id: string) => inScope(id, input.scope);
  const allJobs = new Map(unique([...input.related, ...input.received, ...input.completed, ...input.active]).map((job) => [job.id, job]));
  const product = (job: JobOrder) => job.productId || job.componentName || 'Unknown product';
  const compatible = (job?: JobOrder) => (!filters.group || job?.group === filters.group) &&
    (!filters.product || (job && product(job) === filters.product)) && (!filters.model || job?.model === filters.model);
  const reportable = (job: JobOrder) => operationalId(job.id) && !job.pendingTiming && compatible(job) &&
    (!filters.station || (job.activeTest?.stationCode ?? job.assignedStationCode)===filters.station);
  const received = unique(input.received).filter((job) => reportable(job) && inRange(clock(job.receivedAt), range));
  const completed = unique(input.completed).filter((job) => reportable(job) && job.status === 'Done' &&
    job.performanceStatus === 'GOOD' && inRange(clock(job.finalGoodAt), range));
  const active = unique(input.active).filter((job) => reportable(job) &&
    ['In GLT', 'In Performance', 'Retest Review', 'MRI Review'].includes(job.status));
  const age = (job: JobOrder) => {
    const start = clock(job.receivedAt);
    return now !== undefined && start !== undefined && now >= start ? now - start : undefined;
  };
  const accepted = unique(input.attempts).filter((attempt) => operationalId(attempt.joId) &&
    inRange(clock(attempt.finishedAt), range) && (!filters.station || attempt.stationCode===filters.station) && compatible(allJobs.get(attempt.joId)));
  const bySequence = new Map<string, TestingAttempt[]>();
  for (const a of accepted) {
    const key = JSON.stringify([a.joId, a.testType, a.attemptNumber]);
    bySequence.set(key, [...(bySequence.get(key) ?? []), a]);
  }
  const sequences = [...bySequence.values()];
  const attempts = sequences.filter((values) => values.length === 1).map(([value]) => value);
  const glt = attempts.filter((a) => a.testType === 'GLT' && a.attemptNumber === 1);
  const judgedGlt = glt.filter((a) => ['GOOD', 'NG'].includes(a.overallResult));
  const initialPerformance = attempts.filter((a) => a.testType === 'Performance' && a.attemptNumber === 1 &&
    ['GOOD', 'NG'].includes(a.overallResult));
  const firstPerformance=initialPerformance.filter(a=>allJobs.get(a.joId)?.inspectionPurpose!=='Independent Retest');
  const internalAttempts=attempts.filter(a=>allJobs.get(a.joId)?.inspectionPurpose!=='Independent Retest');
  const retests = internalAttempts.filter((a) => !!a.retest || a.attemptNumber > 1);
  const rows = new Map<string, { period: string; series: string; received: number; completed: number; attempts: number; ng: number; leadMs: number; leadN: number; processMs: number; processN: number }>();
  function add(at: unknown, key: string, count: 'received' | 'completed' | 'attempts' | 'ng', duration?: number) {
    const time = clock(at);
    if (time === undefined) return;
    const period = bucket(time, grain);
    const id = JSON.stringify([period, key]);
    const row = rows.get(id) ?? { period, series: key, received: 0, completed: 0, attempts: 0, ng: 0,
      leadMs: 0, leadN: 0, processMs: 0, processN: 0 };
    row[count]++;
    if (duration !== undefined && count === 'completed') { row.leadMs += duration; row.leadN++; }
    if (duration !== undefined && count === 'attempts') { row.processMs += duration; row.processN++; }
    rows.set(id, row);
  }
  function series(job?: JobOrder, station?: string) {
    return dimension === 'station' ? station ?? 'Unassigned' : dimension === 'group' ? job?.group ?? 'Unknown' :
      dimension === 'model' ? job?.model || 'Unknown' : job ? product(job) : 'Unknown';
  }
  for (const job of received) add(job.receivedAt, series(job), 'received');
  for (const job of completed) add(job.finalGoodAt, series(job, job.assignedStationCode ?? undefined), 'completed', length(job.receivedAt, job.finalGoodAt));
  for (const attempt of attempts) {
    const label = series(allJobs.get(attempt.joId), attempt.stationCode);
    add(attempt.finishedAt, label, 'attempts', length(attempt.startedAt, attempt.finishedAt));
    if (attempt.overallResult === 'NG') add(attempt.finishedAt, label, 'ng');
  }
  const end = now === undefined ? undefined : Math.min(now, range.toMs);
  const codes = new Set([
    ...input.stations.filter((s) => s.category !== 'Command & Governance').map((s) => s.code),
    ...attempts.map((a) => a.stationCode),
    ...active.map((j) => j.activeTest?.stationCode || j.assignedStationCode).filter((code): code is string => !!code),
  ]);
  const stations = [...codes].filter(Boolean).sort().map((code) => {
    const runs = attempts.filter((a) => a.stationCode === code);
    const running = active.filter((j) => j.activeTest?.stationCode === code && clock(j.activeTest.startedAt) !== undefined);
    const spans: [number, number][] = [];
    for (const a of runs) {
      const start = clock(a.startedAt);
      const finish = clock(a.finishedAt);
      if (start !== undefined && finish !== undefined && finish >= start) spans.push([start, finish]);
    }
    const timedFinishes = spans.length;
    for (const j of running) {
      const start = clock(j.activeTest?.startedAt);
      if (start !== undefined && now !== undefined && now >= start) spans.push([start, now]);
    }
    const window = end === undefined ? 0 : end - range.fromMs;
    return { code, name: input.stations.find((s) => s.code === code)?.name ?? code,
      queued: active.filter((j) => j.status === 'In Performance' && j.assignedStationCode === code && !j.activeTest).length,
      running: running.length, finished: runs.length, timedFinishes,
      calendarShare: end !== undefined && window > 0 && spans.length ? occupied(spans, range.fromMs, end) / window : undefined };
  });
  const operational = [...allJobs.values()].filter((j) => operationalId(j.id));
  return {
    gltCompleted: new Set(attempts.filter((a) => a.testType === 'GLT' && a.overallResult === 'GOOD').map((a) => a.joId)).size,
    received: received.length, completed: completed.length, active: active.length,
    independentRetestOrders:new Set(attempts.filter(a=>allJobs.get(a.joId)?.inspectionPurpose==='Independent Retest').map(a=>a.joId)).size,
    ngOrders: new Set(attempts.filter((a) => a.overallResult === 'NG').map((a) => a.joId)).size,
    awaitingRetest: active.filter((j) => ['Retest Review', 'MRI Review'].includes(j.status)).length,
    unassignedPerformance: active.filter((j) => j.status === 'In Performance' && !j.assignedStationCode).length,
    unstartedGlt: active.filter((j) => j.status === 'In GLT' && !j.activeTest).length,
    duplicateSequences: sequences.filter((values) => values.length > 1).length,
    orphanAttempts: accepted.filter((a) => !allJobs.has(a.joId)).length,
    missingActiveStarts: active.filter((j) => j.activeTest && clock(j.activeTest.startedAt) === undefined).length,
    undatedCompletedReceipts: received.filter((j) => j.status === 'Done' && clock(j.finalGoodAt) === undefined).length,
    firstGltPass: { numerator: judgedGlt.filter((a) => a.overallResult === 'GOOD').length, denominator: judgedGlt.length },
    firstPass: { numerator: firstPerformance.filter((a) => a.overallResult === 'GOOD').length, denominator: firstPerformance.length },
    retestRate: { numerator: new Set(retests.map((a) => a.joId)).size, denominator: new Set(internalAttempts.map((a) => a.joId)).size },
    durations: {
      aging: summary(active.map(age)),
      gltWait: summary(received.filter(j=>j.gltStatus!=='Not Applicable').map((j) => length(j.receivedAt, j.firstGltStartedAt))),
      gltRun: summary(glt.map((a) => length(a.startedAt, a.finishedAt))),
      performanceWait: summary(initialPerformance.map((a) => length(allJobs.get(a.joId)?.gltStatus==='Not Applicable'?allJobs.get(a.joId)?.receivedAt:allJobs.get(a.joId)?.gltGoodAt, a.startedAt))),
      performanceRun: summary(initialPerformance.map((a) => length(a.startedAt, a.finishedAt))),
      retestWait: summary(retests.map((a) => length(a.retest?.previousFinishedAt, a.startedAt))),
      retestRun: summary(retests.map((a) => length(a.startedAt, a.finishedAt))),
      total: summary(completed.map((j) => length(j.receivedAt, j.finalGoodAt))),
    },
    leadTimeByFamily: Object.fromEntries(['Engine','Power Train','Cylinder'].map(family=>[family,summary(completed.filter(j=>(j.route==='Direct Cylinder'?'Cylinder':j.group)===family).map(j=>length(j.receivedAt,j.finalGoodAt)))])),
    trends: [...rows.values()].sort((a, b) => a.period.localeCompare(b.period) || a.series.localeCompare(b.series)),
    stations,
    dimensions: {
      groups: [...new Set(operational.map((j) => j.group))].sort(),
      products: [...new Set(operational.map(product))].sort(),
      models: [...new Set(operational.map((j) => j.model).filter(Boolean))].sort(),
    },
    activeAging: active.map((job) => ({ job, age: age(job) })).sort((a, b) => (b.age ?? -1) - (a.age ?? -1)),
  };
}
