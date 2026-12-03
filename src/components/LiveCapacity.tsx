import {useEffect,useRef,useState} from 'react';
import type {JobOrder,Workstation} from '../types';
import {useServerNow,LiveElapsed} from './ProcessTiming';
import {calculateAging,formatFirestoreTimestamp} from '../services/db';

const codes=['GLT-E','GLT-PT','D1','D2','D3','TB-CYL','MB','TB1','TB2','TB3'];
const colors: Record<string,string>={Available:'#94a3b8',Waiting:'#facc15',Testing:'#4ade80','NG / retest':'#fb7185',Maintenance:'#c084fc',Stale:'#fb923c',Unconfirmed:'#fb923c'};
export function LiveCapacity({jobOrders,workstations,connection,lastSync,estimate,onBack,onOrder,onStation}:{
  jobOrders:JobOrder[];workstations:Workstation[];connection:string;lastSync:number;estimate?:number;onBack?:()=>void;onOrder?:(job:JobOrder)=>void;onStation?:(station:Workstation)=>void;
}){
  const panel=useRef<HTMLElement>(null);
  const [full,setFull]=useState(false);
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
    const completed=jobOrders.filter(j=>j.status==='Done' && j.assignedStationCode===code && j.finalGoodAt).sort((a,b)=>b.finalGoodAt!.toMillis()-a.finalGoodAt!.toMillis())[0];
    const review=jobOrders.find(j=>j.status==='Retest Review' && j.assignedStationCode===code);
    let status='Unconfirmed';
    if (connection!=='Connected · synced') status='Stale';
    else if (running.length) status='Testing';
    else if (station?.status==='Maintenance') status='Maintenance';
    else if (review) status='NG / retest';
    else if (queue.length || sharedQueue.length) status='Waiting';
    else if (station?.status==='Testing') status='Testing';
    else if (station?.status==='Idle' && !station.activeJoId) status='Available';
    const lane=code.startsWith('GLT')?'GLT Gates':codes.indexOf(code)<6?'Engine & Cylinder':'Power Train';
    return {code,lane,station,status,job:running[0]??review??queue[0]??sharedQueue[0],queue,sharedQueue,completed};
  });
  return <section ref={panel} className="capacity-board">
    <header><div><h1>DynoDyn | LIVE TESTING CAPACITY</h1></div><div>
      <strong>{now?new Date(now).toLocaleTimeString('en-GB',{timeZone:'Asia/Makassar'}):'—'} WITA</strong>
      <p>{connection} · Last confirmed sync {lastSync?formatFirestoreTimestamp(lastSync):'—'}</p>
      <button onClick={async()=>{try{if(full)await document.exitFullscreen();else await panel.current?.requestFullscreen();}catch{setError('Fullscreen unavailable in this browser.');}}}>{full?'Exit fullscreen':'Fullscreen'}</button>
      {onBack && <button onClick={onBack}>Dashboard</button>}{error && <p>{error}</p>}</div></header>
    <aside>{Object.keys(colors).map(s=>{const n=cards.filter(c=>c.status===s).length;return n>0 && <span key={s} style={{color:colors[s]}}>{n} {s}</span>})}</aside>
    {!full && onBack && <label>Station group <select className="rounded bg-slate-800 p-1" value={group} onChange={e=>setGroup(e.target.value)}>
      {['All','GLT Gates','Engine & Cylinder','Power Train'].map(name=><option key={name}>{name}</option>)}</select></label>}
    <div className="capacity-grid">{cards.filter(card=>full || group==='All' || card.lane===group).map(({code,lane,station,status,job,queue,sharedQueue,completed})=><article key={code} style={{borderTopColor:colors[status]}}>
      <small>{lane}</small>
      <h2>{!full && station && onStation ? <button onClick={()=>onStation(station)}>{code}</button>:code}</h2><p>{station?.name??'Station unconfirmed'}</p>
      <strong style={{color:colors[status]}}>{status==='Unconfirmed'?'No observed run · unconfirmed':status}</strong>
      {job && <><h3>{!full && onOrder?<button onClick={()=>onOrder(job)}>{job.joNumber}</button>:job.joNumber}</h3><p>{job.model} · {job.componentName}</p></>}
      {job && calculateAging(job.receivedAt,now).isOverdue && <small>JO aging · overdue</small>}
      {job?.activeTest && <><b>{status==='Stale' && 'Estimate · '}{estimate && job.activeTest.startedAt ? Math.max(0,Math.floor((estimate-job.activeTest.startedAt.toMillis())/1000))+' s' : <LiveElapsed since={job.activeTest.startedAt}/>}</b><p>Started {formatFirestoreTimestamp(job.activeTest.startedAt)} WITA</p></>}
      {completed && <p className="text-blue-300">Completed · {completed.joNumber}</p>}
      <footer>{code.startsWith('GLT')?(station?'Shared queue '+sharedQueue.length:'Queue unknown'):station?'Queued '+queue.length:'Queue unknown'}</footer>
      {!full && onOrder && queue.length+sharedQueue.length>0 && <details><summary>View queue</summary>
        {[...queue,...sharedQueue].map(entry=><button key={entry.id} onClick={()=>onOrder(entry)}>{entry.joNumber} · {entry.model}</button>)}</details>}
    </article>)}</div>
  </section>;
}
