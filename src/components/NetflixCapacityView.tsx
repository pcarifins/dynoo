import { useServerNow } from './ProcessTiming';
import React, { useState, useEffect } from 'react';
import { 
  Tv, 
  Flame, 
  Clock, 
  Activity, 
  ShieldCheck, 
  Gauge, 
  AlertTriangle, 
  Maximize2, 
  Minimize2, 
  ChevronRight, 
  Play, 
  CheckCircle2, 
  Zap, 
  Cpu, 
  Layers, 
  Filter, 
  Search,
  ExternalLink,
  X,
  Volume2,
  VolumeX,
  Radio,
  ArrowUpRight
} from 'lucide-react';
import { JobOrder, Workstation, ChecksheetTemplate } from '../types';
import { calculateAging, formatFirestoreTimestamp } from '../services/db';

interface NetflixCapacityViewProps {
  jobOrders: JobOrder[];
  workstations: Workstation[];
  templates: ChecksheetTemplate[];
  onOpenNewJo: () => void;
  onExecuteGlt: (jo: JobOrder) => void;
  onExecutePerf: (jo: JobOrder) => void;
  onBackToStandard: () => void;
}

export const NetflixCapacityView: React.FC<NetflixCapacityViewProps> = ({
  jobOrders,
  workstations,
  templates,
  onOpenNewJo,
  onExecuteGlt,
  onExecutePerf,
  onBackToStandard,
}) => {
  const serverNow = useServerNow();
  const [filterLane, setFilterLane] = useState<'ALL' | 'GLT' | 'ENGINE' | 'POWERTRAIN'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedRoom, setSelectedRoom] = useState<Workstation | null>(null);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [isAudioMuted, setIsAudioMuted] = useState(true);
  const [liveClock, setLiveClock] = useState('');

  // Live Balikpapan Plant Clock (WITA - UTC+8)
  useEffect(() => {
    const updateTime = () => {
      const now = new Date();
      // Format in WITA Balikpapan time
      setLiveClock(now.toLocaleTimeString('en-GB', { 
        timeZone: 'Asia/Makassar',
        hour12: false,
        hour: '2-digit', 
        minute: '2-digit', 
        second: '2-digit' 
      }));
    };
    updateTime();
    const interval = setInterval(updateTime, 1000);
    return () => clearInterval(interval);
  }, []);

  // Fullscreen toggle handler
  const toggleFullscreen = () => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      setIsFullscreen(true);
    } else {
      if (document.exitFullscreen) {
        document.exitFullscreen().catch(() => {});
      }
      setIsFullscreen(false);
    }
  };

  // Group workstations into cinematic rooms
  const gltRooms = workstations.filter((w) => w.category === 'GLT Inspection Gates');
  
  // Engine Dynamometer Bays + TB-CYL
  const engineRooms = workstations.filter((w) => 
    w.category === 'Engine Dynamometer Bays' || w.code === 'TB-CYL'
  );

  // Power Train & Bench Stations: TB1, TB2, TB3 (PPM), MB
  const powerTrainRooms = workstations.filter((w) => 
    w.category === 'Power Train & Bench Stations' && w.code !== 'TB-CYL'
  );

  // Helper to find currently mounted job and queued jobs for any station
  const getRoomData = (station: Workstation) => {
    let activeJob: JobOrder | undefined;
    let queuedJobs: JobOrder[] = [];

    if (station.category === 'GLT Inspection Gates') {
      const compGroup = station.code === 'GLT-PT' ? 'Power Train' : 'Engine';
      const gltJobs = jobOrders.filter((j) => j.status === 'In GLT' && j.group === compGroup);
      activeJob = gltJobs.find((j) => j.priority === 'Urgent') || gltJobs[0];
      queuedJobs = gltJobs.filter((job) => job.id !== activeJob?.id);
    } else {
      // Performance Testing Rooms
      const perfJobs = jobOrders.filter((j) => 
        j.status === 'In Performance' && 
        j.assignedStationCode === station.code
      );
      activeJob = perfJobs.find((j) => j.priority === 'Urgent') || perfJobs[0];
      queuedJobs = perfJobs.filter((job) => job.id !== activeJob?.id);
    }

    const isOccupied = !!activeJob;
    const capacityPct = isOccupied ? Math.min(95, 60 + queuedJobs.length * 15) : 10;

    return { activeJob, queuedJobs, isOccupied, capacityPct };
  };

  // Global plant KPI calculations
  const totalTestingRooms = workstations.filter((w) => 
    w.category !== 'Command & Governance'
  ).length; // 10 testing rooms (2 GLT + 4 Engine + 4 PT)

  const activeTestingCount = workstations.filter((w) => {
    if (w.category === 'Command & Governance') return false;
    const { isOccupied } = getRoomData(w);
    return isOccupied;
  }).length;

  const totalInGlt = jobOrders.filter((j) => j.status === 'In GLT').length;
  const totalInPerf = jobOrders.filter((j) => j.status === 'In Performance').length;
  const urgentCount = jobOrders.filter((j) => j.priority === 'Urgent' && j.status !== 'Done').length;
  const overallUtilization = Math.round((activeTestingCount / Math.max(1, totalTestingRooms)) * 100);

  // Render a Netflix Room Card
  const renderRoomCard = (station: Workstation, laneType: 'GLT' | 'ENGINE' | 'POWERTRAIN') => {
    const { activeJob, queuedJobs, isOccupied, capacityPct } = getRoomData(station);
    const aging = activeJob ? calculateAging(station.category === 'GLT Inspection Gates' ? activeJob.receivedAt : activeJob.gltGoodAt, serverNow) : null;

    // Filter by search query
    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchName = station.name.toLowerCase().includes(q) || station.code.toLowerCase().includes(q);
      const matchJob = activeJob && (
        activeJob.joNumber.toLowerCase().includes(q) || 
        activeJob.model.toLowerCase().includes(q) || 
        activeJob.componentName.toLowerCase().includes(q)
      );
      if (!matchName && !matchJob) return null;
    }

    // Determine status badge colors
    const isGltLane = laneType === 'GLT';
    const isEngineLane = laneType === 'ENGINE';

    let borderGlow = 'border-slate-800/80 hover:border-slate-700';
    let pulseBg = 'bg-slate-700';
    let statusText = 'IDLE / READY';
    let statusTextColor = 'text-slate-400';

    if (isOccupied) {
      if (activeJob?.priority === 'Urgent' || aging?.isOverdue) {
        borderGlow = 'border-red-500/60 shadow-[0_0_20px_rgba(239,68,68,0.25)] hover:border-red-400';
        pulseBg = 'bg-red-500';
        statusText = 'OVERDUE SLA ALERT';
        statusTextColor = 'text-red-400';
      } else {
        borderGlow = isGltLane 
          ? 'border-sky-500/50 shadow-[0_0_20px_rgba(14,165,233,0.2)] hover:border-sky-400' 
          : isEngineLane
            ? 'border-emerald-500/50 shadow-[0_0_20px_rgba(16,185,129,0.2)] hover:border-emerald-400'
            : 'border-amber-500/50 shadow-[0_0_20px_rgba(245,158,11,0.2)] hover:border-amber-400';
        pulseBg = isGltLane ? 'bg-sky-400' : isEngineLane ? 'bg-emerald-400' : 'bg-amber-400';
        statusText = isGltLane ? 'GLT QUEUE' : 'ASSIGNED FOR PERFORMANCE';
        statusTextColor = isGltLane ? 'text-sky-300' : isEngineLane ? 'text-emerald-300' : 'text-amber-300';
      }
    }

    return (
      <div 
        key={station.id}
        onClick={() => setSelectedRoom(station)}
        className={`group relative flex-none w-[340px] sm:w-[380px] bg-[#0E131F]/90 backdrop-blur-md rounded-2xl border ${borderGlow} p-5 flex flex-col justify-between transition-all duration-300 hover:scale-[1.02] cursor-pointer shadow-xl`}
      >
        {/* Top Header of Room */}
        <div>
          <div className="flex items-center justify-between pb-3 border-b border-slate-800/80">
            <div className="flex items-center gap-2.5">
              <span className={`w-2.5 h-2.5 rounded-full ${pulseBg} ${isOccupied ? 'animate-ping' : ''}`} />
              <div>
                <h3 className="text-sm font-extrabold text-white tracking-wide group-hover:text-amber-400 transition-colors flex items-center gap-2">
                  <span>{station.name}</span>
                  <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {station.code}
                  </span>
                </h3>
                <span className="text-[11px] text-slate-400 line-clamp-1">
                  {station.description}
                </span>
              </div>
            </div>

            <div className="text-right">
              <span className={`text-[11px] font-bold tracking-wider font-mono uppercase ${statusTextColor}`}>
                {statusText}
              </span>
              <div className="text-[10px] text-slate-500 font-mono">
                Cap: {capacityPct}%
              </div>
            </div>
          </div>

          {/* Active Job or Idle Graphic */}
          <div className="mt-4">
            {isOccupied && activeJob ? (
              <div className="space-y-3 bg-[#080B12]/80 rounded-xl p-3.5 border border-slate-800/90">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-mono font-bold text-white bg-slate-800 px-2 py-0.5 rounded border border-slate-700">
                      {activeJob.joNumber}
                    </span>
                    {activeJob.priority === 'Urgent' && (
                      <span className="text-[10px] font-bold text-red-400 bg-red-950/80 border border-red-800/80 px-2 py-0.5 rounded-full flex items-center gap-1">
                        <Flame className="w-3 h-3 text-red-500 fill-red-500" />
                        <span>URGENT</span>
                      </span>
                    )}
                  </div>
                  <span className="text-[11px] text-slate-400 font-medium">
                    Queue: #{activeJob.queueOrder}
                  </span>
                </div>

                <div>
                  <div className="text-sm font-bold text-slate-100 line-clamp-1">
                    {activeJob.model} — {activeJob.componentName}
                  </div>
                  <div className="text-xs text-slate-400 flex items-center gap-2 mt-0.5">
                    <span>S/N: <strong className="text-slate-300 font-mono">{activeJob.serialNumber}</strong></span>
                    <span>•</span>
                    <span>Asm: <strong className="text-slate-300">{activeJob.assembler}</strong></span>
                  </div>
                </div>

                {/* Simulated Telemetry HUD Bar */}
                <div className="space-y-1.5 pt-1">
                  <div className="flex items-center justify-between text-[11px] text-slate-400 font-mono">
                    <span className="flex items-center gap-1">
                      <Activity className="w-3 h-3 text-emerald-400" />
                      <span>{isGltLane ? 'Leak Proof Pressure' : 'Dyno Load & Output'}</span>
                    </span>
                    <span className="text-white font-bold">
                      {isGltLane ? '0.40 MPa (HOLD)' : station.code === 'TB-CYL' ? '38.5 MPa (CYL)' : station.code === 'TB3' ? '34.2 MPa (PPM)' : '1,850 RPM (LOAD)'}
                    </span>
                  </div>
                  <div className="w-full h-2 bg-slate-900 rounded-full overflow-hidden p-0.5 border border-slate-800">
                    <div 
                      className={`h-full rounded-full transition-all duration-700 ${
                        aging?.isOverdue 
                          ? 'bg-gradient-to-r from-red-600 to-amber-500' 
                          : isGltLane 
                            ? 'bg-gradient-to-r from-sky-500 to-blue-400' 
                            : 'bg-gradient-to-r from-emerald-500 to-cyan-400'
                      }`}
                      style={{ width: `${capacityPct}%` }}
                    />
                  </div>
                </div>

                {/* Aging & Timing Pill */}
                <div className="flex items-center justify-between text-[11px] pt-1 border-t border-slate-800/80">
                  <span className="text-slate-400 flex items-center gap-1">
                    <Clock className="w-3 h-3 text-slate-500" />
                    <span>Aging: <strong className={aging?.isOverdue ? 'text-red-400 font-bold' : 'text-slate-200'}>{aging?.text}</strong></span>
                  </span>
                  <span className="text-slate-400">
                    Customer: <strong className="text-slate-300">{activeJob.customer}</strong>
                  </span>
                </div>
              </div>
            ) : (
              <div className="h-[148px] bg-[#080B12]/40 rounded-xl border border-dashed border-slate-800 flex flex-col items-center justify-center text-center p-4">
                <div className="w-10 h-10 rounded-full bg-slate-800/50 flex items-center justify-center text-slate-600 mb-2">
                  <Radio className="w-5 h-5 text-slate-500" />
                </div>
                <div className="text-xs font-semibold text-slate-300">
                  Chamber Standby & Available
                </div>
                <div className="text-[11px] text-slate-500 mt-1 max-w-[200px]">
                  Siap menerima alokasi unit berikutnya dari GLT / Dispatch
                </div>
              </div>
            )}
          </div>
        </div>

        {/* Footer of Card with Staging Queue & Action Button */}
        <div className="mt-4 pt-3 border-t border-slate-800/80 flex items-center justify-between">
          <div className="flex items-center gap-1.5 text-xs text-slate-400">
            <span className="font-mono text-white font-bold">{queuedJobs.length}</span>
            <span>units staged in queue</span>
          </div>

          <div className="flex items-center gap-2">
            {activeJob ? (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  if (isGltLane) {
                    onExecuteGlt(activeJob);
                  } else {
                    onExecutePerf(activeJob);
                  }
                }}
                className="px-3.5 py-1.5 bg-gradient-to-r from-amber-500 to-amber-600 hover:from-amber-400 hover:to-amber-500 text-black font-extrabold text-xs rounded-lg transition-all shadow-md flex items-center gap-1 cursor-pointer"
              >
                <Play className="w-3 h-3 fill-black" />
                <span>Test Now</span>
              </button>
            ) : (
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedRoom(station);
                }}
                className="px-3 py-1.5 bg-slate-800 hover:bg-slate-700 text-slate-200 font-semibold text-xs rounded-lg transition-colors border border-slate-700 flex items-center gap-1 cursor-pointer"
              >
                <span>Inspect</span>
                <ChevronRight className="w-3 h-3 text-slate-400" />
              </button>
            )}
          </div>
        </div>
      </div>
    );
  };

  return (
    <div className={`space-y-8 bg-[#07090E] text-slate-100 min-h-screen p-4 sm:p-6 lg:p-8 rounded-3xl border border-slate-800/80 shadow-2xl ${isFullscreen ? 'fixed inset-0 z-50 overflow-y-auto m-0 rounded-none' : ''}`}>
      
      {/* NETFLIX HERO / TELEMETRY HUD HEADER */}
      <div className="bg-gradient-to-r from-[#0E1526] via-[#11192E] to-[#0A0D15] rounded-3xl p-6 sm:p-8 border border-slate-800 shadow-2xl relative overflow-hidden">
        
        {/* Glow ambient spots */}
        <div className="absolute -top-24 -left-24 w-72 h-72 bg-sky-600/10 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-72 h-72 bg-amber-600/10 rounded-full blur-3xl pointer-events-none" />

        <div className="relative z-10 flex flex-col lg:flex-row lg:items-center justify-between gap-6">
          
          {/* Brand & Live Stream Status */}
          <div className="space-y-2">
            <div className="flex items-center gap-3 flex-wrap">
              <div className="px-3 py-1 rounded-md bg-red-600 text-white font-black text-xs tracking-widest uppercase flex items-center gap-1.5 shadow-md">
                <Tv className="w-3.5 h-3.5" />
                <span>DYNO-FLIX</span>
              </div>
              <h1 className="text-2xl sm:text-3xl font-black tracking-tight text-white flex items-center gap-2">
                <span>Room Capacity Command Center</span>
              </h1>
              <span className="px-2.5 py-0.5 rounded-full bg-emerald-950/80 border border-emerald-500/50 text-emerald-400 text-xs font-mono font-bold flex items-center gap-1.5">
                <span className="w-2 h-2 rounded-full bg-emerald-400 animate-pulse" />
                <span>LIVE FIRESTORE SNAPSHOT</span>
              </span>
            </div>
            <p className="text-xs sm:text-sm text-slate-400 max-w-2xl leading-relaxed">
              Pemantauan visual waktu-nyata kapasitas seluruh <strong>GLT Gates</strong>, <strong>Engine Dyno &amp; Cyl Bays</strong>, serta <strong>Power Train &amp; PPM Test Cells</strong> di PT Komatsu Remanufacturing Asia.
            </p>
          </div>

          {/* Plant Telemetry Counters */}
          <div className="flex flex-wrap items-center gap-3 sm:gap-4 shrink-0">
            
            {/* Clock & WITA */}
            <div className="bg-slate-900/90 border border-slate-800 px-4 py-2.5 rounded-2xl flex items-center gap-3 shadow-md">
              <Clock className="w-5 h-5 text-amber-400" />
              <div>
                <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                  Plant Time (WITA)
                </div>
                <div className="text-base font-mono font-extrabold text-white">
                  {liveClock || '08:00:00'}
                </div>
              </div>
            </div>

            {/* Overall Capacity Utilization */}
            <div className="bg-slate-900/90 border border-slate-800 px-4 py-2.5 rounded-2xl flex items-center gap-3 shadow-md">
              <Gauge className="w-5 h-5 text-emerald-400" />
              <div>
                <div className="text-[10px] text-slate-400 font-bold uppercase tracking-wider">
                  Plant Utilization
                </div>
                <div className="text-base font-mono font-extrabold text-emerald-400 flex items-center gap-1">
                  <span>{overallUtilization}%</span>
                  <span className="text-xs text-slate-500 font-normal">({activeTestingCount}/{totalTestingRooms} Rooms)</span>
                </div>
              </div>
            </div>

            {/* Action Buttons: Fullscreen & Exit */}
            <div className="flex items-center gap-2">
              <button
                onClick={toggleFullscreen}
                className="w-10 h-10 rounded-xl bg-slate-800 hover:bg-slate-700 text-slate-300 flex items-center justify-center transition-colors border border-slate-700 cursor-pointer"
                title={isFullscreen ? 'Exit Fullscreen' : 'Enter TV Display Fullscreen'}
              >
                {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>

              <button
                onClick={onBackToStandard}
                className="px-4 py-2.5 rounded-xl bg-white hover:bg-slate-100 text-slate-900 font-bold text-xs transition-colors shadow-md flex items-center gap-1.5 cursor-pointer"
              >
                <span>Exit to Standard</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

          </div>

        </div>

        {/* Quick Filter & Search Bar */}
        <div className="mt-6 pt-5 border-t border-slate-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
          
          <div className="flex items-center gap-1.5 overflow-x-auto p-1 bg-slate-900/80 border border-slate-800 rounded-xl text-xs font-semibold">
            <button
              onClick={() => setFilterLane('ALL')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                filterLane === 'ALL' ? 'bg-amber-500 text-black font-extrabold' : 'text-slate-400 hover:text-white'
              }`}
            >
              All Testing Chambers ({totalTestingRooms})
            </button>
            <button
              onClick={() => setFilterLane('GLT')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                filterLane === 'GLT' ? 'bg-sky-500 text-black font-extrabold' : 'text-slate-400 hover:text-white'
              }`}
            >
              GLT Inspection Gates ({gltRooms.length})
            </button>
            <button
              onClick={() => setFilterLane('ENGINE')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                filterLane === 'ENGINE' ? 'bg-emerald-500 text-black font-extrabold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Engine Dyno &amp; Cyl Bays ({engineRooms.length})
            </button>
            <button
              onClick={() => setFilterLane('POWERTRAIN')}
              className={`px-3.5 py-1.5 rounded-lg transition-colors whitespace-nowrap ${
                filterLane === 'POWERTRAIN' ? 'bg-amber-500 text-black font-extrabold' : 'text-slate-400 hover:text-white'
              }`}
            >
              Power Train &amp; PPM Cells ({powerTrainRooms.length})
            </button>
          </div>

          <div className="relative w-full sm:w-72">
            <Search className="w-4 h-4 text-slate-500 absolute left-3 top-2.5" />
            <input
              type="text"
              placeholder="Search JO, Room, Model, S/N..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="w-full pl-9 pr-4 py-2 text-xs bg-slate-900 border border-slate-800 text-white rounded-xl focus:outline-none focus:ring-2 focus:ring-amber-500 font-medium placeholder-slate-500"
            />
          </div>

        </div>

      </div>

      {/* SWIMLANE 1: GLT INSPECTION GATES */}
      {(filterLane === 'ALL' || filterLane === 'GLT') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-2.5 h-6 rounded-full bg-sky-500" />
              <div>
                <h2 className="text-base sm:text-lg font-black text-white tracking-wide uppercase flex items-center gap-2">
                  <span>Gate 1: Global Leak Test (GLT) Gates</span>
                  <span className="text-xs font-mono font-bold text-sky-400 bg-sky-950/80 px-2 py-0.5 rounded border border-sky-800">
                    {totalInGlt} WIP
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Gerbang verifikasi kebocoran awal fluida mesin dan power train sebelum masuk ke bilik uji performa.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-stretch gap-4 overflow-x-auto pb-4 pt-1 scrollbar-thin scrollbar-thumb-slate-800">
            {gltRooms.map((station) => renderRoomCard(station, 'GLT'))}
          </div>
        </div>
      )}

      {/* SWIMLANE 2: ENGINE DYNAMOMETER & CYL BAYS */}
      {(filterLane === 'ALL' || filterLane === 'ENGINE') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-2.5 h-6 rounded-full bg-emerald-500" />
              <div>
                <h2 className="text-base sm:text-lg font-black text-white tracking-wide uppercase flex items-center gap-2">
                  <span>Gate 2: Engine Dynamometer &amp; Cyl Bays</span>
                  <span className="text-xs font-mono font-bold text-emerald-400 bg-emerald-950/80 px-2 py-0.5 rounded border border-emerald-800">
                    Dyno 1-3 &amp; TB-CYL
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Bilik dynotest mesin kapasitas tinggi (SAA6D140, SAA6D170, SAA12V140) dan Bay pengujian hidrolik silinder (TB-CYL).
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-stretch gap-4 overflow-x-auto pb-4 pt-1 scrollbar-thin scrollbar-thumb-slate-800">
            {engineRooms.map((station) => renderRoomCard(station, 'ENGINE'))}
          </div>
        </div>
      )}

      {/* SWIMLANE 3: POWER TRAIN & BENCH TESTING (TB1, TB2, TB3 PPM, MB) */}
      {(filterLane === 'ALL' || filterLane === 'POWERTRAIN') && (
        <div className="space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-2.5 h-6 rounded-full bg-amber-500" />
              <div>
                <h2 className="text-base sm:text-lg font-black text-white tracking-wide uppercase flex items-center gap-2">
                  <span>Gate 2: Power Train &amp; Hydraulic PPM Cells</span>
                  <span className="text-xs font-mono font-bold text-amber-400 bg-amber-950/80 px-2 py-0.5 rounded border border-amber-800">
                    TB1, TB2, TB3 (PPM), MB
                  </span>
                </h2>
                <p className="text-xs text-slate-400">
                  Bilik transmisi Torqflow, torque converter stall test, pompa piston utama (TB3 - PPM), dan mobile bench portabel.
                </p>
              </div>
            </div>
          </div>

          <div className="flex items-stretch gap-4 overflow-x-auto pb-4 pt-1 scrollbar-thin scrollbar-thumb-slate-800">
            {powerTrainRooms.map((station) => renderRoomCard(station, 'POWERTRAIN'))}
          </div>
        </div>
      )}

      {/* MODAL / DRAWER: DETAILED ROOM INSPECTION */}
      {selectedRoom && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 backdrop-blur-md p-4 overflow-y-auto">
          <div className="bg-[#0E1422] rounded-3xl max-w-2xl w-full border border-slate-700 shadow-2xl p-6 sm:p-8 space-y-6 text-slate-100 animate-in fade-in zoom-in-95 duration-150">
            
            {/* Modal Header */}
            <div className="flex items-start justify-between pb-4 border-b border-slate-800">
              <div>
                <div className="flex items-center gap-2.5">
                  <span className="w-3 h-3 rounded-full bg-amber-400 animate-pulse" />
                  <h3 className="text-xl font-black text-white">
                    {selectedRoom.name}
                  </h3>
                  <span className="text-xs font-mono px-2 py-0.5 rounded bg-slate-800 text-slate-300 border border-slate-700">
                    {selectedRoom.code}
                  </span>
                </div>
                <p className="text-xs text-slate-400 mt-1">
                  {selectedRoom.description}
                </p>
              </div>

              <button
                onClick={() => setSelectedRoom(null)}
                className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800 transition-colors cursor-pointer"
              >
                <X className="w-6 h-6" />
              </button>
            </div>

            {/* Room Specifications & Capabilities */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
              <div className="bg-[#080B12] p-3 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Category</div>
                <div className="text-xs font-bold text-white mt-0.5 line-clamp-1">{selectedRoom.category}</div>
              </div>
              <div className="bg-[#080B12] p-3 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Role Tag</div>
                <div className="text-xs font-bold text-amber-400 mt-0.5 font-mono">{selectedRoom.roleTag}</div>
              </div>
              <div className="bg-[#080B12] p-3 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Compatible</div>
                <div className="text-xs font-bold text-emerald-400 mt-0.5">{selectedRoom.compatibleGroups.join(', ')}</div>
              </div>
              <div className="bg-[#080B12] p-3 rounded-xl border border-slate-800">
                <div className="text-[10px] text-slate-400 uppercase font-bold">Status</div>
                <div className="text-xs font-bold text-white mt-0.5">{selectedRoom.status}</div>
              </div>
            </div>

            {/* Active Staged Units in this room */}
            <div>
              <h4 className="text-xs font-bold text-slate-300 uppercase tracking-wider mb-3">
                Job Orders Assigned to this Chamber ({getRoomData(selectedRoom).queuedJobs.length + (getRoomData(selectedRoom).activeJob ? 1 : 0)})
              </h4>

              <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                {(() => {
                  const { activeJob, queuedJobs } = getRoomData(selectedRoom);
                  const allJobs = activeJob ? [activeJob, ...queuedJobs] : [];

                  if (allJobs.length === 0) {
                    return (
                      <div className="py-8 text-center text-xs text-slate-500 bg-[#080B12] rounded-xl border border-dashed border-slate-800">
                        Tidak ada Job Order yang sedang menunggu di bilik pengujian ini.
                      </div>
                    );
                  }

                  return allJobs.map((j, idx) => (
                    <div 
                      key={j.id} 
                      className="p-3.5 bg-[#080B12] rounded-xl border border-slate-800 flex items-center justify-between gap-4 hover:border-slate-700 transition-colors"
                    >
                      <div className="flex items-center gap-3">
                        <span className="text-xs font-mono font-bold text-amber-400">
                          #{idx + 1}
                        </span>
                        <div>
                          <div className="flex items-center gap-2">
                            <span className="text-xs font-mono font-bold text-white">{j.joNumber}</span>
                            {j.priority === 'Urgent' && (
                              <span className="text-[10px] px-1.5 py-0.2 bg-red-900 text-red-300 rounded font-bold">Urgent</span>
                            )}
                            <span className="text-xs text-slate-300">{j.model} — {j.componentName}</span>
                          </div>
                          <div className="text-[11px] text-slate-400 mt-0.5">
                            Customer: {j.customer} • Assembler: {j.assembler}
                          </div>
                        </div>
                      </div>

                      <button
                        onClick={() => {
                          setSelectedRoom(null);
                          if (selectedRoom.category === 'GLT Inspection Gates') {
                            onExecuteGlt(j);
                          } else {
                            onExecutePerf(j);
                          }
                        }}
                        className="px-3.5 py-1.5 bg-amber-500 hover:bg-amber-400 text-black font-bold text-xs rounded-lg transition-colors shrink-0 cursor-pointer flex items-center gap-1"
                      >
                        <Play className="w-3 h-3 fill-black" />
                        <span>Launch</span>
                      </button>
                    </div>
                  ));
                })()}
              </div>
            </div>

            {/* Modal Footer */}
            <div className="pt-4 border-t border-slate-800 flex items-center justify-end gap-3">
              <button
                onClick={() => setSelectedRoom(null)}
                className="px-4 py-2 bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold rounded-lg transition-colors cursor-pointer"
              >
                Tutup
              </button>
            </div>

          </div>
        </div>
      )}

    </div>
  );
};
