import { useEffect, useState, type FormEvent } from 'react';
import { canRunDemo, demoAnswers, demoCertificate, demoHistory, demoJob, demoProducts, demoProduct, demoRoles, demoSheet,
  demoStations, demoStorageKey, restoreDemo, seedDemo, updateDemo, type DemoOrder, type DemoRole } from '../services/demo';
import { evaluateSheet } from '../services/checksheets';
import { calculateKpis, witaDay, witaRange } from '../services/kpi';
import { formatDuration } from '../services/leadTime';

const tabs = ['Dashboard', 'Workstations', 'Capacity', 'JO Receiving', 'JO Pipeline', 'GLT Gate', 'Performance Testing', 'Supervisor SLA', 'Retest Review', 'Admin Center', 'JO History', 'UAT Assistant'] as const;
type View = typeof tabs[number];
const masterTabs = ['Product Master', 'Checksheet Master', 'Engineering Standard Profile', 'Template Relationship', 'Workstation Master', 'Assembler Master', 'Staff and User Management'] as const;
const panel = 'space-y-3 rounded-xl border border-slate-200 bg-white p-4';
const control = 'w-full rounded-md border border-slate-300 bg-white p-2';
const button = 'rounded-md border border-slate-300 px-3 py-2 text-sm font-semibold disabled:opacity-50';
const primary = 'rounded-md bg-slate-900 px-3 py-2 text-sm font-semibold text-white disabled:opacity-50';
const wita = new Intl.DateTimeFormat('en-GB', {dateStyle: 'medium', timeStyle: 'medium', timeZone: 'Asia/Makassar'});
const timeLabel = (at: number) => wita.format(at) + ' WITA';

export default function DemoWorkspace() {
  const [state, setState] = useState(() => {
    try { return restoreDemo(localStorage); } catch { return seedDemo(); }
  });
  const [role, setRole] = useState<DemoRole>('Admin');
  const [view, setView] = useState<View>('Dashboard');
  const [master, setMaster] = useState<typeof masterTabs[number]>('Product Master');
  const [selected, setSelected] = useState('');
  const [answers, setAnswers] = useState<Record<string, string | number>>({});
  const [now, setNow] = useState(Date.now);
  const [error, setError] = useState('');
  const [storageError, setStorageError] = useState(false);
  const [downloading, setDownloading] = useState(false);
  const [reference, setReference] = useState<{ products: number; templates: number; profiles: number; links: number }>();
  const [from, setFrom] = useState(() => witaDay(Date.now() - 6 * 86400000));
  const [through, setThrough] = useState(() => witaDay(Date.now()));

  useEffect(() => {
    try { localStorage.setItem(demoStorageKey, JSON.stringify(state)); } catch { setStorageError(true); }
  }, [state]);
  useEffect(() => {
    const id = window.setInterval(() => setNow(Date.now()), 1000);
    return () => window.clearInterval(id);
  }, []);

  const order = state.orders.find((item) => item.id === selected);
  const canDispatch = role === 'Admin' || role === 'Supervisor';
  const canReview = role === 'Admin' || role === 'QA Master';

  function action(input: Parameters<typeof updateDemo>[2]) {
    try {
      setState(updateDemo(state, role, input));
      setError('');
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : 'Demo action failed.');
      return false;
    }
  }

  function navigate(next: View, id = '') {
    setView(next); setSelected(id); setAnswers({}); setError('');
  }

  function receive(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = new FormData(event.currentTarget);
    const id = String(fields.get('number')).trim().toUpperCase();
    if (action({ type: 'receive', id, serial: String(fields.get('serial')), productId: String(fields.get('product')) })) navigate('GLT Gate', id);
  }

  async function download(item: DemoOrder) {
    setDownloading(true);
    setError('');
    try {
      const evidence = demoCertificate(item);
      const { downloadDemoCertificate } = await import('../services/certificatePdf');
      await downloadDemoCertificate(evidence);
    } catch (cause) { setError(cause instanceof Error ? cause.message : 'Demo PDF unavailable.'); }
    finally { setDownloading(false); }
  }

  function orders(items: DemoOrder[]) {
    return <div className="space-y-2">{!items.length && <p className="text-sm text-slate-600">No demo orders in this queue.</p>}
      {items.map((item) => {
        const product = demoProduct(item.productId);
        return <button type="button" key={item.id} aria-pressed={selected === item.id} className={`${button} mr-2 text-left aria-pressed:border-slate-900 aria-pressed:bg-slate-100`}
          onClick={() => { setSelected(item.id); setAnswers({}); setError(''); }}>{item.id} · {product.component} · {item.stage}</button>;
      })}
    </div>;
  }

  function testQueue(process: 'GLT' | 'Performance') {
    const candidates = state.orders.filter((item) => item.stage === (process === 'GLT' ? 'In GLT' : 'In Performance'));
    const item = candidates.find((entry) => entry.id === selected);
    const run = item?.running;
    let judgment = '';
    if (run) {
      try { judgment = evaluateSheet(run.sheet, answers).result; } catch { /* Required fields are handled on submit. */ }
    }
    return <div className={panel}>
      <p className="text-sm">Switch to the assigned operator role to start and submit a simulated checksheet.</p>
      {orders(candidates)}
      {item && <div className="space-y-3 border-t border-slate-200 pt-3">
        <h2 className="font-bold">{item.id} · {process}</h2>
        {item.authorization && <p>Retest authorized · {item.authorization.action}</p>}
        {process === 'Performance' && <p>Assigned station · {item.assigned ?? 'Awaiting supervisor allocation'}</p>}
        {!run && <button className={primary} disabled={!canRunDemo(item, role)} onClick={() => action({ type: 'start', id: item.id })}>
          {process === 'GLT' ? 'Start GLT' : 'Start Testing'}</button>}
        {run && <>
          <p>Started {timeLabel(run.started)} · Process elapsed {formatDuration(Math.max(0, now - run.started))}</p>
          <p>{run.sheet.name} · Pinned revision r{run.sheet.templateRevision} · Simulated measurements</p>
          <form className="space-y-3" onSubmit={(event) => {
            event.preventDefault();
            if (action({ type: 'finish', id: item.id, answers })) setAnswers({});
          }}>
            <fieldset disabled={run.operator !== role} className="space-y-3 disabled:opacity-60">
              <div className="grid gap-3 sm:grid-cols-2">
                {run.sheet.fields.map((field) => <label className="block text-sm" key={field.id}>
                  {field.label}{field.unit && ' · ' + field.unit}{field.required && ' *'}
                  {field.kind === 'judgment' || field.kind === 'dropdown' ? <select className={control} value={answers[field.id] ?? ''}
                    onChange={(event) => setAnswers({ ...answers, [field.id]: event.target.value })}>
                    <option value="">Select</option>
                    {(field.kind === 'judgment' ? ['GOOD', 'NG'] : field.options).map((value) => <option key={value}>{value}</option>)}
                  </select> : <input className={control} type={field.kind === 'number' ? 'number' : 'text'} step="any"
                    value={answers[field.id] ?? ''} onChange={(event) => setAnswers({ ...answers, [field.id]: event.target.value })} />}
                  {field.min !== null && <span>Simulated range {field.min}–{field.max}</span>}
                </label>)}
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button type="button" className={button} onClick={() => setAnswers(demoAnswers(run.sheet))}>Fill simulated GOOD</button>
                <button type="button" className={button} onClick={() => setAnswers(demoAnswers(run.sheet, false))}>Fill simulated NG</button>
                <button className={primary}>Submit checksheet</button>
                {judgment && <strong>Judgment · {judgment}</strong>}
              </div>
            </fieldset>
          </form>
        </>}
      </div>}
    </div>;
  }

  function dashboard() {
    let range;
    try { range = witaRange(from, through); } catch {
      return <div className={panel}>{dates()}<p role="alert">Choose a valid WITA date range of up to 93 days.</p></div>;
    }
    const jobs = state.orders.map(demoJob);
    const data = calculateKpis({ received: jobs, completed: jobs, active: jobs, attempts: state.orders.flatMap(demoHistory),
      related: [], stations: demoStations, range, now, filters: { group: '', product: '', model: '' }, grain: 'day', dimension: 'station' });
    return <>
      <div className={panel}>{dates()}</div>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        {([['Received', data.received], ['Active', data.active], ['Completed GOOD', data.completed], ['NG orders', data.ngOrders],
          ['First-pass Performance GOOD', `${data.firstPass.numerator}/${data.firstPass.denominator}`], ['Retest rate', `${data.retestRate.numerator}/${data.retestRate.denominator}`],
          ['Average Lead Time', formatDuration(data.durations.total.average)], ['Average active aging', formatDuration(data.durations.aging.average)]] as const)
          .map(([label, value]) => <div className={panel} key={label}><h2 className="text-sm text-slate-600">{label}</h2><p className="text-2xl font-bold">{value}</p></div>)}
      </div>
      <div className={panel}><h2 className="font-bold">Workstation activity</h2>
        {data.stations.map((station) => <p key={station.code}>{station.name} · Queued {station.queued} · Running {station.running} · Finished {station.finished}</p>)}
      </div>
    </>;
  }

  function dates() {
    return <div className="grid gap-2 text-sm sm:grid-cols-2">
      <label>From (WITA)<input className={control} type="date" value={from} onChange={(event) => setFrom(event.target.value)} /></label>
      <label>Through (WITA)<input className={control} type="date" value={through} onChange={(event) => setThrough(event.target.value)} /></label>
    </div>;
  }

  return <div className="min-h-screen bg-[#F8F9FA] text-slate-900">
    <div className="sticky top-0 z-10 bg-amber-100 p-2 text-center text-sm font-bold text-amber-950" role="status">
      DEMO MODE — Authentication Disabled — Simulated Data
    </div>
    <header className="border-b border-slate-200 bg-white">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 py-3">
        <p className="text-lg font-extrabold">DynoDyn · {role === 'Admin' ? 'Demo Admin' : 'Demo ' + role}</p>
        <label className="flex items-center gap-2 text-sm font-medium">Demo role
          <select className={control} value={role} onChange={(event) => { setRole(event.target.value as DemoRole); setError(''); }}>
            {demoRoles.map((value) => <option key={value}>{value}</option>)}
          </select>
        </label>
      </div>
      <nav aria-label="Demo modules" className="mx-auto flex max-w-7xl flex-wrap gap-2 px-4 pb-3">
        {tabs.map((tab) => <button key={tab} aria-current={tab === view ? 'page' : undefined} className={tab === view ? primary : button} onClick={() => navigate(tab)}>{tab}</button>)}
      </nav>
    </header>
    <main className="mx-auto max-w-7xl space-y-4 p-4 sm:p-6">
      <p className="text-xs font-semibold">Demo Mode · Device-local data and simulated timestamps</p>
      <h1 className="text-2xl font-bold">{view}</h1>
      {(error || storageError) && <p className="text-sm text-red-700" role="alert">{error || 'Browser storage is unavailable. Changes will be lost when this page closes.'}</p>}
      {view === 'Dashboard' && dashboard()}
      {(view === 'Workstations' || view === 'Capacity') && <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {demoStations.map((station) => <article key={station.id} className={panel}><h2 className="font-bold">{station.name}</h2><p>{station.code} · {station.category}</p>
          <p>{state.orders.filter((item) => item.running?.station === station.code).length} running · {state.orders.filter((item) => item.stage === 'In Performance' && !item.running && item.assigned === station.code).length} queued</p></article>)}
      </div>}
      {view === 'JO Receiving' && <form className={panel} onSubmit={receive}>
        <label className="block">Job order number<input className={control} name="number" required placeholder="DEMO-2410010" /></label>
        <label className="block">Product<select className={control} name="product">{demoProducts.map((entry) => <option key={entry.id} value={entry.id}>{entry.component} · {entry.model}</option>)}</select></label>
        <label className="block">Simulated serial number<input className={control} name="serial" required maxLength={120} /></label>
        <button className={primary} disabled={role === 'QA Master'}>Register Job Order</button>
      </form>}
      {view === 'JO Pipeline' && <div className={panel}>
        {orders(state.orders)}
        {order && <div className="flex flex-wrap gap-2">
          <button className={button} onClick={() => navigate('JO History', order.id)}>View order history</button>
          {order.stage !== 'Done' && <button className={primary}
            onClick={() => navigate(order.stage === 'In GLT' ? 'GLT Gate' : order.stage === 'Retest Review' ? 'Retest Review' :
              order.assigned ? 'Performance Testing' : 'Supervisor SLA', order.id)}>Open current step</button>}
        </div>}
      </div>}
      {view === 'UAT Assistant' && <p className={panel}>The staging UAT Assistant requires authenticated staging and real Firestore transactions. Use the demo modules to practice locally.</p>}
      {view === 'GLT Gate' && testQueue('GLT')}
      {view === 'Performance Testing' && testQueue('Performance')}
      {view === 'Supervisor SLA' && <div className={panel}>
        {orders(state.orders.filter((item) => item.stage === 'In Performance' && !item.assigned))}
        {order?.stage === 'In Performance' && !order.assigned && <button className={primary} disabled={!canDispatch}
          onClick={() => action({ type: 'assign', id: order.id })}>Allocate {demoProduct(order.productId).station}</button>}
      </div>}
      {view === 'Retest Review' && <div className={panel}>
        {orders(state.orders.filter((item) => item.stage === 'Retest Review'))}
        {order?.stage === 'Retest Review' && <form className="space-y-3" onSubmit={(event) => {
          event.preventDefault();
          action({ type: 'authorize', id: order.id, correction: String(new FormData(event.currentTarget).get('correction')) });
        }}>
          <p>{order.attempts.at(-1)?.process} · NG</p>
          <label className="block">Corrective action<input className={control} name="correction" required maxLength={500} /></label>
          <button className={primary} disabled={!canDispatch}>Authorize Retest</button>
        </form>}
      </div>}
      {view === 'Admin Center' && <div className={panel}>
        <label className="block">Master data section<select className={control} value={master} onChange={(event) => setMaster(event.target.value as typeof master)}>
          {masterTabs.map((tab) => <option key={tab}>{tab}</option>)}</select></label>
        {master === 'Product Master' && demoProducts.map((product) => <p key={product.id}>{product.component} · {product.model}</p>)}
        {master === 'Template Relationship' && demoProducts.map((product) => <p key={product.id}>{product.model} · GLT {product.gate} → Performance {product.station}</p>)}
        {master === 'Checksheet Master' && demoProducts.flatMap((product) => (['GLT', 'Performance'] as const).map((process) => {
          const sheet = demoSheet(product.id, process, state.revision);
          return <p key={sheet.id}>{sheet.name} · r{state.revision} · {sheet.fields.length} fields</p>;
        }))}
        {master === 'Engineering Standard Profile' && <>
          <p>Simulated standard r{state.revision} · Oil temperature max {state.revision % 2 ? 95 : 90} °C</p>
          <button className={primary} disabled={!canReview} onClick={() => action({ type: 'revise' })}>Publish simulated revision</button>
        </>}
        {master === 'Workstation Master' && <p>{demoStations.map((station) => station.code).join(' · ')}</p>}
        {master === 'Assembler Master' && <p>Demo Assembly Team · active</p>}
        {master === 'Staff and User Management' && <p>{demoRoles.join(' · ')}. Role switching is local to this demo.</p>}
        <button className={button} onClick={async () => {
          try {
            const { default: source } = await import('../data/reference/aquality-catalog.json');
            setReference({ products: source.products.length, templates: source.templates.length, profiles: source.standards.length, links: source.relationships.length });
          } catch { setError('The bundled reference could not be opened.'); }
        }}>Inspect bundled AQuality PRO reference</button>
        {reference && <p>Read-only reference · {reference.products} products · {reference.templates} templates · {reference.profiles} standard profiles · {reference.links} relationships</p>}
      </div>}
      {view === 'JO History' && <div className={panel}>
        {orders(state.orders)}
        {order && <>
          <h2 className="font-bold">{order.id} · {order.serial}</h2>
          <p>Simulated receipt · {timeLabel(order.received)} · {order.stage === 'Done' ? 'Lead Time' : 'Current aging'} {formatDuration(Math.max(0, (order.stage === 'Done' ? order.attempts.at(-1)!.finished : now) - order.received))}</p>
          {order.attempts.map((attempt) => <details key={attempt.id} className="border-t border-slate-200 py-2">
            <summary>{attempt.process} #{attempt.number} · {attempt.result} · {attempt.station} · r{attempt.sheet.templateRevision}</summary>
            <p>Simulated · {timeLabel(attempt.started)} → {timeLabel(attempt.finished)} · Demo {attempt.operator}</p>
            {attempt.authorization && <p>Retest · {attempt.authorization.action}</p>}
            {Object.entries(attempt.measurements).map(([id, value]) => <p key={id}>{attempt.sheet.fields.find((field) => field.id === id)?.label} · {String(value.value)} {value.unit} · {value.result}</p>)}
          </details>)}
          {order.stage === 'Done' && <button className={primary} disabled={downloading} onClick={() => void download(order)}>Download Demo PDF</button>}
        </>}
      </div>}
    </main>
  </div>;
}
