import { lazy, Suspense, useRef, useEffect, useState, useSyncExternalStore } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, Timestamp, onSnapshot, runTransaction } from 'firebase/firestore';
import {receivingGroup} from './services/stationAccess';
import {useServerNow} from './components/ProcessTiming';
import { Navbar } from './components/Navbar';
import { StationHubModal } from './components/StationHubModal';
const DashboardView = lazy(() => import('./components/DashboardView').then(module => ({default: module.DashboardView})));
import { JoPipelineView } from './components/JoPipelineView';
import { GltGateView } from './components/GltGateView';
import { GltWorkspace } from './components/GltWorkspace';
import { PerformanceAreaView } from './components/PerformanceAreaView';
import { PerformanceWorkspace } from './components/PerformanceWorkspace';
import { SupervisorDispatchView } from './components/SupervisorDispatchView';
import { SupervisorWorkspace } from './components/SupervisorWorkspace';
import { RetestReview } from './components/RetestReview';
import { ServerClock } from './components/ProcessTiming';
import { AdminCenter } from './components/AdminCenter';
import { DigitalChecksheet } from './components/DigitalChecksheet';
import { LiveCapacity } from './components/LiveCapacity';
import { NewJoModal } from './components/NewJoModal';
import { AccessPage, StaffSignIn } from './components/StaffSignIn';
import { ChangePassword } from './components/ChangePassword';
import { OrderHistory } from './components/OrderHistory';
import type { JobOrder, StaffProfile, Workstation } from './types';
import { INITIAL_WORKSTATIONS } from './data/initialTemplates';
import {
  startTest, getPendingWrites, initializeMasterData, recentHistoryLimit, subscribePendingWrites, subscribeWorkspace,
  type Feed, type FeedData, type FeedEvent,
} from './services/db';
import { getFirebase } from './services/firebase';
import { manualStaging } from './services/deployment';
import { connectionDeadline, connectionFailure, retryDelays } from './services/connection';
import { readStaffProfile } from './services/workflow';

import { inScope, type OrderScope } from './services/operationalQueries';

function errorMessage(error: unknown) {
  return error instanceof Error ? error.message : String(error);
}

type OfflineData={jobs:JobOrder[];stations:Workstation[];sync:number;server:number;tick:number;uid:string};
function Restricted({data,signOut,until,wallUntil,onLock}:{data:OfflineData;signOut:()=>void;until:number;wallUntil:number;onLock:()=>void}){
  const [tick,setTick]=useState(performance.now());
  useEffect(()=>{const t=setInterval(()=>setTick(performance.now()),1000);return ()=>clearInterval(t);},[]);
  useEffect(()=>{const timeout=setTimeout(onLock,Math.max(0,until-performance.now()));return ()=>clearTimeout(timeout);},[until,onLock]);
  useEffect(()=>{if(Date.now()>=wallUntil || performance.now()>=until)onLock();},[tick,until,wallUntil,onLock]);
  if(Date.now()>=wallUntil || performance.now()>=until)return null;
  return <main className="space-y-3 p-4"><p role="status">{navigator.onLine?'Reconnecting':'Offline'}</p><strong>STALE DATA · Read only</strong>
    <p>Use official manual workshop recording. Revocation cannot be checked while offline.</p>
    <LiveCapacity jobOrders={data.jobs} workstations={data.stations} lastSync={data.sync} connection={navigator.onLine?'Stale':'Offline'} estimate={data.server+tick-data.tick}/>
    <button onClick={signOut}>Sign out</button></main>;
}
export default function App() {
  const [generation,reset]=useState(0);
  useEffect(()=>{const restore=()=>reset(n=>n+1);window.addEventListener('online',restore);return ()=>window.removeEventListener('online',restore);},[]);

  try {
    return <StaffSession key={generation} restore={()=>reset(n=>n+1)} firebase={getFirebase()} />;
  } catch (error) {
    return <AccessPage><p role="alert" className="text-sm text-red-700">{errorMessage(error)}</p></AccessPage>;
  }
}

function StaffSession({ restore, firebase: { auth, db } }: { restore:()=>void; firebase: ReturnType<typeof getFirebase> }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [access, setAccess] = useState<{ uid: string; profile: StaffProfile } | null>(null);
  const [accessError, setAccessError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [accessRetry, setAccessRetry] = useState(0);
  const [windowOpen, setWindowOpen] = useState(false);
  const [expiry, setExpiry] = useState(0);
  const snapshot=useRef<OfflineData|null>(null);
  const lease=useRef(0);
  // A cached lease belongs to the exact server-confirmed staff grant, not only its UID.
  const leaseAccess=useRef<typeof access>(null);
  const wallDeadline=useRef(0);
  const [,expire]=useState(0);
  function invalidateSnapshot(){snapshot.current=null;lease.current=0;leaseAccess.current=null;wallDeadline.current=0;expire(n=>n+1);}
  const [pinRole, setPinRole] = useState('');
  const [pinUid, setPinUid] = useState('');
  const [pinWindow, setPinWindow] = useState('');
  useEffect(() => {
    setPinWindow('');
    if (!user || user.uid !== pinUid) return;
    return onSnapshot(doc(db,'systemConfig','pinAccess'), {includeMetadataChanges:true}, snap => {if(!snap.metadata.fromCache && snap.data()?.enabled!==true){invalidateSnapshot();}
      setPinWindow(!snap.metadata.fromCache && snap.data()?.enabled === true ? user.uid : '');}, () => {invalidateSnapshot();setPinWindow('');});
  }, [db,user,pinUid,accessRetry]);
  const manual = !!user?.isAnonymous;
  useEffect(() => {
    setWindowOpen(false);
    if (!manual || !user || !manualStaging()) return;
    return onSnapshot(doc(db, 'systemConfig', 'manualAccess'), { includeMetadataChanges: true }, (snap) => {if(!snap.metadata.fromCache && snap.data()?.enabled!==true){invalidateSnapshot();}
      setWindowOpen(!snap.metadata.fromCache && snap.data()?.enabled === true);}, () => {invalidateSnapshot();setWindowOpen(false);});
  }, [db, manual, user, accessRetry]);
  useEffect(() => {
    if (!manual || !expiry) return;
    const timer = window.setTimeout(() => setExpiry(0), Math.min(2147483647, Math.max(0, expiry - Date.now())));
    return () => window.clearTimeout(timer);
  }, [manual, expiry]);
  useEffect(()=>{
    if (!user || !access || access.uid!==user.uid) return;
    let disposed=false;
    let deadline:ReturnType<typeof setTimeout>;
    async function confirm(){
      const start=performance.now();
      const wallStart=Date.now();
      try{
        const ttl=await runTransaction(db,async tx=>{
          await tx.get(doc(db,'systemConfig','checksheets')); // Rules require active staff at server request time.
          const raw=(await tx.get(doc(db,'staff',user!.uid))).data();
          if (!raw || !raw.active || raw.uatOnly || raw.role!==access!.profile.role ||
              JSON.stringify(raw.stationCodes)!==JSON.stringify(access!.profile.stationCodes)) return 0;
          if (!manual) return raw.manualOnly?0:900000;
          if (!raw.manualOnly || !(raw.expiresAt instanceof Timestamp) || !(await tx.get(doc(db,'systemConfig','manualAccess'))).data()?.enabled) return 0;
          if(raw.pinIssued && !(await tx.get(doc(db,'systemConfig','pinAccess'))).data()?.enabled)return 0;
          return Math.min(900000,raw.expiresAt.toMillis()-Date.now());
        });
        if(disposed)return;
        clearTimeout(deadline);
        if(ttl<=0 || start+ttl<=performance.now() || wallStart+ttl<=Date.now()){invalidateSnapshot();return;}
        lease.current=start+ttl;wallDeadline.current=wallStart+ttl;leaseAccess.current=access;
        deadline=setTimeout(invalidateSnapshot,Math.max(0,lease.current-performance.now()));
        // Re-render readiness only after the current grant has been confirmed.
        expire(n=>n+1);
      }catch(error){if(!disposed && !connectionFailure(error).retry){invalidateSnapshot();}}
    }
    void confirm();const interval=setInterval(()=>{if(navigator.onLine)void confirm();},300000);
    return ()=>{disposed=true;clearInterval(interval);clearTimeout(deadline);lease.current=0;leaseAccess.current=null;wallDeadline.current=0;snapshot.current=null;};
  },[db,user,access,manual]);
  const [transportLost,setTransportLost]=useState(false);
  useEffect(()=>{
    if(!transportLost || !navigator.onLine || !user)return;
    let cancelled=false;let probing=false;
    async function probe(){
      if(probing)return;
      probing=true;
      try {
        await runTransaction(db,tx=>tx.get(doc(db,'systemConfig','checksheets')));
        if(!cancelled)restore();
      } catch(error){
        if(!cancelled && !connectionFailure(error).retry){snapshot.current=null;lease.current=0;restore();}
      } finally {probing=false;}
    }
    const retry=setInterval(probe,8000);
    return ()=>{cancelled=true;clearInterval(retry);};
  },[transportLost,db,user]);
  const [authRetry, setAuthRetry] = useState(0);
  const [authTimedOut, setAuthTimedOut] = useState(false);
  const [reconnecting, setReconnecting] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);

  useEffect(() => {
    const timer = window.setTimeout(() => setAuthTimedOut(true), connectionDeadline);
    const stop = onAuthStateChanged(auth, (next) => {
      window.clearTimeout(timer);
      setAuthTimedOut(false);
      setAccess(null);
      setAccessError('');
      setReconnecting(false);
      setSessionError('');
      setUser(next);
    }, () => {
      window.clearTimeout(timer);
      setAuthTimedOut(false);
      setAccess(null);
      setSessionError('Firebase Authentication could not restore your session. Sign in again.');
      setUser(null);
    });
    return () => { window.clearTimeout(timer); stop(); };
  }, [auth, authRetry]);

  useEffect(() => {
    function networkChanged() {
      setOnline(navigator.onLine);
      if (navigator.onLine) setAccessRetry((count) => count + 1);
    }
    window.addEventListener('online', networkChanged);
    window.addEventListener('offline', networkChanged);
    return () => {
      window.removeEventListener('online', networkChanged);
      window.removeEventListener('offline', networkChanged);
    };
  }, []);

  useEffect(() => {
    if (!user || !online) return;
    let disposed = false;
    let stop: (() => void) | undefined;
    let timer: number | undefined;
    let attempts = 0;
    setAccessError('');
    function failed(error: unknown) {
      if (disposed) return;
      window.clearTimeout(timer);
      stop?.();
      const failure = connectionFailure(error);
      if (failure.retry && attempts < retryDelays.length) {
        setReconnecting(true);
        timer = window.setTimeout(listen, retryDelays[attempts++]);
      } else {
        setAccess(null);
        setReconnecting(false);
        setAccessError(failure.message);
      }
    }
    function listen() {
      if (disposed || !user) return;
      const deadline = () => window.setTimeout(() => failed({ code: 'deadline-exceeded' }), connectionDeadline);
      timer = deadline();
      stop = onSnapshot(doc(db, 'staff', user.uid), { includeMetadataChanges: true }, (snapshot) => {
        if (disposed) return;
        if (snapshot.metadata.fromCache || snapshot.metadata.hasPendingWrites) {
          if (timer === undefined) timer = deadline();
          return;
        }
        window.clearTimeout(timer);
        timer = undefined;
        attempts = 0;
        setReconnecting(false);
        const raw = snapshot.data();
        const staged = user.isAnonymous;
        setPinRole(staged && raw?.pinIssued && raw.active && ['operator','supervisor','monitoring'].includes(raw.role) ? raw.role : '');
        setPinUid(staged && raw?.pinIssued === true ? user.uid : '');
        const validSession = staged ? manualStaging() && raw?.manualOnly === true &&
          (raw.pinIssued ? ['operator','supervisor','monitoring'] : ['operator','supervisor']).includes(raw.role) && raw.expiresAt instanceof Timestamp &&
          raw.expiresAt.toMillis() > Date.now() : raw?.manualOnly !== true;
        setExpiry(staged && validSession ? raw!.expiresAt.toMillis() : 0);
        const profile = !validSession || raw?.uatOnly === true ? null : readStaffProfile(raw);
        setAccess(profile ? { uid: user.uid, profile } : null);
        setAccessError(profile ? '' : raw?.pinIssued && raw.expiresAt?.toMillis?.() <= Date.now() ? 'Session expired. Sign out and enter the role PIN again.' : 'This account has no active staff profile. Contact your DynoDyn administrator.');
      }, failed);
    }
    listen();
    return () => { disposed = true; window.clearTimeout(timer); stop?.(); };
  }, [db, user, accessRetry, online]);

  function reconnect() {
    setReconnecting(true);
    setAccessError('');
    setAccessRetry((count) => count + 1);
  }

  async function endSession() {
    setSessionError('');
    try {
      await signOut(auth);
    } catch (error) {
      setSessionError(`Could not sign out. ${errorMessage(error)}`);
    }
  }

  if (user === undefined) return <AccessPage>
    <p role="status">{online ? 'Connecting' : 'Offline'}</p>
    {authTimedOut ? <><p role="alert">Firebase Authentication did not restore your session in time. Check your connection and retry.</p>
      <button onClick={() => { setAuthTimedOut(false); setAuthRetry((count) => count + 1); }}>Reconnect</button></> :
      <p>Checking your session…</p>}
  </AccessPage>;
  if (!user) return <StaffSignIn auth={auth} sessionError={sessionError} />;
  function offlineDeadline(saved:OfflineData|null){
    if(!saved || !user || saved.uid!==user.uid || access?.uid!==user.uid || leaseAccess.current!==access) return 0;
    const until=Math.min(lease.current,manual ? saved.tick+expiry-saved.server-5000 : Infinity);
    return performance.now()<until && Date.now()<wallDeadline.current && (!manual || Date.now()<expiry) ? until : 0;
  }
  const saved=snapshot.current;
  const until=offlineDeadline(saved);
  if ((!online || transportLost) && saved && until) {
    return <Restricted data={saved} signOut={endSession} until={until} wallUntil={wallDeadline.current} onLock={invalidateSnapshot}/>;
  }
  if (manual && online && !access && accessError.startsWith('This account has no active staff profile') && !pinRole && !pinUid && manualStaging()) {
    return <StaffSignIn auth={auth} sessionError={sessionError} />;
  }
  if (pinUid === user.uid && pinRole && !expiry && windowOpen && pinWindow === user.uid && online) {
    return <StaffSignIn auth={auth} sessionError={sessionError} renewRole={pinRole} />;
  }
  if (transportLost || !online || !access || access.uid !== user.uid || (manual && (!windowOpen || (pinUid === user.uid && pinWindow !== user.uid) || !expiry || !online))) {
    return (
      <AccessPage>
        <p role="status">{!online ? 'Offline' : reconnecting ? 'Reconnecting' : accessError ? 'Connection check ended' : 'Connecting'}</p>
        <p role={accessError || !online ? 'alert' : undefined}>{!online ? 'You are offline. Restore your connection to verify staff access.' :
          accessError || (pinUid === user.uid && pinWindow !== user.uid ? 'PIN access is closed or awaiting confirmation.' : manual && access && !windowOpen ? 'The staging test window is closed or has not been confirmed by Firestore.' :
            manual && access && !expiry ? 'This device grant expired. Contact your staging administrator.' : 'Verifying staff access with Firestore…')}</p>
        {manual && pinUid !== user.uid && <p className="break-all text-sm">Device UID <code>{user.uid}</code>. Ask the staging project administrator to authorize this device, enable the test window and check its expiry.</p>}
        <div className="flex gap-4 text-sm font-semibold">
          <button onClick={endSession}>Sign out</button>
          <button disabled={!online} onClick={reconnect}>Reconnect</button>
        </div>
        {sessionError && <p role="alert" className="text-sm text-red-700">{sessionError}</p>}
      </AccessPage>
    );
  }
  return <ServerClock key={access.uid} uid={access.uid}><Workspace onTransportLost={()=>setTransportLost(true)} readyOffline={()=>offlineDeadline(snapshot.current)>0} snapshot={snapshot} key={access.uid + access.profile.role} manual={manual} uid={access.uid} profile={access.profile} onSignOut={endSession} sessionError={sessionError} onReconnect={reconnect} /></ServerClock>;
}

const feedNames: Record<Feed, string> = {
  activeOrders: 'Active job orders', completedOrders: 'Completed job orders', workstations: 'Workstations',
  templates: 'Checksheets',
};

function Workspace({ onTransportLost, readyOffline, snapshot, manual, uid, profile, onSignOut, sessionError, onReconnect }: {
  onTransportLost:()=>void;
  readyOffline:()=>boolean;
  snapshot: {current:OfflineData|null};
  manual: boolean;
  uid: string;
  profile: StaffProfile;
  onSignOut: () => void;
  onReconnect: () => void;
  sessionError: string;
}) {
  const scope: OrderScope = manual ? 'manual' : 'operations';
  return <ScopedWorkspace key={scope} {...{scope, onTransportLost, readyOffline, snapshot, manual, uid, profile, onSignOut, sessionError, onReconnect}} />;
}

function ScopedWorkspace({scope, onTransportLost, readyOffline, snapshot, manual, uid, profile, onSignOut, sessionError, onReconnect}:
  Parameters<typeof Workspace>[0] & {scope: OrderScope}) {
  const [feeds, setFeeds] = useState<Partial<Record<Feed, FeedEvent>>>({});
  const [retry, setRetry] = useState(0);
  const [feedTimedOut, setFeedTimedOut] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [stationCode, setStationCode] = useState('');
  const [view, setView] = useState(profile.role === 'operator' ? 'station' : profile.role === 'qaMaster' ? 'qamaster' : 'dashboard');
  const confirmed = useRef<Partial<Record<Feed, FeedEvent>>>({});
  const [dispatchTab,setDispatchTab]=useState<'DISPATCH'|'RETEST'>('DISPATCH');
  const [starting,setStarting]=useState(false);
  const [lastSync,setLastSync]=useState(0);
  const [stationHub, setStationHub] = useState(false);
  const [newJo, setNewJo] = useState(false);
  const [receiveRetest,setReceiveRetest]=useState(false);
  const [gltOrder, setGltOrder] = useState<JobOrder | null>(null);
  const [perfOrder, setPerfOrder] = useState<JobOrder | null>(null);
  const [historyOrder, setHistoryOrder] = useState<JobOrder | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const pendingWrites = useSyncExternalStore(subscribePendingWrites, getPendingWrites);

  const operatorHistory=profile.role==='operator';
  const historyNeeded=operatorHistory&&view==='pipeline';
  const [historyReady,setHistoryReady]=useState(false);
  // Keep full visibility for pipeline, multi-station profiles and legacy manual sessions.
  const onlyCode=operatorHistory&&scope==='operations'&&profile.stationCodes.length===1&&view!=='capacity'&&(view!=='pipeline'||!profile.stationCodes[0]?.startsWith('GLT-'))?profile.stationCodes[0]:undefined;
  const activeField=onlyCode?.startsWith('GLT-')?'group':'assignedStationCode';
  const activeValue=onlyCode==='GLT-E'?'Engine':onlyCode==='GLT-PT'?'Power Train':onlyCode;
  const activeScopeKey=JSON.stringify([scope,activeField,activeValue??'all']);
  const [activeScopeReady,setActiveScopeReady]=useState('');
  const subscribedScope=useRef('');
  const previouslySynced=useRef(false);
  function applyFeed(event:FeedEvent) {
    if ('error' in event) delete confirmed.current[event.feed];
    else if (!event.fromCache && !event.pending) {
      confirmed.current[event.feed]=event;
      setLastSync(Date.now());
    } else if (event.fromCache) {
      const saved=confirmed.current[event.feed];
      if (saved && 'rows' in saved) event={...saved,fromCache:true,pending:event.pending};
    }
    setFeeds((previous) => ({ ...previous, [event.feed]: event }));
  }
  useEffect(()=>subscribeWorkspace(applyFeed,undefined,scope,'masters'),[retry,scope]);
  useEffect(()=>{
    if(subscribedScope.current!==activeScopeKey){
      subscribedScope.current=activeScopeKey;previouslySynced.current=false;delete confirmed.current.activeOrders;
      setFeeds(prev=>{const next={...prev};delete next.activeOrders;return next;});
    }
    return subscribeWorkspace(event=>{
      if(event.feed==='activeOrders'&&!('error' in event)&&!event.fromCache&&!event.pending)setActiveScopeReady(activeScopeKey);
      applyFeed(event);
    },undefined,scope,'activeJobs',activeValue?{field:activeField,value:activeValue}:undefined);
  },[retry,scope,activeScopeKey]);
  useEffect(()=>{
    if(!operatorHistory)return subscribeWorkspace(applyFeed,undefined,scope,'history');
    previouslySynced.current=false;
    if(!historyNeeded){setHistoryReady(false);delete confirmed.current.completedOrders;setFeeds(prev=>({...prev,completedOrders:{feed:'completedOrders',rows:[],fromCache:false,pending:false}}));return;}
    setFeeds(prev=>{const next={...prev};delete next.completedOrders;return next;});
    return subscribeWorkspace(event=>{
      if('error' in event)delete confirmed.current[event.feed];else if(!event.fromCache&&!event.pending){confirmed.current[event.feed]=event;setLastSync(Date.now());setHistoryReady(true);}
      setFeeds(prev=>({...prev,[event.feed]:event}));
    },undefined,scope,'history');
  },[operatorHistory,historyNeeded,retry,scope]);

  useEffect(() => {
    function updateOnline() { setOnline(navigator.onLine); }
    window.addEventListener('online', updateOnline);
    window.addEventListener('offline', updateOnline);
    return () => {
      window.removeEventListener('online', updateOnline);
      window.removeEventListener('offline', updateOnline);
    };
  }, []);

  function rows<K extends Feed>(name: K): FeedData[K] {
    const event = feeds[name];
    return event && 'rows' in event ? event.rows as FeedData[K] : [];
  }

  const jobsById = new Map<string, JobOrder>();
  for (const job of [...rows('completedOrders'), ...rows('activeOrders')]) {
    if (inScope(job.id, scope)) jobsById.set(job.id, job);
  }
  const jobOrders = [...jobsById.values()].sort((a, b) => (Date.parse(b.receiveDate) || 0) - (Date.parse(a.receiveDate) || 0));
  const workstations = rows('workstations');
  const templates = rows('templates');

  const canOperate = profile.role === 'operator';
  const canDispatch = profile.role === 'supervisor' || profile.role === 'admin';
  const canManageTemplates = profile.role === 'qaMaster' || profile.role === 'admin';
  const availableStations = workstations.filter((station) => !canOperate || profile.stationCodes.includes(station.code));
  const ownActiveStation=canOperate?availableStations.find(station=>jobOrders.some(job=>job.activeTest?.operatorUid===uid && job.activeTest.stationCode===station.code)):undefined;
  const currentStation = ownActiveStation ?? availableStations.find((station) => station.code === stationCode)
    ?? availableStations.find((station) => station.code === (profile.role === 'qaMaster' ? 'QM' : 'SPV'))
    ?? availableStations[0]
    ?? INITIAL_WORKSTATIONS[profile.role === 'qaMaster' ? 1 : 0];
  const receiveGroup=canOperate && availableStations.some(s=>s.code===currentStation.code) ? receivingGroup([currentStation.code]) : undefined;
  const performanceOperator=canOperate && (!receiveGroup || currentStation.code==='TB-CYL');
  const operatorJobs=performanceOperator ? jobOrders.filter(job=>(job.gltStatus==='GOOD'||job.route==='Direct Cylinder'||job.route==='Performance Only') && job.assignedStationCode===currentStation.code &&
    workstations.some(station=>station.code===job.assignedStationCode && (job.route==='Direct Cylinder' || station.compatibleGroups.includes(job.group)))) : jobOrders;

  const feedValues = Object.values(feeds);
  const failed = feedValues.filter((event) => 'error' in event);
  const pending = pendingWrites > 0 || feedValues.some((event) => 'pending' in event && event.pending);
  const synced = activeScopeReady===activeScopeKey&&(!historyNeeded||historyReady)&&feedValues.length === Object.keys(feedNames).length &&
    feedValues.every((event) => 'fromCache' in event && !event.fromCache && !event.pending);
  const serverTime=useServerNow();
  useEffect(()=>{
    if(failed.length){snapshot.current=null;return;}
    if(online && synced && serverTime!==undefined) snapshot.current={uid,jobs:operatorJobs,stations:workstations,sync:lastSync,server:serverTime,tick:performance.now()};
  },[feeds,serverTime,online,synced,uid,currentStation.code]);
  const cached = feedValues.some((event) => 'fromCache' in event && event.fromCache);
  useEffect(()=>{
    if(synced)previouslySynced.current=true;
    else if(previouslySynced.current && navigator.onLine && (cached || failed.length))onTransportLost();
  },[synced,cached,failed.length]);
  useEffect(() => {
    setFeedTimedOut(false);
    if (synced || !online) return;
    const timer = window.setTimeout(() => setFeedTimedOut(true), connectionDeadline);
    return () => window.clearTimeout(timer);
  }, [online, retry, synced]);

  const connection = !online ? 'Offline' : synced ? 'Connected · synced' : pending && !cached && !failed.length ? 'Connected' :
    failed.length || cached || retry > 0 || feedTimedOut ? 'Reconnecting' : 'Connecting';

  function reconnectFeeds() {
    onReconnect();
    setFeeds(Object.fromEntries(Object.entries(confirmed.current).map(([key,event])=>[key,{...event,fromCache:true}])));
    setRetry((count) => count + 1);
  }

  function selectView(next: string) {
    if ((next === 'supervisor' || next === 'retest') && !canDispatch) return;
    if (performanceOperator && (next==='glt' || next==='dashboard')) next='station';
    if ((next === 'qamaster'||next==='administration') && !canManageTemplates) return;
    if(next==='supervisor')setDispatchTab('DISPATCH');
    setView(next);
  }

  function openReceiving() {
    setActionError('');
    if (receiveGroup) setNewJo(true);
    else setActionError('Your staff role cannot register job orders.');
  }

  function selectStation(station: Workstation) {
    if(canOperate){
      if(!availableStations.some(s=>s.code===station.code)||ownActiveStation||starting||pending)return;
      setStationCode(station.code);setGltOrder(null);setPerfOrder(null);setNewJo(false);setView('station');return;
    }
    setStationCode(station.code);
    setGltOrder(null);
    setPerfOrder(null);
    if (station.category === 'GLT Inspection Gates') selectView('glt');
    else if (station.category !== 'Command & Governance') selectView('performance');
    else if (station.code === 'SPV') selectView('supervisor');
    else if (station.code === 'QM') selectView('qamaster');
  }

  function openGate(job: JobOrder, kind: 'glt' | 'performance') {
    setActionError('');
    const station = availableStations.find((entry) => (!canOperate||entry.code===currentStation.code) && entry.status !== 'Maintenance' &&
      (kind === 'glt'
        ? entry.category === 'GLT Inspection Gates' && entry.compatibleGroups.includes(job.group)
        : (job.gltStatus==='GOOD'||job.route==='Direct Cylinder'||job.route==='Performance Only') && (job.route==='Direct Cylinder' || entry.compatibleGroups.includes(job.group)) && entry.code === job.assignedStationCode));
    if (!canOperate) { setHistoryOrder(job); return; }
    if (!station) {
      setActionError('Use an authorized testing station. Performance job orders also require a supervisor assignment.');
      return;
    }
    setStationCode(station.code);
    if (kind === 'glt') setGltOrder(job);
    else setPerfOrder(job);
    selectView(kind);
  }

  async function runGlt(job:JobOrder) {
    if (!canOperate || performanceOperator || starting || !synced || !online || currentStation.status==='Maintenance' ||
      !availableStations.some(station=>station.code===currentStation.code) ||
      !currentStation.compatibleGroups.includes(job.group) || job.status!=='In GLT' ||
      (job.activeTest && (job.activeTest.operatorUid!==uid || job.activeTest.stationCode!==currentStation.code || job.activeTest.testType!=='GLT'))) return;
    setStarting(true);setActionError('');
    try {
      if (!job.activeTest) await startTest({joId:job.id,workflowVersion:job.workflowVersion??0,stationCode:currentStation.code,testType:'GLT'});
      setGltOrder(job);setView('glt');
    } catch(cause){setActionError(errorMessage(cause));} finally{setStarting(false);}
  }

  async function runPerformance(job:JobOrder) {
    if (!canOperate || !performanceOperator || starting || !synced || !online || pending || currentStation.status==='Maintenance' ||
      !availableStations.some(station=>station.code===currentStation.code) ||
      job.assignedStationCode!==currentStation.code || job.status!=='In Performance' ||
      (job.route==='Direct Cylinder'?currentStation.code!=='TB-CYL':(job.gltStatus!=='GOOD'&&job.route!=='Performance Only')||!currentStation.compatibleGroups.includes(job.group)) ||
      (job.activeTest && (job.activeTest.operatorUid!==uid || job.activeTest.stationCode!==currentStation.code || job.activeTest.testType!=='Performance'))) return;
    setStarting(true);setActionError('');
    try {
      if (!job.activeTest) await startTest({joId:job.id,workflowVersion:job.workflowVersion??0,stationCode:currentStation.code,testType:'Performance'});
      setPerfOrder(job);setView('performance');
    } catch(cause){setActionError(errorMessage(cause));} finally{setStarting(false);}
  }

  async function initialize() {
    setActionError('');
    setActionMessage('');
    try {
      const created = await initializeMasterData();
      setActionMessage(created ? `Created ${created} master-data records.` : 'The bundled master data is already initialized.');
    } catch (error) {
      setActionError(errorMessage(error));
    }
  }

  const urgentCount = jobOrders.filter((job) => job.priority === 'Urgent' && job.status !== 'Done').length;

  return (
    <div className="min-h-screen bg-[#F8F9FA] flex flex-col font-sans text-slate-900">
      <Navbar role={profile.role} view={view} stationOnly={performanceOperator} select={selectView} hub={()=>setStationHub(true)} connection={connection}
        account={<details className="relative"><summary className="cursor-pointer capitalize after:content-['▾'] after:ml-1">{profile.role} account</summary>
          <div className="absolute right-0 z-50 w-56 break-words rounded border bg-white text-slate-900 p-3 shadow">
            <span>{profile.displayName} · {profile.role}</span><code className="block text-xs">{uid}</code><p>{readyOffline()?'Offline view ready':'Offline view unavailable'}</p>{profile.role==='qaMaster'&&<button type="button" className="block py-2 underline" onClick={()=>selectView('administration')}>Administration</button>}{!manual&&<ChangePassword disabled={!online||!synced} privileged={profile.role!=='operator'}/>}<button className="block py-2 underline" onClick={onSignOut}>Sign out</button></div></details>} />
      <main className="flex-1 max-w-7xl w-full mx-auto p-3 space-y-3">
        {canManageTemplates&&<div className="flex justify-end text-xs"><button disabled={!synced || !online || pending} onClick={initialize}>Initialize master data</button></div>}
        {(!online || cached) && <p role="status">Stale data · elapsed times are estimates. Record offline work manually and reconnect before submitting.</p>}
        {pending && <p role="status">Writes pending</p>}
        {failed.map((event) => 'error' in event && <p key={event.feed} role="alert" className="text-sm text-red-700">{feedNames[event.feed]}. {event.error}</p>)}
        {feedTimedOut && !failed.length && <p role="alert" className="text-sm text-amber-900">Firestore has not confirmed the workspace data. Check your network and reconnect. Cached rows may be stale.</p>}
        {!synced && online && <button type="button" onClick={reconnectFeeds} className="text-sm underline">Reconnect</button>}
        {(actionError || sessionError) && <p role="alert" className="text-sm text-red-700">{actionError || sessionError}</p>}
        {actionMessage && <p role="status" className="text-sm text-emerald-700">{actionMessage}</p>}
        {synced && !workstations.length && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900">A DynoDyn administrator must initialize the workstations before testing.</p>}

        {view==='dashboard' && profile.role==='supervisor' && <SupervisorWorkspace scope={scope} jobs={jobOrders} stations={workstations} ready={synced&&online&&!pending}
          onControl={tab=>{setDispatchTab(tab);setView('supervisor');}} onPipeline={()=>selectView('pipeline')} onCapacity={()=>selectView('capacity')} onDetail={setHistoryOrder}/>}
        {(view === 'analytics' && profile.role==='supervisor' || view === 'dashboard' && profile.role!=='supervisor') && !performanceOperator && <Suspense fallback={<p>Loading dashboard…</p>}><DashboardView scope={scope} activeOrders={rows('activeOrders')} workstations={workstations}
          activeReady={!!feeds.activeOrders && 'rows' in feeds.activeOrders} synced={synced && online}
          onNavigateToGlt={() => selectView('glt')} onNavigateToPerf={() => selectView('performance')}
          onOpenNewJo={receiveGroup ? openReceiving : undefined} onNavigateToCapacity={() => selectView('capacity')} /></Suspense>}
        {view === 'capacity' && <LiveCapacity scope={scope} jobOrders={operatorJobs} workstations={workstations} connection={connection} lastSync={lastSync} onOrder={job=>{if(canOperate && synced && online && (job.status==='In GLT'||job.status==='In Performance')) openGate(job,job.status==='In GLT'?'glt':'performance');else setHistoryOrder(job);}} onStation={canOperate ? undefined : station=>{if(availableStations.some(s=>s.code===station.code))selectStation(station);}} onBack={()=>selectView(performanceOperator?'station':'dashboard')}/>}
        {canOperate && !performanceOperator && (view==='station'||(view==='glt'&&!gltOrder)) && <GltWorkspace
          station={currentStation} stations={availableStations} jobs={jobOrders} uid={uid}
          ready={synced&&online&&!pending} busy={starting} locked={!!ownActiveStation}
          onStation={selectStation} onReceive={openReceiving} onRun={runGlt} onDetail={setHistoryOrder}/>}
        {canOperate && performanceOperator && (view==='station'||(view==='performance'&&!perfOrder)) && <PerformanceWorkspace
          station={currentStation} stations={availableStations} jobs={operatorJobs} uid={uid}
          ready={synced&&online&&!pending} busy={starting} locked={!!ownActiveStation}
          onStation={selectStation} onReceive={receiveGroup?openReceiving:undefined} onReceiveRetest={()=>{setActionError('');setReceiveRetest(true);}} onRun={runPerformance} onDetail={setHistoryOrder}/>}
        {view==='pipeline'&&operatorHistory&&(!feeds.completedOrders||('rows' in feeds.completedOrders&&feeds.completedOrders.fromCache))&&<p role="status">Loading JO history…</p>}
        {view === 'pipeline' && (!operatorHistory||!!feeds.completedOrders&&'rows' in feeds.completedOrders&&!feeds.completedOrders.fromCache) && <JoPipelineView allowLookup={!performanceOperator} scope={scope} jobOrders={operatorJobs} onOpenNewJo={receiveGroup ? openReceiving : undefined}
          onSelectHistory={setHistoryOrder} onExecuteGlt={(job) => openGate(job, 'glt')}
          onExecutePerf={(job) => openGate(job, 'performance')} />}
        <fieldset disabled={!synced || !online} className="min-w-0">
        {view === 'glt' && <GltGateView uid={uid} jobOrders={jobOrders} currentStation={currentStation} canSubmit={canOperate}
          onOpenNewJo={receiveGroup ? openReceiving : undefined} hideQueue={canOperate} selectedJoForGlt={(gltOrder?.productId || gltOrder?.inspectionMode === 'manual') ? null : gltOrder} onSelectJoForGlt={setGltOrder} />}
        {view === 'performance' && (!canOperate || (perfOrder && !perfOrder.productId && perfOrder.inspectionMode!=='manual')) && <PerformanceAreaView uid={uid} key={currentStation.code} jobOrders={operatorJobs}
          workstations={canOperate ? availableStations : workstations} templates={templates} currentStation={currentStation}
          canSubmit={canOperate} hideQueue={canOperate} selectedJoForPerf={(perfOrder?.productId || perfOrder?.inspectionMode === 'manual') ? null : perfOrder} onSelectJoForPerf={setPerfOrder} />}
        {view === 'supervisor' && canDispatch && <SupervisorDispatchView key={dispatchTab} initialTab={dispatchTab} jobOrders={jobOrders} workstations={workstations} onDetail={setHistoryOrder} />}
        {view === 'retest' && canDispatch && <RetestReview jobs={jobOrders.filter((job) => ['Retest Review', 'MRI Review'].includes(job.status))} />}
        {(view === 'qamaster'||view==='administration') && canManageTemplates && <AdminCenter key={view} role={profile.role} uid={uid} stations={workstations} administration={view==='administration'} />}
        </fieldset>
      </main>
      <footer className="bg-white border-t border-slate-200 py-4 px-6 text-center text-xs text-slate-600">
        DynoDyn · Live queues and up to {recentHistoryLimit} recent completed orders
      </footer>
      <StationHubModal isOpen={stationHub} onClose={() => setStationHub(false)} stations={availableStations}
        currentStation={currentStation} onSelectStation={selectStation} />
      <fieldset disabled={!synced || !online}>
      {view === 'glt' && (gltOrder?.productId || gltOrder?.inspectionMode === 'manual') && <DigitalChecksheet key={gltOrder.id} selected={gltOrder}
        current={jobsById.get(gltOrder.id)} station={currentStation.code} uid={uid} process="GLT" close={() => setGltOrder(null)} />}
      {view === 'performance' && (perfOrder?.productId || perfOrder?.inspectionMode === 'manual') && <DigitalChecksheet key={perfOrder.id} selected={perfOrder}
        current={jobsById.get(perfOrder.id)} station={perfOrder.assignedStationCode ?? currentStation.code}
        uid={uid} process="Performance" close={() => setPerfOrder(null)} />}
      {receiveGroup && <NewJoModal key={currentStation.code} fixedGroup={receiveGroup} receivingStationCode={currentStation.code} direct={currentStation.code==='TB-CYL'} isOpen={newJo} onClose={() => setNewJo(false)} />}
      {performanceOperator&&receiveRetest&&<NewJoModal key={'retest-'+currentStation.code} fixedGroup={['D1','D2','D3'].includes(currentStation.code)?'Engine':'Power Train'} receivingStationCode={currentStation.code} direct={currentStation.code==='TB-CYL'} independentRetest isOpen onClose={()=>setReceiveRetest(false)} onRegistered={()=>setActionMessage('Retest received · awaiting SPV allocation')}/>}
      </fieldset>
      {historyOrder && <OrderHistory role={profile.role} key={historyOrder.id} job={jobsById.get(historyOrder.id) ?? historyOrder} onClose={() => setHistoryOrder(null)} />}
    </div>
  );
}
