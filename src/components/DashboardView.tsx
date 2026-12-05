import { useEffect, useMemo, useState, type ReactNode } from 'react';
import { getFirebase } from '../services/firebase';
import { bucket, calculateKpis, witaDay, witaRange, witaWeeks, type Dimension, type Filters, type Grain, type Range } from '../services/kpi';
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

import type { OrderScope } from '../services/operationalQueries';
export function DashboardView(props: {
  scope: OrderScope; activeOrders: JobOrder[]; workstations: Workstation[]; activeReady: boolean; synced: boolean;
  onNavigateToGlt: () => void; onNavigateToPerf: () => void; onOpenNewJo?: () => void; onNavigateToCapacity: () => void;
}) {
  const [month,setMonth] = useState(() => witaDay(Date.now()).slice(0,7));
  const range = useMemo(() => {
    const last = new Date(Date.UTC(Number(month.slice(0,4)),Number(month.slice(5,7)),0)).toISOString().slice(0,10);
    return witaRange(month+'-01',last);
  },[month]);
  const grain: Grain = 'week';
  const [dimension,setDimension] = useState<Dimension>('group');
  const [filters, setFilters] = useState<Filters>({ group: '', product: '', model: '' });
  const [retry, setRetry] = useState(0);

  return <div className="space-y-4">
    <header className="flex flex-wrap items-center justify-between gap-3">
      <div><h1 className="text-2xl font-bold">Monthly Performance</h1>
        <p className="text-sm text-slate-600">Weekly evaluation · Monthly reporting · WITA</p></div>
      <label className="text-sm font-medium">Reporting month<input aria-label="Reporting month" className={input} type="month" value={month}
        max={witaDay(Date.now()).slice(0,7)} min="2000-01" onChange={e=>{if(/^\d{4}-\d{2}$/.test(e.target.value)&&e.target.value<=witaDay(Date.now()).slice(0,7)&&e.target.value>='2000-01')setMonth(e.target.value);}} /></label>
    </header>
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <label>Trend breakdown <select className="rounded border bg-white p-2" value={dimension} onChange={e=>setDimension(e.target.value as Dimension)}>
        <option value="group">Component group</option><option value="product">Product</option><option value="model">Model</option><option value="station">Workstation</option>
      </select></label>
    </div>
    <Analytics key={`${range.fromMs}:${range.toMs}:${retry}`} {...props} range={range} grain={grain} dimension={dimension}
      filters={filters} setFilters={setFilters} retry={() => setRetry((value) => value + 1)} />
  </div>;
}

function Analytics({ scope, activeOrders, workstations, activeReady, synced, range, grain, dimension, filters, setFilters, retry }: {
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
  useEffect(() => subscribeKpiFeeds(db, range, setFeed, scope,true), [db, range, scope]);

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

  const weeks = useMemo(() => {
    const result: {label:string;range:Range;data:ReturnType<typeof calculateKpis>;future:boolean}[] = [];
    for(const weekRange of witaWeeks(range)){
      result.push({label:'W'+(result.length+1),range:weekRange,future:weekRange.fromMs>(now??Date.now()),
        data:calculateKpis({scope,...feed.data,active:activeOrders,stations:workstations,related:Object.values(related).filter((j):j is JobOrder=>!!j),range:weekRange,now,filters,grain:'week',dimension})});
    }
    return result;
  },[range,now,scope,feed.data,activeOrders,workstations,related,filters,dimension]);
  const reportReady=periodReady && !missing && !joinError && !feed.truncated.length && !feed.cached && !feed.pending && synced;
  const [showInsights,setShowInsights]=useState(false);
  const hour=(v:number|undefined)=>v===undefined?undefined:v/3600000;
  const points=(fn:(v:typeof data)=>number|undefined)=>weeks.map(w=>({label:w.label,value:reportReady&&!w.future?fn(w.data):undefined}));
  return <div className="space-y-4">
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
      <div className="grid gap-3 sm:grid-cols-4">
        <Selector label="Workstation" items={workstations.map(s=>s.code)} value={filters.station??''} choose={station=>setFilters({...filters,station})} />
        <Selector label="Component group" items={data.dimensions.groups} value={filters.group} choose={(group) => setFilters({ ...filters, group })} />
        <Selector label="Product" items={data.dimensions.products} value={filters.product} choose={(product) => setFilters({ ...filters, product })} />
        <Selector label="Model" items={data.dimensions.models} value={filters.model} choose={(model) => setFilters({ ...filters, model })} />
      </div>
    </section>

    <dl className="grid grid-cols-2 gap-3 lg:grid-cols-3 xl:grid-cols-6">
      {[
        ['Received JO',display(data.received),'text-sky-700'],
        ['GLT GOOD',display(data.gltCompleted),'text-sky-700'],
        ['Final GOOD',display(data.completed),'text-emerald-700'],
        ['Average total LT',periodReady?formatDuration(data.durations.total.average):'—','text-purple-700'],
        ['Performance FPY',periodReady?rate(data.firstPass.numerator,data.firstPass.denominator):'—','text-emerald-700'],
        ['JO with NG',display(data.ngOrders),'text-red-700'],
      ].map(([label,value,color])=><div key={label} className="min-w-0 rounded-xl border border-slate-200 bg-white p-3">
        <dt className="text-xs text-slate-600">{label}</dt><dd className={'mt-2 text-xl font-bold tabular-nums break-words '+color}>{value}</dd>
      </div>)}
    </dl>
    <div className="flex flex-wrap items-center justify-between gap-2"><h2 className="font-bold">Performance analytics</h2><button type="button" aria-expanded={showInsights} className="rounded-full border border-blue-200 px-3 py-1 text-xs font-semibold text-blue-800" onClick={()=>setShowInsights(v=>!v)} aria-label="AI Summary">AI Summary</button></div>
    {showInsights&&<section className={panel}><h3 className="font-semibold">AI Summary · selected month and filters</h3>{reportReady?<div className="grid gap-2 md:grid-cols-3 text-sm"><div><b>Output & quality</b><p>{data.received} received · {data.completed} final GOOD · {data.ngOrders} JO with NG. Performance FPY: {rate(data.firstPass.numerator,data.firstPass.denominator)}.</p></div><div><b>Lead time</b><p>{['Engine','Power Train','Cylinder'].map(k=>k+': '+formatDuration(data.leadTimeByFamily[k]?.average)).join(' · ')}. Total completed average {formatDuration(data.durations.total.average)}.</p></div><div><b>Current work in progress</b><p>{data.active} open JO; {data.unassignedPerformance} unassigned; {data.awaitingRetest} awaiting review. {data.retestRate.numerator} retested JO in period.</p></div></div>:<p className="text-sm">Summary requires a complete confirmed report.</p>}<p className="text-xs text-slate-500">Computed summary from selected KPI data; no external LLM or estimated values.</p></section>}
    <section className="grid gap-3 lg:grid-cols-2 items-stretch" aria-label="Weekly performance charts">
      <MetricChart title="Weekly testing achievement" series={[{name:'Received JO',color:'#0ea5e9',points:points(v=>v.received)},{name:'Final GOOD',color:'#10b981',points:points(v=>v.completed)}]}/>
      <MetricChart title="Weekly total Lead Time (hours)" series={['Engine','Power Train','Cylinder'].map((name,i)=>({name,color:['#2563eb','#0d9488','#9333ea'][i],points:points(v=>hour(v.leadTimeByFamily[name]?.average))}))} note="Completed JO; separate family averages. Missing values are blank."/>
      <MetricChart title="Waiting and process time (hours)" series={[
        {name:'GLT waiting',color:'#94a3b8',points:points(v=>hour(v.durations.gltWait.average))},
        {name:'GLT process',color:'#0ea5e9',points:points(v=>hour(v.durations.gltRun.average))},
        {name:'Testing waiting',color:'#f59e0b',points:points(v=>hour(v.durations.performanceWait.average))},
        {name:'Testing process',color:'#10b981',points:points(v=>hour(v.durations.performanceRun.average))}]} note="Independent stage averages; not an additive total."/>
      <MetricChart title="Weekly performance first-pass yield (%)" line ceiling={100} series={[{name:'FPY',color:'#10b981',points:points(v=>v.firstPass.denominator?100*v.firstPass.numerator/v.firstPass.denominator:undefined)}]}/>
      <MetricChart title="Weekly NG and retest orders" series={[{name:'NG JO',color:'#ef4444',points:points(v=>v.ngOrders)},{name:'Retested JO',color:'#f59e0b',points:points(v=>v.retestRate.numerator)}]}/>
      <MetricChart title="Monthly workstation throughput" horizontal series={[{name:'Finished attempts (all judgments)',color:'#0ea5e9',points:data.stations.map(s=>({label:s.code,value:reportReady?s.finished:undefined}))}]}/>
      <div className="lg:col-span-2"><YieldDonut ready={reportReady} good={data.firstPass.numerator} total={data.firstPass.denominator}/></div>
    </section>
    <section className={panel}><h2 className="font-bold">Weekly evaluation</h2>
      <p className="text-xs text-slate-600">{weeks.map(w=>w.label+': '+witaDay(w.range.fromMs).slice(5)+'–'+witaDay(w.range.toMs-1).slice(5)).join(' · ')}. Future weeks are blank; current week is partial.</p>
      <Table columns={['KPI',...weeks.map(w=>w.label),'Monthly']}>
        {([
          ['Received JO',(v:typeof data)=>v.received],
          ['GLT GOOD',(v:typeof data)=>v.gltCompleted],
          ['Final GOOD',(v:typeof data)=>v.completed],
          ['NG JO',(v:typeof data)=>v.ngOrders],
          ['Retested JO',(v:typeof data)=>v.retestRate.numerator],
          ['Average total LT',(v:typeof data)=>formatDuration(v.durations.total.average)],
          ['Performance FPY',(v:typeof data)=>rate(v.firstPass.numerator,v.firstPass.denominator)],
        ] as const).map(([label,fn])=><Row key={label} cells={[label,...weeks.map(w=>reportReady&&!w.future?fn(w.data):'—'),reportReady?fn(data):'—']}/>)}
      </Table><p className="text-xs text-slate-600">Monthly values are calculated directly from period records. Distinct JO counts may overlap across weeks.</p>
    </section>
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

type MetricSeries={name:string;color:string;points:{label:string;value:number|undefined}[]};
function MetricChart({title,series,line=false,horizontal=false,ceiling,note}:{title:string;series:MetricSeries[];line?:boolean;horizontal?:boolean;ceiling?:number;note?:string}){
  const [hover,setHover]=useState('');
  const labels=series[0]?.points.map(p=>p.label)??[];
  const values=series.flatMap(s=>s.points.map(p=>p.value)).filter((v):v is number=>v!==undefined);
  const max=ceiling??Math.max(1,...values);
  const width=480,height=190,left=42,top=15,bottom=145,step=(width-left-12)/Math.max(1,labels.length);
  const x=(i:number)=>left+step*(i+.5),y=(v:number)=>bottom-(bottom-top)*v/max;
  return <section className={panel}><h2 className="font-bold">{title}</h2>
    {values.length===0?<div className="min-h-36 grid place-items-center text-sm text-slate-500">No confirmed data available</div>:horizontal?<div className="space-y-2">{series[0]?.points.map(p=><div key={p.label} className="grid grid-cols-[44px_1fr_42px] items-center gap-2 text-xs"><b>{p.label}</b><div className="h-4 rounded bg-slate-100"><div tabIndex={0} onFocus={()=>setHover(p.label+': '+(p.value??'—'))} onMouseEnter={()=>setHover(p.label+': '+(p.value??'—'))} onMouseLeave={()=>setHover('')} title={p.label+': '+(p.value??'—')} className="h-full rounded" style={{width:((p.value??0)/max*100)+'%',background:series[0].color}}/></div><span>{p.value??'—'}</span></div>)}</div>:<svg role="img" aria-label={title} viewBox={`0 0 ${width} ${height}`} className="w-full">
      {[0,.25,.5,.75,1].map(f=><g key={f}><line x1={left} x2={width-12} y1={y(max*f)} y2={y(max*f)} stroke="#e2e8f0"/><text x={left-5} y={y(max*f)+3} fontSize="10" textAnchor="end" fill="#64748b">{Number((max*f).toFixed(1))}</text></g>)}
      {labels.map((l,i)=><text key={l} x={x(i)} y={bottom+18} textAnchor="middle" fontSize={labels.length>8?9:11} fill="#475569">{l}</text>)}
      {series.map((s,k)=><g key={s.name}>{s.points.map((p,i)=>{
        if(p.value===undefined)return null;
        const v=p.value,prev=s.points[i-1]?.value,bw=step*.76/series.length;
        const label=p.label+" · "+s.name+": "+Number(v.toFixed(2));
        const interactive={tabIndex:0,onMouseEnter:()=>setHover(label),onMouseLeave:()=>setHover(""),onFocus:()=>setHover(label),onBlur:()=>setHover("")};
        return line?<g key={i} {...interactive}>{prev!==undefined&&<line x1={x(i-1)} y1={y(prev)} x2={x(i)} y2={y(v)} stroke={s.color} strokeWidth="2.5"/>}<circle cx={x(i)} cy={y(v)} r="5" fill={s.color}><title>{label}</title></circle><text x={x(i)} y={Math.max(10,y(v)-8)} fontSize="9" textAnchor="middle" fill={s.color}>{Number(v.toFixed(1))}</text></g>:<g key={i} {...interactive}><rect x={x(i)-step*.38+k*bw} y={y(v)} width={Math.max(1,bw-2)} height={Math.max(2,bottom-y(v))} rx="2" fill={s.color}><title>{label}</title></rect><text x={x(i)-step*.38+k*bw+bw/2} y={Math.max(10,y(v)-4)} textAnchor="middle" fontSize={series.length>2?8:10} fill="#334155">{Number(v.toFixed(1))}</text></g>;
      })}</g>)}
    </svg>}
    <p aria-live="polite" className="min-h-5 text-xs text-slate-600">{hover||"Hover or focus a value for details"}</p>
    <div className="flex flex-wrap gap-x-3 gap-y-1 text-xs">{series.map(s=><span key={s.name} className="inline-flex items-center gap-1"><i className="inline-block h-2.5 w-2.5 rounded-sm" style={{background:s.color}}/>{s.name}</span>)}</div>
    {note&&<p className="text-xs text-slate-600">{note}</p>}
  </section>;
}

function YieldDonut({ready,good,total}:{ready:boolean;good:number;total:number}){const pct=total?good/total*100:0;return <section className={panel}><h2 className="font-bold">Performance first-pass judgment</h2>{!ready||!total?<p className="text-sm text-slate-500">No confirmed first-pass judgments.</p>:<div className="flex flex-wrap items-center justify-center gap-5"><svg viewBox="0 0 120 120" role="img" aria-label="First-pass GOOD and NG" className="w-36"><circle cx="60" cy="60" r="46" stroke="#ef4444" strokeWidth="16" fill="none"><title>NG: {total-good}</title></circle><circle cx="60" cy="60" r="46" stroke="#10b981" strokeWidth="16" fill="none" pathLength="100" strokeDasharray={pct+' 100'} transform="rotate(-90 60 60)"><title>GOOD: {good}</title></circle><text x="60" y="64" textAnchor="middle" fontSize="19" fontWeight="700" fill="#142e50">{pct.toFixed(1)}%</text></svg><div className="text-sm space-y-2"><p className="text-emerald-700">GOOD · {good}</p><p className="text-red-700">NG · {total-good}</p><p>Total · {total}</p></div></div>}</section>;}
