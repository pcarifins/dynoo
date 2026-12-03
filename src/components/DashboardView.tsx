import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getFirebase } from '../services/firebase';
import { calculateKpis, witaDay, witaRange, type Dimension, type Filters, type Grain, type Range } from '../services/kpi';
import { emptyKpiFeed, loadAttemptOrders, subscribeKpiFeeds } from '../services/kpiFeeds';
import { formatDuration } from '../services/leadTime';
import type { JobOrder, Workstation } from '../types';
import { useServerNow } from './ProcessTiming';

const input = 'w-full rounded-lg border border-slate-300 bg-white p-2 text-sm';
const panel = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4 sm:p-5';
const durations = {
  aging: 'Active aging', gltWait: 'GLT waiting', gltRun: 'GLT first-pass process',
  performanceWait: 'Performance waiting', performanceRun: 'Performance first-pass process',
  retestWait: 'Retest waiting', retestRun: 'Retest process', total: 'Completed Lead Time',
} as const;
const rate = (n: number, d: number) => d ? `${(100 * n / d).toFixed(1)}% (${n}/${d})` : 'Unavailable';

function Table({ columns, children }: { columns: string[]; children: ReactNode }) {
  return <div tabIndex={0} className="overflow-x-auto">
    <table className="w-full text-left text-sm">
      <thead className="bg-slate-50 text-slate-700"><tr>{columns.map((column) =>
        <th key={column} scope="col" className="whitespace-nowrap px-3 py-2 font-semibold">{column}</th>)}</tr></thead>
      <tbody className="divide-y divide-slate-100">{children}</tbody>
    </table>
  </div>;
}

function Row({ cells }: { cells: ReactNode[] }) {
  return <tr>{cells.map((cell, index) => <td key={index} className="px-3 py-2 align-top">{cell}</td>)}</tr>;
}

function Selector({ label, items, value, choose }: {
  label: string; items: string[]; value: string; choose: (value: string) => void;
}) {
  return <label className="block text-sm font-medium">{label}
    <select className={input} value={value} onChange={(event) => choose(event.target.value)}>
      <option value="">All</option>
      {items.map((item) => <option key={item}>{item}</option>)}
    </select>
  </label>;
}

import { OperationsOverview } from './OperationsOverview';
import type { OrderScope } from '../services/operationalQueries';
export function DashboardView(props: {
  scope: OrderScope; activeOrders: JobOrder[]; workstations: Workstation[]; activeReady: boolean; synced: boolean;
  onNavigateToGlt: () => void; onNavigateToPerf: () => void; onOpenNewJo?: () => void; onNavigateToCapacity: () => void;
}) {
  const [from, setFrom] = useState(() => witaDay(Date.now() - 6 * 86400000));
  const [through, setThrough] = useState(() => witaDay(Date.now()));
  const [range, setRange] = useState(() => witaRange(from, through));
  const [grain, setGrain] = useState<Grain>('day');
  const [dimension, setDimension] = useState<Dimension>('group');
  const [filters, setFilters] = useState<Filters>({ group: '', product: '', model: '' });
  const [error, setError] = useState('');
  const [retry, setRetry] = useState(0);

  return <div className="space-y-4">
    <header className="flex flex-wrap items-start justify-between gap-3">
      <div><h1 className="text-2xl font-bold">Real-time Operations</h1>
        <p className="text-sm text-slate-600">Active operations and selected period reporting · Asia/Makassar (WITA)</p></div>
      <nav aria-label="Operations" className="flex flex-wrap gap-2 text-sm">
        {[[props.onOpenNewJo, 'Receive JO'], [props.onNavigateToGlt, 'GLT queue'],
          [props.onNavigateToPerf, 'Performance queue'], [props.onNavigateToCapacity, 'Workstations']].map(([action, label]) =>
          action && <button type="button" key={label as string} className="rounded-lg border bg-white px-3 py-2"
            onClick={action as () => void}>{label as string}</button>)}
      </nav>
    </header>
    <details className={panel}><summary className="cursor-pointer font-semibold">Reporting filters</summary><form onSubmit={(event) => {
      event.preventDefault();
      try { setRange(witaRange(from, through)); setError(''); }
      catch (cause) { setError((cause as Error).message); }
    }}>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
        <label className="text-sm font-medium">From (WITA)<input className={input} type="date" value={from}
          required onChange={(event) => setFrom(event.target.value)} /></label>
        <label className="text-sm font-medium">Through (WITA)<input className={input} type="date" value={through}
          required onChange={(event) => setThrough(event.target.value)} /></label>
        <label className="text-sm font-medium">Trend period<select className={input} value={grain}
          onChange={(event) => setGrain(event.target.value as Grain)}>
          <option value="day">Day</option><option value="week">Week (Monday)</option><option value="month">Month</option>
        </select></label>
        <label className="text-sm font-medium">Trend breakdown<select className={input} value={dimension}
          onChange={(event) => setDimension(event.target.value as Dimension)}>
          <option value="group">Component group</option><option value="product">Product</option>
          <option value="model">Model</option><option value="station">Workstation</option>
        </select></label>
        <button type="submit" className="self-end rounded-lg bg-slate-900 p-2 text-sm font-semibold text-white">Apply date range</button>
      </div>
      {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    </form></details>
    <Analytics key={`${range.fromMs}:${range.toMs}:${retry}`} {...props} range={range} grain={grain} dimension={dimension}
      filters={filters} setFilters={setFilters} retry={() => setRetry((value) => value + 1)} />
  </div>;
}

function Analytics({ onNavigateToGlt, onNavigateToPerf, scope, activeOrders, workstations, activeReady, synced, range, grain, dimension, filters, setFilters, retry }: {
  scope: OrderScope; activeOrders: JobOrder[]; workstations: Workstation[]; activeReady: boolean; synced: boolean;
  onNavigateToGlt: () => void; onNavigateToPerf: () => void;
  range: Range; grain: Grain; dimension: Dimension; filters: Filters; setFilters: (filters: Filters) => void; retry: () => void;
}) {
  const { db } = getFirebase();
  const [feed, setFeed] = useState(emptyKpiFeed);
  const [related, setRelated] = useState<Record<string, JobOrder | null>>({});
  const [joinError, setJoinError] = useState('');
  const [trendPage, setTrendPage] = useState(0);
  const [agingPage, setAgingPage] = useState(0);
  const now = useServerNow();
  useEffect(() => subscribeKpiFeeds(db, range, setFeed, scope), [db, range, scope]);

  const known = new Set([...activeOrders, ...feed.data.received, ...feed.data.completed].map((job) => job.id));
  const missing = [...new Set(feed.data.attempts.map((attempt) => attempt.joId))]
    .filter((id) => !known.has(id) && !(id in related)).sort().join('\n');
  useEffect(() => {
    if (!missing || feed.loading || feed.cached || feed.error) return;
    let alive = true;
    setJoinError('');
    const ids = missing.split('\n');
    loadAttemptOrders(db, ids, scope).then((jobs) => {
      if (!alive) return;
      const byId = new Map(jobs.map((job) => [job.id, job]));
      setRelated((old) => ({ ...old, ...Object.fromEntries(ids.map((id) => [id, byId.get(id) ?? null])) }));
    }, (error) => { if (alive) setJoinError(error.message); });
    return () => { alive = false; };
  }, [db, scope, missing, feed.loading, feed.cached, feed.error]);

  const data = useMemo(() => calculateKpis({ scope, ...feed.data, active: activeOrders, stations: workstations,
    related: Object.values(related).filter((job): job is JobOrder => !!job), range, now, filters, grain, dimension }),
    [scope, feed.data, activeOrders, workstations, related, range, now, filters, grain, dimension]);
  const periodReady = !feed.loading && !feed.error;
  const partial = feed.truncated.length > 0 || !!missing;
  const dates = `${witaDay(range.fromMs)} to ${witaDay(range.toMs - 1)} WITA`;
  const display = (value: number) => periodReady ? value : '—';
  const pageSize = 20;
  const safeTrendPage = Math.min(trendPage, Math.max(0, Math.ceil(data.trends.length / pageSize) - 1));
  const safeAgingPage = Math.min(agingPage, Math.max(0, Math.ceil(data.activeAging.length / pageSize) - 1));
  function pages(page: number, total: number, setPage: (page: number) => void) {
    if (total <= pageSize) return;
    return <div className="flex items-center gap-3 text-sm">
      <button className="rounded border px-2 py-1 disabled:opacity-50" disabled={page === 0} onClick={() => setPage(page - 1)}>Previous</button>
      <span>{page * pageSize + 1}–{Math.min(total, (page + 1) * pageSize)} of {total}</span>
      <button className="rounded border px-2 py-1 disabled:opacity-50" disabled={(page + 1) * pageSize >= total} onClick={() => setPage(page + 1)}>Next</button>
    </div>;
  }

  return <div className="space-y-4">
    {activeReady && <OperationsOverview active={data.activeAging.map(({job}) => job)} now={now} finishGltCount={display(data.gltCompleted)}
      finishPerfCount={display(data.completed)} lead={periodReady ? formatDuration(data.durations.total.average) : '—'}
      aging={formatDuration(data.durations.aging.average)} onNavigateToGlt={onNavigateToGlt} onNavigateToPerf={onNavigateToPerf} />}
    <section className={panel} aria-label="Data coverage and freshness">
      <p role="status" className="text-sm font-semibold">
        {dates} · {feed.loading ? 'Loading report' : feed.error ? 'Report unavailable' : feed.pending ? 'Writes pending confirmation' :
          feed.cached || !synced ? 'Cached or awaiting synchronization' : 'Firestore synchronized'}
      </p>
      {feed.freshness !== undefined && <p className="text-xs text-slate-600">Oldest last-confirmed report snapshot · {
        new Intl.DateTimeFormat('en-GB', { dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Makassar' }).format(feed.freshness)
      } WITA (client observation time)</p>}
      {(feed.error || joinError) && <p role="alert" className="text-sm text-red-700">{feed.error || `Order details unavailable. ${joinError}`}
        <button type="button" className="ml-2 underline" onClick={retry}>Retry reporting</button></p>}
      {feed.truncated.length > 0 && <p role="status" className="text-sm font-semibold text-amber-900">
        Partial report · {feed.truncated.join(', ')} reached the query limit. Narrow the date range for complete results.</p>}
      {!!missing && periodReady && !joinError && <p className="text-sm text-slate-600">Loading related order dimensions…</p>}
      {now === undefined && <p className="text-xs text-slate-600">Waiting for server clock calibration. Live ages and calendar occupancy are unavailable.</p>}
      <div className="grid gap-3 sm:grid-cols-3">
        <Selector label="Component group" items={data.dimensions.groups} value={filters.group} choose={(group) => setFilters({ ...filters, group })} />
        <Selector label="Product" items={data.dimensions.products} value={filters.product} choose={(product) => setFilters({ ...filters, product })} />
        <Selector label="Model" items={data.dimensions.models} value={filters.model} choose={(model) => setFilters({ ...filters, model })} />
      </div>
    </section>

    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-5">
      {[
        ['Received in period', display(data.received)], ['Active now', activeReady ? data.active : '—'],
        ['Completed GOOD in period', display(data.completed)], ['JO with NG in period', display(data.ngOrders)],
        ['Awaiting retest now', activeReady ? data.awaitingRetest : '—'],
      ].map(([label, value]) => <div key={label} className="rounded-xl border border-slate-200 bg-white p-4">
        <dt className="text-sm text-slate-600">{label}</dt><dd className="mt-1 text-2xl font-bold tabular-nums">{value}</dd>
      </div>)}
    </dl>

    <details className={panel}><summary className="cursor-pointer font-bold">Detailed analytics</summary><section>
      <h2 className="font-bold">Lead Time and quality</h2>
      <p className="text-sm text-slate-600">Historical averages use recorded timestamp pairs. Active aging uses the server-aligned clock estimate.</p>
      <Table columns={['Metric', 'Average', 'Known / eligible']}>
        {Object.entries(durations).map(([key, title]) => {
          const value = data.durations[key as keyof typeof durations];
          const ready = key === 'aging' ? activeReady : periodReady;
          return <Row key={key} cells={[title, ready ? formatDuration(value.average) : '—', ready ? `${value.known} / ${value.total}` : '—']} />;
        })}
      </Table>
      <dl className="grid gap-3 text-sm sm:grid-cols-3">
        <div><dt className="font-semibold">First-pass GLT GOOD</dt>
          <dd>{periodReady ? rate(data.firstGltPass.numerator, data.firstGltPass.denominator) : '—'}</dd></div>
        <div><dt className="font-semibold">First-pass Performance GOOD</dt>
          <dd>{periodReady ? rate(data.firstPass.numerator, data.firstPass.denominator) : '—'}</dd></div>
        <div><dt className="font-semibold">NG rate · distinct orders tested</dt>
          <dd>{periodReady ? rate(data.ngOrders, data.retestRate.denominator) : '—'}</dd></div>
        <div><dt className="font-semibold">Retest rate · distinct orders</dt>
          <dd>{periodReady ? rate(data.retestRate.numerator, data.retestRate.denominator) : '—'}</dd></div>
      </dl>
      <p className="text-xs text-slate-600">Undated legacy records cannot be placed in a WITA reporting period. {
        periodReady ? `${data.duplicateSequences} conflicting attempt sequences excluded · ${data.orphanAttempts} attempts with unknown order details · ${data.undatedCompletedReceipts} received orders marked done without a valid finish.` : ''
      }</p>
    </section>

    <section className={panel}>
      <h2 className="font-bold">Workstation queue and throughput</h2>
      <p className="text-sm text-slate-600">{activeReady ? `${data.unstartedGlt} waiting at GLT · ${data.unassignedPerformance} unassigned in Performance.` : 'Loading active queues.'} GLT waiting orders remain in a shared queue. {activeReady && data.missingActiveStarts > 0 && `${data.missingActiveStarts} active runs lack a confirmed start.`}</p>
      <Table columns={['Station', 'Assigned queue now', 'Running now', 'Finished in period', 'Timed finishes', 'Observed calendar occupancy estimate']}>
        {data.stations.map((station) => <Row key={station.code} cells={[station.name, activeReady ? station.queued : '—',
          activeReady ? station.running : '—', display(station.finished), display(station.timedFinishes),
          !periodReady || !activeReady || station.calendarShare === undefined ? 'Unavailable' : `${(station.calendarShare * 100).toFixed(1)}%`]} />)}
      </Table>
      <p className="text-xs text-slate-600">Occupancy uses observed run intervals divided by elapsed calendar time. {
        partial ? 'The displayed estimate uses partial data. ' : ''
      }Operating hours and unrecorded runs are outside this calculation.</p>
    </section>

    <section className={panel}>
      <h2 className="font-bold">Trends</h2>
      {periodReady && !data.trends.length && <p className="text-sm text-slate-600">No timestamped activity matches the filters.</p>}
      {periodReady && !!data.trends.length && <>
        <Table columns={['Period (WITA)', 'Breakdown', 'Received', 'Completed GOOD', 'Finished attempts', 'NG attempts', 'Avg total Lead Time', 'Avg attempt process']}>
          {data.trends.slice(safeTrendPage * pageSize, (safeTrendPage + 1) * pageSize).map((row) =>
            <Row key={JSON.stringify([row.period, row.series])} cells={[row.period, row.series, row.received, row.completed, row.attempts, row.ng,
              formatDuration(row.leadN ? row.leadMs / row.leadN : undefined), formatDuration(row.processN ? row.processMs / row.processN : undefined)]} />)}
        </Table>
        {pages(safeTrendPage, data.trends.length, setTrendPage)}
      </>}
    </section>

    <section className={panel}>
      <h2 className="font-bold">Active JO aging</h2>
      {activeReady && !data.activeAging.length && <p className="text-sm text-slate-600">No active orders match the filters.</p>}
      {activeReady && !!data.activeAging.length && <>
        <Table columns={['Job order', 'Component', 'Model', 'Stage', 'Age since receipt']}>
          {data.activeAging.slice(safeAgingPage * pageSize, (safeAgingPage + 1) * pageSize).map(({ job, age }) =>
            <Row key={job.id} cells={[job.joNumber, job.componentName, job.model, job.status === 'MRI Review' ? 'Retest Review' : job.status,
              formatDuration(age)]} />)}
        </Table>
        {pages(safeAgingPage, data.activeAging.length, setAgingPage)}
      </>}
    </section></details>
  </div>;
}
