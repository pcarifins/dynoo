import {useEffect,useRef,useState} from 'react';
import type {JobOrder,Workstation} from '../types';
import {stationQueue} from '../services/queue';
import {useServerNow,LiveElapsed} from './ProcessTiming';
import {formatFirestoreTimestamp} from '../services/db';

import {getFirebase} from '../services/firebase';
import {subscribeMonthlyOutput,type MonthlyOutput} from '../services/kpiFeeds';
import {witaDay} from '../services/kpi';
import type {OrderScope} from '../services/operationalQueries';

function RunningIcon(){return <svg className="capacity-loader" viewBox="0 0 24 24" role="img" aria-label="Testing in progress"><circle cx="12" cy="12" r="9" fill="none" stroke="currentColor" strokeWidth="3" opacity=".22"/><path d="M12 3a9 9 0 0 1 9 9" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round"/></svg>;}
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
    const queue=stationQueue(jobOrders,code);
    const sharedQueue=station && code.startsWith('GLT') ? jobOrders.filter(j=>j.status==='In GLT' && !j.activeTest && station.compatibleGroups.includes(j.group)) : [];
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
    return {code,lane,station,status,job:running[0]??review??queue[0]??sharedQueue[0],running,queue,sharedQueue};
  });
  const active=jobOrders.filter(j=>!!j.activeTest).length;
  const waiting=jobOrders.filter(j=>!j.activeTest&&(j.status==='In GLT'||j.status==='In Performance')).length;
  const month=now!==undefined?witaDay(now).slice(0,7):undefined;
  const online=connection==='Connected · synced';
  const [monthly,setMonthly]=useState<MonthlyOutput>();
  useEffect(()=>{setMonthly(undefined);if(!scope||!month||!online)return;return subscribeMonthlyOutput(getFirebase().db,month,scope,setMonthly);},[scope,month,online]);
  const confirmed=online&&!!monthly&&monthly.month===month&&monthly.ready;
  const unassigned=jobOrders.filter(j=>j.status==='In Performance'&&!j.activeTest&&!j.assignedStationCode);
  return <section ref={panel} className={"capacity-board"+(light?" capacity-light":"")}>
    <header><div><h1>DynoDyn | LIVE TESTING CAPACITY</h1></div><div>
      <strong>{now?new Date(now).toLocaleTimeString('en-GB',{timeZone:'Asia/Makassar'}):'—'} WITA</strong>
      <p>{connection} · Last confirmed sync {lastSync?formatFirestoreTimestamp(lastSync):'—'}</p>
      <button onClick={async()=>{try{if(full)await document.exitFullscreen();else await panel.current?.requestFullscreen();}catch{setError('Fullscreen unavailable in this browser.');}}}>{full?'Exit fullscreen':'Fullscreen'}</button>
      <button type="button" aria-label={light?'Switch to dark mode':'Switch to light mode'} onClick={toggleTheme}>{light?'Dark mode':'Light mode'}</button>
      {onBack && <button onClick={onBack}>Dashboard</button>}{error && <p>{error}</p>}</div></header>
    <section className="capacity-output" aria-label="Monthly testing output"><h2>Monthly testing output <span>{month??'—'} · Final GOOD JO</span></h2><div className="capacity-daily">{(['ENG','PT','CYL'] as const).map(family=><div key={family}><small>{family}</small><strong>{confirmed&&monthly?monthly.counts[family]:'—'} <span>JO</span></strong></div>)}</div>{!confirmed&&<small role="status">{monthly?.error||'Awaiting confirmed monthly output'}</small>}</section>
    <div className="capacity-queue-summary"><span><b>{online?active:'—'}</b> Active testing</span><span><b>{online?waiting:'—'}</b> Waiting JO</span>{unassigned.length>0&&<span><b>{online?unassigned.length:'—'}</b> Pending allocation</span>}</div>
    <aside>{Object.keys(colors).map(s=>{const n=cards.filter(c=>c.status===s).length;return n>0 && <span key={s} style={{color:colors[s]}}>{n} {s}</span>})}</aside>
    {!full && onBack && <label>Station group <select className="rounded bg-slate-800 p-1" value={group} onChange={e=>setGroup(e.target.value)}>
      {['All','GLT Gates','Engine & Cylinder','Power Train'].map(name=><option key={name}>{name}</option>)}</select></label>}
    <div className="capacity-grid" data-group={full?'All':group}>{groups.filter(g=>full||group==='All'||group===g.key).map(g=><section key={g.key} aria-label={g.label} className="capacity-lane" data-lane={g.key}>
      <h2 className="capacity-lane-heading">{g.label}</h2>
      <div className="capacity-lane-cards">{cards.filter(c=>c.lane===g.key).map(({code,station,status,job,running,queue,sharedQueue})=><article key={code} aria-label={code} style={{borderTopColor:colors[status]}}>
      <h2>{!full && station && onStation ? <button onClick={()=>onStation(station)}>{code}</button>:code}</h2><p>{station?.name??'Station unconfirmed'}</p>
      <strong className="capacity-status" style={{color:light?({Available:'#475569',Waiting:'#92400e',Testing:'#1d4ed8','NG / retest':'#be123c',Maintenance:'#92400e',Stale:'#c2410c',Unconfirmed:'#c2410c'} as Record<string,string>)[status]:colors[status]}}>{status==='Unconfirmed'?'No observed run · unconfirmed':status}{status==='Testing'&&job?.activeTest&&<RunningIcon/>}</strong>
      {job && (job.activeTest||status==='NG / retest')&&<><h3>{!full && onOrder?<button onClick={()=>onOrder(job)}>{job.joNumber}</button>:job.joNumber}</h3><p>{job.model} · {job.componentName}</p></>}
      {job?.activeTest && <><b className="capacity-timer">{status==='Stale' && 'Estimate · '}{estimate && job.activeTest.startedAt ? Math.max(0,Math.floor((estimate-job.activeTest.startedAt.toMillis())/1000))+' s' : <LiveElapsed since={job.activeTest.startedAt} pending={job.pendingTiming}/>}</b><p>Started {formatFirestoreTimestamp(job.activeTest.startedAt)} WITA</p></>}
      {running.length>1&&<div className="capacity-queue"><footer>{running.length} active GLT JO</footer><ol className="capacity-queue-list">{running.slice(1,full?3:6).map(entry=><li key={entry.id}><div>{!full&&onOrder?<button onClick={()=>onOrder(entry)}>{entry.joNumber}</button>:<b>{entry.joNumber}</b>}<small><LiveElapsed since={entry.activeTest?.startedAt} pending={entry.pendingTiming}/></small></div></li>)}</ol>{running.length>(full?3:6)&&<small>+{running.length-(full?3:6)} active JO</small>}</div>}
      <div className="capacity-queue"><footer>{station?'Queue JO · '+(queue.length+sharedQueue.length):'Queue unknown'}</footer>
        <ol className="capacity-queue-list">{[...queue,...sharedQueue].slice(0,full?2:5).map((entry,i)=><li key={entry.id}><span className="capacity-rank">{i+1}</span><div>{!full&&onOrder?<button title={entry.componentName} onClick={()=>onOrder(entry)}>{entry.joNumber}</button>:<b>{entry.joNumber}</b>}<small title={entry.componentName}>{entry.model} · {entry.componentName}</small></div></li>)}</ol>
        {queue.length+sharedQueue.length>(full?2:5)&&<small>+{queue.length+sharedQueue.length-(full?2:5)} more JO</small>}
        {!queue.length&&!sharedQueue.length&&<small>No waiting JO</small>}
        {!full&&onOrder&&queue.length+sharedQueue.length>5&&<details><summary>View all queue</summary>{[...queue,...sharedQueue].slice(5).map(entry=><button key={entry.id} onClick={()=>onOrder(entry)}>{entry.joNumber} · {entry.model}</button>)}</details>}
      </div>
    </article>)}</div></section>)}</div>
  </section>;
}
