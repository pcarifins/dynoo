import {useEffect,useRef,useState} from 'react';
import type {JobOrder,Workstation} from '../types';
import {useServerNow,LiveElapsed} from './ProcessTiming';
import {formatFirestoreTimestamp} from '../services/db';

import {getFirebase} from '../services/firebase';
import {emptyKpiFeed,subscribeKpiFeeds} from '../services/kpiFeeds';
import {calculateKpis,dailyStationCompletions,witaDay,witaRange} from '../services/kpi';
import type {OrderScope} from '../services/operationalQueries';

// Cropped component images from the workshop reference sheet, embedded as one small WebP sprite.
const componentSprite='data:image/webp;base64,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';
function componentIconIndex(job:JobOrder){
 const c=job.componentName.toUpperCase();
 if(job.route==='Direct Cylinder'||/CYLINDER|SUSPENSION/.test(c))return 5;
 if(/FINAL DRIVE/.test(c))return 3;
 if(/DIFFERENTIAL/.test(c))return 4;
 if(/AXLE/.test(c))return 2;
 if(/TRANSMISSION|TORQFLOW|TORQUE CONVERTER|POWER MODULE/.test(c))return 1;
 if(job.group==='Engine'||/ENGINE/.test(c))return 0;
 return -1;
}
function ComponentMotion({job}:{job:JobOrder}){const i=componentIconIndex(job);return i>=0?<span role="img" aria-label={job.componentName+' testing'} className="capacity-component-icon" style={{backgroundImage:'url('+componentSprite+')',backgroundPosition:(i*20)+'% center'}}/>:<span className="capacity-running-dot" aria-label="Testing running"/>;}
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
      <strong className="capacity-status" style={{color:light?({Available:'#475569',Waiting:'#92400e',Testing:'#1d4ed8','NG / retest':'#be123c',Maintenance:'#92400e',Stale:'#c2410c',Unconfirmed:'#c2410c'} as Record<string,string>)[status]:colors[status]}}>{status==='Unconfirmed'?'No observed run · unconfirmed':status}{status==='Testing'&&job?.activeTest&&<ComponentMotion job={job}/>}</strong>
      {job && <><h3>{!full && onOrder?<button onClick={()=>onOrder(job)}>{job.joNumber}</button>:job.joNumber}</h3><p>{job.model} · {job.componentName}</p></>}
      {job?.activeTest && <><b className="capacity-timer">{status==='Stale' && 'Estimate · '}{estimate && job.activeTest.startedAt ? Math.max(0,Math.floor((estimate-job.activeTest.startedAt.toMillis())/1000))+' s' : <LiveElapsed since={job.activeTest.startedAt} pending={job.pendingTiming}/>}</b><p>Started {formatFirestoreTimestamp(job.activeTest.startedAt)} WITA</p></>}
      <p className="text-emerald-300">GOOD today · {counts ? counts.get(code)??0 : '—'}</p>
      <footer>{code.startsWith('GLT')?(station?'Shared queue '+sharedQueue.length:'Queue unknown'):station?'Queued '+queue.length:'Queue unknown'}</footer>
      {!full && onOrder && queue.length+sharedQueue.length>0 && <details><summary>View queue</summary>
        {[...queue,...sharedQueue].map(entry=><button key={entry.id} onClick={()=>onOrder(entry)}>{entry.joNumber} · {entry.model}</button>)}</details>}
    </article>)}</div></section>)}</div>
  </section>;
}
