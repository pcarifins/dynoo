import {useEffect,useRef,useState} from 'react';
import type {JobOrder,Workstation} from '../types';
import {useServerNow,LiveElapsed} from './ProcessTiming';
import {formatFirestoreTimestamp} from '../services/db';

import {getFirebase} from '../services/firebase';
import {emptyKpiFeed,subscribeKpiFeeds} from '../services/kpiFeeds';
import {calculateKpis,dailyStationCompletions,witaDay,witaRange} from '../services/kpi';
import type {OrderScope} from '../services/operationalQueries';

function DailySummary({scope,day,jobs,stations,now,feed}:{scope:OrderScope;day:string;jobs:JobOrder[];stations:Workstation[];now:number;feed:typeof emptyKpiFeed}){
  const ready=!feed.loading&&!feed.error&&!feed.cached&&!feed.pending&&!feed.truncated.length;
  const data=calculateKpis({scope,...feed.data,active:jobs,related:[],stations,range:witaRange(day,day),now,filters:{group:'',product:'',model:''},grain:'day',dimension:'group'});
  return <div><div className="capacity-daily">{[
    ['Received today',data.received],['GLT GOOD today',data.gltCompleted],['Final GOOD today',data.completed],['NG JO today',data.ngOrders]
  ].map(([label,n])=><div key={label}><small>{label}</small><strong>{ready?n:'—'}</strong></div>)}</div>
    {(!ready||feed.truncated.length>0)&&<small role="status">{feed.error?'Daily reporting unavailable':feed.truncated.length?'Partial daily report · query limit reached':'Daily reporting awaiting confirmed data'}</small>}</div>;
}

const groups=[
  {key:'GLT Gates',label:'GLT Inspection Gates',codes:['GLT-E','GLT-PT']},
  {key:'Engine & Cylinder',label:'Engine Test Stations',codes:['D1','D2','D3','TB-CYL']},
  {key:'Power Train',label:'Power Train & Bench Stations',codes:['TB1','TB2','TB3','MB']},
];
const codes=groups.flatMap(g=>g.codes);
const colors: Record<string,string>={Available:'#94a3b8',Waiting:'#facc15',Testing:'#60a5fa','NG / retest':'#fb7185',Maintenance:'#fbbf24',Stale:'#fb923c',Unconfirmed:'#fb923c'};
export function LiveCapacity({scope,jobOrders,workstations,connection,lastSync,estimate,onBack,onOrder,onStation}:{
  scope?:OrderScope;jobOrders:JobOrder[];workstations:Workstation[];connection:string;lastSync:number;estimate?:number;onBack?:()=>void;onOrder?:(job:JobOrder)=>void;onStation?:(station:Workstation)=>void;
}){
  const panel=useRef<HTMLElement>(null);
  const [full,setFull]=useState(false);
  const [light,setLight]=useState(()=>{try{return localStorage.getItem('dynodyn-capacity-theme')==='light';}catch{return false;}});
  function toggleTheme(){setLight(v=>{try{localStorage.setItem('dynodyn-capacity-theme',v?'dark':'light');}catch{}return !v;});}
  const [group,setGroup]=useState('All');
  const [error,setError]=useState('');
  const server=useServerNow();
  const now=estimate??server;
  useEffect(()=>{const changed=()=>setFull(document.fullscreenElement===panel.current);
    document.addEventListener('fullscreenchange',changed);return ()=>document.removeEventListener('fullscreenchange',changed);},[]);
  const cards=codes.map(code=>{
    const station=workstations.find(s=>s.code===code);
    const running=jobOrders.filter(j=>j.activeTest?.stationCode===code);
    const queue=jobOrders.filter(j=>j.status==='In Performance' && !j.activeTest && j.assignedStationCode===code).sort((a,b)=>a.queueOrder-b.queueOrder);
    const sharedQueue=station && code.startsWith('GLT') ? jobOrders.filter(j=>j.status==='In GLT' && !j.activeTest && station.compatibleGroups.includes(j.group)) : [];
    const completed=jobOrders.filter(j=>j.status==='Done' && j.assignedStationCode===code && j.finalGoodAt && now!==undefined && witaDay(j.finalGoodAt.toMillis())===witaDay(now)).sort((a,b)=>b.finalGoodAt!.toMillis()-a.finalGoodAt!.toMillis())[0];
    const review=jobOrders.find(j=>['Retest Review','MRI Review'].includes(j.status) &&
      (code.startsWith('GLT')?j.gltStatus==='NG'&&!!station?.compatibleGroups.includes(j.group):j.performanceStatus==='NG'&&j.assignedStationCode===code));
    let status='Unconfirmed';
    if (connection!=='Connected · synced') status='Stale';
    else if (running.length) status='Testing';
    else if (station?.status==='Maintenance') status='Maintenance';
    else if (review) status='NG / retest';
    else if (queue.length || sharedQueue.length) status='Waiting';
    else if (station?.status==='Testing') status='Testing';
    else if (station?.status==='Idle' && !station.activeJoId) status='Available';
    const lane=groups.find(g=>g.codes.includes(code))!.key;
    return {code,lane,station,status,job:running[0]??review??queue[0]??sharedQueue[0],queue,sharedQueue,completed};
  });
  const active=jobOrders.filter(j=>!!j.activeTest).length;
  const waiting=jobOrders.filter(j=>!j.activeTest&&(j.status==='In GLT'||j.status==='In Performance')).length;
  const reviewCount=jobOrders.filter(j=>j.status==='Retest Review'||j.status==='MRI Review').length;
  const day=now!==undefined?witaDay(now):undefined;
  const [daily,setDaily]=useState<{day:string;feed:typeof emptyKpiFeed}>();
  const online=connection==='Connected · synced';
  useEffect(()=>{
    setDaily(undefined);
    if(!scope||!day||!online)return;
    return subscribeKpiFeeds(getFirebase().db,witaRange(day,day),feed=>setDaily({day,feed}),scope);
  },[scope,day,online]);
  const dayFeed=daily?.day===day?daily?.feed:undefined;
  const counts=day && online && dayFeed && !dayFeed.loading && !dayFeed.cached && !dayFeed.pending &&
    !dayFeed.error && !dayFeed.truncated.length
    ?dailyStationCompletions(dayFeed.data.completed,dayFeed.data.attempts,witaRange(day,day)):undefined;
  return <section ref={panel} className={"capacity-board"+(light?" capacity-light":"")}>
    <header><div><h1>DynoDyn | LIVE TESTING CAPACITY</h1></div><div>
      <strong>{now?new Date(now).toLocaleTimeString('en-GB',{timeZone:'Asia/Makassar'}):'—'} WITA</strong>
      <p>{connection} · Last confirmed sync {lastSync?formatFirestoreTimestamp(lastSync):'—'}</p>
      <button onClick={async()=>{try{if(full)await document.exitFullscreen();else await panel.current?.requestFullscreen();}catch{setError('Fullscreen unavailable in this browser.');}}}>{full?'Exit fullscreen':'Fullscreen'}</button>
      <button type="button" aria-label={light?'Switch to dark mode':'Switch to light mode'} onClick={toggleTheme}>{light?'Dark mode':'Light mode'}</button>
      {onBack && <button onClick={onBack}>Dashboard</button>}{error && <p>{error}</p>}</div></header>
    {scope && day && connection==='Connected · synced' && now!==undefined ? <DailySummary feed={dayFeed??emptyKpiFeed} key={day} scope={scope} day={day} jobs={jobOrders} stations={workstations} now={now}/> : <small>Daily totals unavailable · waiting for synchronized server clock and reporting access</small>}
    <div className="capacity-daily">{[['Active testing',active],['Waiting JO',waiting],['NG / Retest review',reviewCount]].map(([label,n])=><div key={label}><small>{label} (visible scope)</small><strong>{connection==='Connected · synced'?n:'—'}</strong></div>)}</div>
    <aside>{Object.keys(colors).map(s=>{const n=cards.filter(c=>c.status===s).length;return n>0 && <span key={s} style={{color:colors[s]}}>{n} {s}</span>})}</aside>
    {!full && onBack && <label>Station group <select className="rounded bg-slate-800 p-1" value={group} onChange={e=>setGroup(e.target.value)}>
      {['All','GLT Gates','Engine & Cylinder','Power Train'].map(name=><option key={name}>{name}</option>)}</select></label>}
    <div className="capacity-grid" data-group={full?'All':group}>{groups.filter(g=>full||group==='All'||group===g.key).map(g=><section key={g.key} aria-label={g.label} className="capacity-lane" data-lane={g.key}>
      <h2 className="capacity-lane-heading">{g.label}</h2>
      <div className="capacity-lane-cards">{cards.filter(c=>c.lane===g.key).map(({code,station,status,job,queue,sharedQueue})=><article key={code} aria-label={code} style={{borderTopColor:colors[status]}}>
      <h2>{!full && station && onStation ? <button onClick={()=>onStation(station)}>{code}</button>:code}</h2><p>{station?.name??'Station unconfirmed'}</p>
      <strong className="capacity-status" style={{color:light?({Available:'#475569',Waiting:'#92400e',Testing:'#1d4ed8','NG / retest':'#be123c',Maintenance:'#92400e',Stale:'#c2410c',Unconfirmed:'#c2410c'} as Record<string,string>)[status]:colors[status]}}>{status==='Unconfirmed'?'No observed run · unconfirmed':status}{status==='Testing'&&job?.activeTest&&<span className="capacity-motion" aria-label="Test running"><svg viewBox="0 0 40 40" aria-hidden="true"><g className="capacity-rotor"><circle cx="20" cy="20" r="13" fill="none" stroke="currentColor" strokeWidth="5" strokeDasharray="7 3"/><circle cx="20" cy="20" r="8" fill="none" stroke="currentColor" strokeWidth="3"/><path d="M20 8V16M20 24V32M8 20H16M24 20H32" stroke="currentColor" strokeWidth="3"/></g></svg></span>}</strong>
      {job && <><h3>{!full && onOrder?<button onClick={()=>onOrder(job)}>{job.joNumber}</button>:job.joNumber}</h3><p>{job.model} · {job.componentName}</p></>}
      {job?.activeTest && <><b className="capacity-timer">{status==='Stale' && 'Estimate · '}{estimate && job.activeTest.startedAt ? Math.max(0,Math.floor((estimate-job.activeTest.startedAt.toMillis())/1000))+' s' : <LiveElapsed since={job.activeTest.startedAt} pending={job.pendingTiming}/>}</b><p>Started {formatFirestoreTimestamp(job.activeTest.startedAt)} WITA</p></>}
      <p className="text-emerald-300">GOOD today · {counts ? counts.get(code)??0 : '—'}</p>
      <footer>{code.startsWith('GLT')?(station?'Shared queue '+sharedQueue.length:'Queue unknown'):station?'Queued '+queue.length:'Queue unknown'}</footer>
      {!full && onOrder && queue.length+sharedQueue.length>0 && <details><summary>View queue</summary>
        {[...queue,...sharedQueue].map(entry=><button key={entry.id} onClick={()=>onOrder(entry)}>{entry.joNumber} · {entry.model}</button>)}</details>}
    </article>)}</div></section>)}</div>
  </section>;
}
