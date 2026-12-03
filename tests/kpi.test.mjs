import assert from 'node:assert/strict';
import { test } from 'node:test';
import { Timestamp } from 'firebase/firestore';
import { bucket, calculateKpis, witaDay, witaRange } from '../src/services/kpi.ts';

const range = witaRange('2026-12-01', '2026-12-01');
const stamp = (minutes) => Timestamp.fromMillis(range.fromMs + minutes * 60000);
const job = (id, fields) => ({ id, joNumber: id, group: 'Engine', model: 'HD785-7', productId: 'ENGINE-HD785',
  status: 'Done', performanceStatus: 'GOOD', receivedAt: stamp(0), firstGltStartedAt: stamp(5),
  gltGoodAt: stamp(10), finalGoodAt: stamp(60), assignedStationCode: 'D1', ...fields });
const attempt = (id, joId, stage, attemptNumber, startedAt, finishedAt, overallResult = 'GOOD', extra = {}) =>
  ({ id, joId, testType: stage, attemptNumber, startedAt, finishedAt, overallResult,
    stationCode: stage === 'GLT' ? 'GLT-E' : 'D1', ...extra });
const base = { received: [], completed: [], active: [], attempts: [], related: [], stations: [], range,
  now: range.fromMs + 120 * 60000, filters: { group: '', product: '', model: '' }, grain: 'day', dimension: 'model' };

test('WITA ranges are inclusive by local day, reject invalid dates and use Monday weeks', () => {
  assert.equal(new Date(range.fromMs).toISOString(), '2026-11-30T16:00:00.000Z');
  assert.equal(new Date(range.toMs).toISOString(), '2026-12-01T16:00:00.000Z');
  assert.equal(witaDay(range.fromMs - 1), '2026-11-30');
  assert.equal(witaDay(range.fromMs), '2026-12-01');
  assert.equal(bucket(range.fromMs, 'week'), '2026-11-30');
  assert.equal(bucket(range.fromMs, 'month'), '2026-12');
  assert.throws(() => witaRange('2026-02-30', '2026-03-04'));
  assert.throws(() => witaRange('2026-01-01', '2026-10-01'));
});

test('reported durations and quality do not double-count retests, UAT, or repeated snapshots', () => {
  const a = job('A');
  const b = job('B', { firstGltStartedAt: undefined, receivedAt: undefined });
  const uat = job('UAT-1');
  const first = attempt('P1', 'A', 'Performance', 1, stamp(20), stamp(30), 'NG');
  const retry = attempt('P2', 'A', 'Performance', 2, stamp(40), stamp(60), 'GOOD', { retest: { previousFinishedAt: stamp(30) } });
  const result = calculateKpis({ ...base,
    received: [a, b, uat, job('INCLUSIVE-END', { receivedAt: Timestamp.fromMillis(range.toMs) })],
    completed: [a, b, uat], active: [job('C', { status: 'In GLT', receivedAt: stamp(90) }),
      job('D', { status: 'Retest Review', receivedAt: '2026-12-01' }), job('PENDING', { status: 'In GLT', pendingTiming: true })],
    attempts: [attempt('GLT1', 'A', 'GLT', 1, stamp(5), stamp(10)), first, first, retry,
      attempt('B1', 'B', 'Performance', 1, undefined, stamp(50)),
      attempt('U1', 'UAT-1', 'Performance', 1, stamp(20), stamp(30))],
  });
  assert.equal(result.received, 1);
  assert.equal(result.completed, 2);
  assert.equal(result.active, 2);
  assert.equal(result.awaitingRetest, 1);
  assert.equal(result.ngOrders, 1);
  assert.equal(result.durations.aging.average, 30 * 60000);
  assert.equal(result.durations.aging.known, 1);
  assert.deepEqual(result.durations.total, { average: 60 * 60000, known: 1, total: 2 });
  assert.equal(result.durations.gltWait.average, 5 * 60000);
  assert.equal(result.durations.gltRun.average, 5 * 60000);
  assert.equal(result.durations.performanceWait.average, 10 * 60000);
  assert.equal(result.durations.performanceRun.average, 10 * 60000);
  assert.equal(result.durations.retestWait.average, 10 * 60000);
  assert.equal(result.durations.retestRun.average, 20 * 60000);
  assert.deepEqual(result.firstPass, { numerator: 1, denominator: 2 });
  assert.deepEqual(result.retestRate, { numerator: 1, denominator: 2 });
  assert.equal(result.trends.reduce((count, row) => count + row.attempts, 0), 4);
});

test('conflicting sequences are excluded and observed calendar occupancy merges overlapping runs', () => {
  const spans = [attempt('X', 'X', 'Performance', 1, stamp(0), stamp(35)),
    attempt('Y', 'Y', 'Performance', 1, stamp(25), stamp(60)),
    attempt('Z1', 'Z', 'Performance', 1, stamp(60), stamp(65)),
    attempt('Z2', 'Z', 'Performance', 1, stamp(65), stamp(70), 'NG')];
  const active = [job('R', { status: 'In Performance', activeTest: { stationCode: 'D1', startedAt: stamp(90) } })];
  const result = calculateKpis({ ...base, attempts: spans, active });
  assert.equal(result.duplicateSequences, 1);
  assert.equal(result.ngOrders, 0);
  assert.equal(result.stations[0].finished, 2);
  assert.equal(result.stations[0].calendarShare, 0.75);
  assert.equal(calculateKpis({ ...base, attempts: spans, active, now: undefined }).stations[0].calendarShare, undefined);
});

test('same-order retests in both stages count once; filters apply to joined historical attempts', () => {
  const related = [job('A', { group: 'Power Train', productId: 'PUMP', model: 'PC200' }), job('B')];
  const attempts = [attempt('A2', 'A', 'GLT', 2, stamp(0), stamp(1)), attempt('A3', 'A', 'Performance', 2, stamp(2), stamp(3)),
    attempt('B1', 'B', 'Performance', 1, stamp(0), stamp(1))];
  const result = calculateKpis({ ...base, related, attempts, filters: { group: '', model: 'PC200', product: 'PUMP' }, dimension: 'station' });
  assert.deepEqual(result.retestRate, { numerator: 1, denominator: 1 });
  assert.deepEqual(result.trends.map((row) => row.series).sort(), ['D1', 'GLT-E']);
});

test('direct Cylinder excludes GLT and measures Performance waiting from receipt', () => {
  const cylinder=job('CYL', {route:'Direct Cylinder',gltStatus:'Not Applicable',assignedStationCode:'TB-CYL',
    gltGoodAt:undefined,firstGltStartedAt:undefined});
  const run=attempt('CYL-P','CYL','Performance',1,stamp(20),stamp(60),'GOOD',{stationCode:'TB-CYL'});
  const result=calculateKpis({...base,received:[cylinder],completed:[cylinder],attempts:[run],filters:{...base.filters,station:'TB-CYL'}});
  assert.equal(result.durations.gltWait.total,0);
  assert.equal(result.firstGltPass.denominator,0);
  assert.equal(result.durations.performanceWait.average,20*60000);
  assert.equal(result.durations.total.average,60*60000);
  assert.equal(result.completed,1);
});

test('WITA month can span six weeks and daily station counts deduplicate and respect boundaries', async () => {
  const {witaWeeks,dailyStationCompletions}=await import('../src/services/kpi.ts');
  const month=witaRange('2026-08-01','2026-08-31');
  const weeks=witaWeeks(month);
  assert.equal(weeks.length,6);
  assert.equal(weeks[0].fromMs,month.fromMs);
  assert.equal(weeks.at(-1).toMs,month.toMs);
  assert.ok(weeks.slice(1).every((week,index)=>week.fromMs===weeks[index].toMs));
  const order=job('A');
  const glt=attempt('A-GLT','A','GLT',1,stamp(5),stamp(10));
  const outside=job('OUTSIDE',{finalGoodAt:Timestamp.fromMillis(range.toMs)});
  assert.deepEqual([...dailyStationCompletions([order,order,outside],[glt,glt],range)],[['D1',1],['GLT-E',1]]);
});
