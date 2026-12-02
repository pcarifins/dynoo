import { useEffect, useState, useSyncExternalStore } from 'react';
import { onAuthStateChanged, signOut, type User } from 'firebase/auth';
import { doc, Timestamp, onSnapshot } from 'firebase/firestore';
import { Navbar } from './components/Navbar';
import { StationHubModal } from './components/StationHubModal';
import { DashboardView } from './components/DashboardView';
import { JoPipelineView } from './components/JoPipelineView';
import { GltGateView } from './components/GltGateView';
import { PerformanceAreaView } from './components/PerformanceAreaView';
import { SupervisorDispatchView } from './components/SupervisorDispatchView';
import { RetestReview } from './components/RetestReview';
import { ServerClock } from './components/ProcessTiming';
import { AdminCenter } from './components/AdminCenter';
import { DigitalChecksheet } from './components/DigitalChecksheet';
import { NetflixCapacityView } from './components/NetflixCapacityView';
import { NewJoModal } from './components/NewJoModal';
import { AccessPage, StaffSignIn } from './components/StaffSignIn';
import { OrderHistory } from './components/OrderHistory';
import type { JobOrder, StaffProfile, Workstation } from './types';
import { INITIAL_WORKSTATIONS } from './data/initialTemplates';
import {
  getPendingWrites, initializeMasterData, recentHistoryLimit, subscribePendingWrites, subscribeWorkspace,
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

export default function App() {
  try {
    return <StaffSession firebase={getFirebase()} />;
  } catch (error) {
    return <AccessPage><p role="alert" className="text-sm text-red-700">{errorMessage(error)}</p></AccessPage>;
  }
}

function StaffSession({ firebase: { auth, db } }: { firebase: ReturnType<typeof getFirebase> }) {
  const [user, setUser] = useState<User | null | undefined>(undefined);
  const [access, setAccess] = useState<{ uid: string; profile: StaffProfile } | null>(null);
  const [accessError, setAccessError] = useState('');
  const [sessionError, setSessionError] = useState('');
  const [accessRetry, setAccessRetry] = useState(0);
  const [windowOpen, setWindowOpen] = useState(false);
  const [expiry, setExpiry] = useState(0);
  const [pinRole, setPinRole] = useState('');
  const [pinUid, setPinUid] = useState('');
  const [pinWindow, setPinWindow] = useState('');
  useEffect(() => {
    setPinWindow('');
    if (!user || user.uid !== pinUid) return;
    return onSnapshot(doc(db,'systemConfig','pinAccess'), {includeMetadataChanges:true}, snap =>
      setPinWindow(!snap.metadata.fromCache && snap.data()?.enabled === true ? user.uid : ''), () => setPinWindow(''));
  }, [db,user,pinUid,accessRetry]);
  const manual = !!user?.isAnonymous;
  useEffect(() => {
    setWindowOpen(false);
    if (!manual || !user || !manualStaging()) return;
    return onSnapshot(doc(db, 'systemConfig', 'manualAccess'), { includeMetadataChanges: true }, (snap) =>
      setWindowOpen(!snap.metadata.fromCache && snap.data()?.enabled === true), () => setWindowOpen(false));
  }, [db, manual, user, accessRetry]);
  useEffect(() => {
    if (!manual || !expiry) return;
    const timer = window.setTimeout(() => setExpiry(0), Math.min(2147483647, Math.max(0, expiry - Date.now())));
    return () => window.clearTimeout(timer);
  }, [manual, expiry]);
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
  if (pinUid === user.uid && pinRole && !expiry && windowOpen && pinWindow === user.uid && online) {
    return <StaffSignIn auth={auth} sessionError={sessionError} renewRole={pinRole} />;
  }
  if (!access || access.uid !== user.uid || (manual && (!windowOpen || (pinUid === user.uid && pinWindow !== user.uid) || !expiry || !online))) {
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
  return <ServerClock key={access.uid} uid={access.uid}><Workspace key={access.uid + access.profile.role} manual={manual} uid={access.uid} profile={access.profile} onSignOut={endSession} sessionError={sessionError} onReconnect={reconnect} /></ServerClock>;
}

const feedNames: Record<Feed, string> = {
  activeOrders: 'Active job orders', completedOrders: 'Completed job orders', workstations: 'Workstations',
  templates: 'Checksheets',
};

function Workspace({ manual, uid, profile, onSignOut, sessionError, onReconnect }: {
  manual: boolean;
  uid: string;
  profile: StaffProfile;
  onSignOut: () => void;
  onReconnect: () => void;
  sessionError: string;
}) {
  const scope: OrderScope = manual ? 'manual' : 'operations';
  return <ScopedWorkspace key={scope} {...{scope, manual, uid, profile, onSignOut, sessionError, onReconnect}} />;
}

function ScopedWorkspace({scope, manual, uid, profile, onSignOut, sessionError, onReconnect}:
  Parameters<typeof Workspace>[0] & {scope: OrderScope}) {
  const [feeds, setFeeds] = useState<Partial<Record<Feed, FeedEvent>>>({});
  const [retry, setRetry] = useState(0);
  const [feedTimedOut, setFeedTimedOut] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  const [stationCode, setStationCode] = useState('');
  const [view, setView] = useState('dashboard');
  const [stationHub, setStationHub] = useState(false);
  const [newJo, setNewJo] = useState(false);
  const [gltOrder, setGltOrder] = useState<JobOrder | null>(null);
  const [perfOrder, setPerfOrder] = useState<JobOrder | null>(null);
  const [historyOrder, setHistoryOrder] = useState<JobOrder | null>(null);
  const [actionMessage, setActionMessage] = useState('');
  const [actionError, setActionError] = useState('');
  const pendingWrites = useSyncExternalStore(subscribePendingWrites, getPendingWrites);

  useEffect(() => subscribeWorkspace((event) => {
    setFeeds((previous) => ({ ...previous, [event.feed]: event }));
  }, undefined, scope), [retry, scope]);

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
  const currentStation = availableStations.find((station) => station.code === stationCode)
    ?? availableStations.find((station) => station.code === (profile.role === 'qaMaster' ? 'QM' : 'SPV'))
    ?? availableStations[0]
    ?? INITIAL_WORKSTATIONS[profile.role === 'qaMaster' ? 1 : 0];

  const feedValues = Object.values(feeds);
  const failed = feedValues.filter((event) => 'error' in event);
  const pending = pendingWrites > 0 || feedValues.some((event) => 'pending' in event && event.pending);
  const synced = feedValues.length === Object.keys(feedNames).length &&
    feedValues.every((event) => 'fromCache' in event && !event.fromCache && !event.pending);
  const cached = feedValues.some((event) => 'fromCache' in event && event.fromCache);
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
    setFeeds({});
    setRetry((count) => count + 1);
  }

  function selectView(next: string) {
    if ((next === 'supervisor' || next === 'retest') && !canDispatch) return;
    if (next === 'qamaster' && !canManageTemplates) return;
    setView(next);
  }

  function openReceiving() {
    setActionError('');
    if (canOperate || canDispatch) setNewJo(true);
    else setActionError('Your staff role cannot register job orders.');
  }

  function selectStation(station: Workstation) {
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
    const station = availableStations.find((entry) => entry.status !== 'Maintenance' &&
      (kind === 'glt'
        ? entry.category === 'GLT Inspection Gates' && entry.compatibleGroups.includes(job.group)
        : entry.code === job.assignedStationCode));
    if (!canOperate || !station) {
      setActionError('Use an authorized testing station. Performance job orders also require a supervisor assignment.');
      return;
    }
    setStationCode(station.code);
    if (kind === 'glt') setGltOrder(job);
    else setPerfOrder(job);
    selectView(kind);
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
      <Navbar currentStation={currentStation} currentView={view} onSelectView={selectView}
        onOpenStationHub={() => setStationHub(true)} urgentCount={urgentCount} staffRole={profile.role} />
      <main className="flex-1 max-w-7xl w-full mx-auto p-4 sm:p-6 lg:p-8 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 text-xs">
          <div role="status" className="font-semibold">
            {connection}{pending && ' · Writes pending'}
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <span>Staging · parallel workshop trial</span>
            <span>{profile.displayName} · {profile.role === 'qaMaster' ? 'QA Master' : profile.role}</span>
            {canManageTemplates && <button type="button" disabled={pending || !synced || !online} onClick={initialize}
              className="rounded-md border border-slate-300 px-2 py-1 disabled:opacity-50">
              Initialize {profile.role === 'admin' ? 'master data' : 'checksheet templates'}
            </button>}
            <button type="button" onClick={onSignOut} className="rounded-md border border-slate-300 px-2 py-1">Sign out</button>
          </div>
        </div>
        {failed.map((event) => 'error' in event && <p key={event.feed} role="alert" className="text-sm text-red-700">{feedNames[event.feed]}. {event.error}</p>)}
        {feedTimedOut && !failed.length && <p role="alert" className="text-sm text-amber-900">Firestore has not confirmed the workspace data. Check your network and reconnect. Cached rows may be stale.</p>}
        {!synced && online && <button type="button" onClick={reconnectFeeds} className="text-sm underline">Reconnect</button>}
        {(actionError || sessionError) && <p role="alert" className="text-sm text-red-700">{actionError || sessionError}</p>}
        {actionMessage && <p role="status" className="text-sm text-emerald-700">{actionMessage}</p>}
        {synced && !workstations.length && <p className="rounded-md bg-amber-50 p-2 text-sm text-amber-900">A DynoDyn administrator must initialize the workstations before testing.</p>}

        {view === 'dashboard' && <DashboardView scope={scope} activeOrders={rows('activeOrders')} workstations={workstations}
          activeReady={!!feeds.activeOrders && 'rows' in feeds.activeOrders} synced={synced && online}
          onNavigateToGlt={() => selectView('glt')} onNavigateToPerf={() => selectView('performance')}
          onOpenNewJo={canOperate || canDispatch ? openReceiving : undefined} onNavigateToCapacity={() => selectView('capacity')} />}
        {view === 'capacity' && <NetflixCapacityView jobOrders={jobOrders} workstations={workstations} templates={templates}
          onOpenNewJo={openReceiving} onExecuteGlt={(job) => openGate(job, 'glt')}
          onExecutePerf={(job) => openGate(job, 'performance')} onBackToStandard={() => selectView('dashboard')} />}
        {view === 'pipeline' && <JoPipelineView scope={scope} jobOrders={jobOrders} onOpenNewJo={canOperate || canDispatch ? openReceiving : undefined}
          onSelectHistory={setHistoryOrder} onExecuteGlt={(job) => openGate(job, 'glt')}
          onExecutePerf={(job) => openGate(job, 'performance')} />}
        {view === 'glt' && <GltGateView uid={uid} jobOrders={jobOrders} currentStation={currentStation} canSubmit={canOperate}
          onOpenNewJo={openReceiving} selectedJoForGlt={(gltOrder?.productId || gltOrder?.inspectionMode === 'manual') ? null : gltOrder} onSelectJoForGlt={setGltOrder} />}
        {view === 'performance' && <PerformanceAreaView uid={uid} key={currentStation.code} jobOrders={jobOrders}
          workstations={canOperate ? availableStations : workstations} templates={templates} currentStation={currentStation}
          canSubmit={canOperate} selectedJoForPerf={(perfOrder?.productId || perfOrder?.inspectionMode === 'manual') ? null : perfOrder} onSelectJoForPerf={setPerfOrder} />}
        {view === 'supervisor' && canDispatch && <SupervisorDispatchView jobOrders={jobOrders} workstations={workstations} />}
        {view === 'retest' && canDispatch && <RetestReview jobs={jobOrders.filter((job) => ['Retest Review', 'MRI Review'].includes(job.status))} />}
        {view === 'qamaster' && canManageTemplates && <AdminCenter role={profile.role} uid={uid} stations={workstations} />}
      </main>
      <footer className="bg-white border-t border-slate-200 py-4 px-6 text-center text-xs text-slate-600">
        DynoDyn · Live queues and up to {recentHistoryLimit} recent completed orders
      </footer>
      <StationHubModal isOpen={stationHub} onClose={() => setStationHub(false)} stations={availableStations}
        currentStation={currentStation} onSelectStation={selectStation} />
      {view === 'glt' && (gltOrder?.productId || gltOrder?.inspectionMode === 'manual') && <DigitalChecksheet key={gltOrder.id} selected={gltOrder}
        current={jobsById.get(gltOrder.id)} station={currentStation.code} uid={uid} process="GLT" close={() => setGltOrder(null)} />}
      {view === 'performance' && (perfOrder?.productId || perfOrder?.inspectionMode === 'manual') && <DigitalChecksheet key={perfOrder.id} selected={perfOrder}
        current={jobsById.get(perfOrder.id)} station={perfOrder.assignedStationCode ?? currentStation.code}
        uid={uid} process="Performance" close={() => setPerfOrder(null)} />}
      <NewJoModal isOpen={newJo} onClose={() => setNewJo(false)} />
      {historyOrder && <OrderHistory key={historyOrder.id} job={jobsById.get(historyOrder.id) ?? historyOrder} onClose={() => setHistoryOrder(null)} />}
    </div>
  );
}
