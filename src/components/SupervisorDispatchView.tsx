import React, { useState } from 'react';
import { 
  Sparkles, 
  Calendar, 
  RefreshCw, 
  Check, 
  AlertTriangle, 
  Activity, 
  Clock, 
  TrendingUp, 
  Search, 
  ArrowRight, 
  SlidersHorizontal,
  ChevronRight,
  Layers,
  Plus
} from 'lucide-react';
import { JobOrder, Workstation } from '../types';
import { allocateWorkstation } from '../services/db';

interface SupervisorDispatchViewProps {
  jobOrders: JobOrder[];
  workstations: Workstation[];
}

export const SupervisorDispatchView: React.FC<SupervisorDispatchViewProps> = ({
  jobOrders,
  workstations,
}) => {
  const [activeTab, setActiveTab] = useState<'DISPATCH' | 'SLA'>('DISPATCH');
  const [filterMode, setFilterMode] = useState<'SLA' | 'LOAD' | 'TOOLING'>('SLA');
  const [categoryFilter, setCategoryFilter] = useState<'ALL' | 'ENGINE' | 'POWER_TRAIN'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [appliedRecommendations, setAppliedRecommendations] = useState<Record<string, boolean>>({});

  // Form for SLA overrides
  const [overrideDate, setOverrideDate] = useState('');
  const [overrideType, setOverrideType] = useState('Holiday (Zero Hours)');
  const [overrideDesc, setOverrideDesc] = useState('');
  const [overridesList, setOverridesList] = useState<Array<{ date: string; type: string; desc: string }>>([]);

  const handleApplyAllocation = async (joNumber: string, stationCode: string, stationName: string) => {
    const jo = jobOrders.find((j) => j.joNumber === joNumber);
    if (!jo) return;

    try {
      await allocateWorkstation({
        joId: jo.id,
        stationCode,
        stationName,
        queueOrder: 1,
      });
      setAppliedRecommendations((prev) => ({ ...prev, [joNumber]: true }));
    } catch (err) {
      alert('Error applying allocation: ' + err);
    }
  };

  const handleAddOverride = (e: React.FormEvent) => {
    e.preventDefault();
    if (!overrideDate) return;
    setOverridesList((prev) => [...prev, { date: overrideDate, type: overrideType, desc: overrideDesc }]);
    setOverrideDate('');
    setOverrideDesc('');
  };

  return (
    <div className="space-y-6">
      
      {/* Title & Top Switcher (Matches Screenshot 38 & 39) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900 flex items-center gap-2">
            <SlidersHorizontal className="w-6 h-6 text-slate-800" />
            <span>Supervisor Control Center</span>
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Analisis alokasi bertenaga AI, optimasi antrean workstation, dan kalender SLA operasional.
          </p>
        </div>

        {/* Tab Switcher Buttons */}
        <div className="flex items-center gap-2">
          <button
            onClick={() => setActiveTab('DISPATCH')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors border ${
              activeTab === 'DISPATCH'
                ? 'bg-slate-100 text-slate-900 border-slate-300 shadow-2xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5 text-slate-700" />
            <span>AI Dispatch & Allocation</span>
          </button>

          <button
            onClick={() => setActiveTab('SLA')}
            className={`flex items-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-semibold transition-colors border ${
              activeTab === 'SLA'
                ? 'bg-slate-100 text-slate-900 border-slate-300 shadow-2xs'
                : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
            }`}
          >
            <Calendar className="w-3.5 h-3.5 text-sky-600" />
            <span>SLA Working Hours</span>
          </button>
        </div>
      </div>

      {activeTab === 'DISPATCH' ? (
        <div className="space-y-6">
          
          {/* Neural-Dispatch AI Engine Banner Card (Matches Screenshot 38) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs">
            <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4">
              <div className="flex items-start gap-4">
                <div className="w-12 h-12 rounded-xl bg-slate-100 flex items-center justify-center text-slate-600 shrink-0">
                  <Sparkles className="w-6 h-6" />
                </div>
                <div>
                  <div className="flex items-center gap-2 flex-wrap">
                    <h2 className="text-base font-bold text-slate-900">
                      DynoDyn Neural-Dispatch AI Engine
                    </h2>
                    <span className="text-[11px] font-mono text-slate-500 bg-slate-100 px-2 py-0.5 rounded">
                      v4.2 Heuristic Optimizer
                    </span>
                    <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 px-2 py-0.5 rounded-full flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                      <span>Live Heuristics Active</span>
                    </span>
                  </div>
                  <p className="text-xs text-slate-500 mt-1 max-w-3xl leading-relaxed">
                    Analisis cerdas multi-variabel untuk alokasi workstation: memprioritaskan <strong>critical aging (&gt;36 jam)</strong>, mencegah penumpukan antrean (load balancing), serta meminimalisir waktu bongkar-pasang adaptor (tooling changeover).
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-2 shrink-0">
                <button
                  onClick={() => alert('Neural heuristics re-evaluated.')}
                  className="flex items-center gap-1.5 px-3.5 py-2 bg-white border border-slate-200 hover:bg-slate-50 text-slate-700 rounded-lg text-xs font-semibold transition-colors shadow-2xs"
                >
                  <RefreshCw className="w-3.5 h-3.5 text-slate-500" />
                  <span>Hitung Ulang AI</span>
                </button>
                <button
                  onClick={() => {
                    handleApplyAllocation('2410007289', 'D1', 'Dyno 1');
                    handleApplyAllocation('2410007292', 'TB1', 'Bench 1 (Transmission)');
                    alert('Semua rekomendasi alokasi AI telah diterapkan ke Firestore!');
                  }}
                  className="flex items-center gap-1.5 px-4 py-2 bg-black hover:bg-neutral-800 text-white rounded-lg text-xs font-semibold transition-colors shadow-xs"
                >
                  <Check className="w-4 h-4 text-emerald-400" />
                  <span>Terapkan Semua Rekomendasi</span>
                </button>
              </div>
            </div>
          </div>

          {/* 4 Metric Tiles (Matches Screenshot 38) */}
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
            
            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 font-medium">Critical SLA Risk (&gt;36h)</span>
                <AlertTriangle className="w-4 h-4 text-red-500" />
              </div>
              <div className="mt-3">
                <div className="text-3xl font-extrabold text-slate-900 tabular-nums">2</div>
                <div className="text-xs text-red-600 font-semibold mt-1">Wajib diprioritaskan</div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 font-medium">Antrean Menunggu</span>
                <Activity className="w-4 h-4 text-amber-500" />
              </div>
              <div className="mt-3">
                <div className="text-3xl font-extrabold text-slate-900 tabular-nums">7</div>
                <div className="text-xs text-slate-500 mt-1">dari 7 JO Masuk</div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 font-medium">Estimasi Waktu Dihemat</span>
                <Clock className="w-4 h-4 text-emerald-500" />
              </div>
              <div className="mt-3">
                <div className="text-3xl font-extrabold text-emerald-600 tabular-nums">+150m</div>
                <div className="text-xs text-slate-500 mt-1">Via Tooling Batching</div>
              </div>
            </div>

            <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs flex flex-col justify-between">
              <div className="flex items-center justify-between">
                <span className="text-xs text-slate-500 font-medium">Akurasi Rekomendasi</span>
                <TrendingUp className="w-4 h-4 text-sky-500" />
              </div>
              <div className="mt-3">
                <div className="text-3xl font-extrabold text-slate-900 tabular-nums">98.2%</div>
                <div className="text-xs text-slate-500 mt-1">Confidence Score</div>
              </div>
            </div>

          </div>

          {/* Live Workstation Load & Capacity Balancing (7 Nodes) (Matches Screenshot 38) */}
          <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-slate-700" />
                <h3 className="text-xs font-bold text-slate-900 tracking-wide uppercase">
                  Live Workstation Load & Capacity Balancing (7 Nodes)
                </h3>
              </div>
              <span className="text-xs text-slate-500">3 Dyno • 4 Bench</span>
            </div>

            <p className="text-xs text-slate-500">
              Distribusi beban antrean hasil perhitungan algoritma cerdas untuk mencegah penumpukan di satu line
            </p>

            <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
              {[
                { name: 'Dyno 1', type: 'Dyno', util: '75%', color: 'bg-amber-400' },
                { name: 'Dyno 2', type: 'Dyno', util: '88%', color: 'bg-rose-500' },
                { name: 'Dyno 3', type: 'Dyno', util: '30%', color: 'bg-emerald-500' },
                { name: 'Bench 1', type: 'Bench', util: '70%', color: 'bg-amber-500' },
                { name: 'Bench 2', type: 'Bench', util: '50%', color: 'bg-emerald-500' },
                { name: 'Bench 3', type: 'Bench', util: '45%', color: 'bg-emerald-500' },
                { name: 'Mobile Bench', type: 'Bench', util: '25%', color: 'bg-sky-500' },
              ].map((node) => (
                <div key={node.name} className="p-3 bg-slate-50 border border-slate-200/80 rounded-xl space-y-2">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-xs text-slate-900">{node.name}</span>
                    <span className="text-[10px] text-slate-500 bg-white border border-slate-200 px-1.5 py-0.2 rounded font-medium">
                      {node.type}
                    </span>
                  </div>
                  <div className="text-[11px] text-slate-500">
                    Utilisasi: <strong className="text-slate-900">{node.util}</strong>
                  </div>
                  <div className="w-full h-1.5 bg-slate-200 rounded-full overflow-hidden">
                    <div className={`h-full ${node.color}`} style={{ width: node.util }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Filter Bar with Heuristic Strategies & Search (Matches Screenshot 38 & 40) */}
          <div className="flex flex-col lg:flex-row items-stretch lg:items-center justify-between gap-4">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => setFilterMode('SLA')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors border ${
                  filterMode === 'SLA'
                    ? 'bg-red-50 text-red-700 border-red-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>⚡ SLA & Aging-First</span>
              </button>

              <button
                onClick={() => setFilterMode('LOAD')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors border ${
                  filterMode === 'LOAD'
                    ? 'bg-amber-50 text-amber-700 border-amber-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>📊 Queue Load Balancing</span>
              </button>

              <button
                onClick={() => setFilterMode('TOOLING')}
                className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors border ${
                  filterMode === 'TOOLING'
                    ? 'bg-blue-50 text-blue-700 border-blue-300'
                    : 'bg-white text-slate-600 border-slate-200 hover:bg-slate-50'
                }`}
              >
                <span>🔧 Tooling Batch</span>
              </button>

              {/* Scope filter */}
              <div className="flex items-center p-0.5 bg-slate-100 rounded-lg text-xs font-semibold ml-2">
                <button
                  onClick={() => setCategoryFilter('ALL')}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    categoryFilter === 'ALL' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Semua (7)
                </button>
                <button
                  onClick={() => setCategoryFilter('ENGINE')}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    categoryFilter === 'ENGINE' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Engine (Dyno)
                </button>
                <button
                  onClick={() => setCategoryFilter('POWER_TRAIN')}
                  className={`px-3 py-1 rounded-md transition-colors ${
                    categoryFilter === 'POWER_TRAIN' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  Power Train (Bench)
                </button>
              </div>
            </div>

            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Cari JO, model, line..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-2xs"
              />
            </div>
          </div>

          {/* AI Recommendation Cards (Matches Screenshot 40 & 38 exactly) */}
          <div className="space-y-4">
            
            {/* Card 1: 2410007289 Engine */}
            <div className="bg-white rounded-2xl border border-red-200 p-6 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              
              {/* Left Column: Job Identity & Aging */}
              <div className="space-y-2 lg:max-w-md w-full">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold font-mono text-slate-900">
                    2410007289
                  </span>
                  <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.2 rounded">
                    ENGINE
                  </span>
                  <span className="text-[11px] font-bold text-red-600 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    <span>Critical SLA Risk</span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-sm text-slate-900">HD785-7</span>
                  <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium">
                    ENGINE ASSY
                  </span>
                </div>

                <div className="text-xs text-slate-500">
                  SAA12V140E-3 • 879 kW (1,178 HP) • 5,080 Nm V12 • Assembler: <strong className="text-slate-700">Budi Santoso</strong>
                </div>

                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Aging: <strong className="text-slate-900 font-mono">45.2h</strong></span>
                    <span>Batas SLA: 48h</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-red-500 rounded-full" style={{ width: '94%' }} />
                  </div>
                </div>
              </div>

              {/* Right Column: AI Line Recommendation & Action */}
              <div className="space-y-3 lg:max-w-md w-full">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 tracking-wide uppercase">
                    <Sparkles className="w-4 h-4 text-slate-700" />
                    <span>Rekomendasi Line AI</span>
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-900">
                    98.6% Fit
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-slate-900">Dyno 1</span>
                  <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-mono font-medium">
                    Antrean #1
                  </span>
                  <span className="text-[11px] text-slate-500 ml-auto">
                    Durasi Uji: ~120m
                  </span>
                </div>

                <div className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                  <span className="text-sm">💡</span>
                  <p className="leading-snug">
                    Aging 45.2 jam (94% batas SLA 48h). Wajib antrean #1 segera untuk cegah penalti keterlambatan.
                  </p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button className="text-[11px] text-slate-500 hover:text-slate-800 flex items-center gap-1">
                    <span>Lihat Analisa Lengkap (Multi-Factor Breakdown)</span>
                  </button>

                  <div className="text-right">
                    <button
                      onClick={() => handleApplyAllocation('2410007289', 'D1', 'Dyno 1')}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        appliedRecommendations['2410007289']
                          ? 'bg-emerald-600 text-white'
                          : 'bg-black hover:bg-neutral-800 text-white'
                      }`}
                    >
                      <span>{appliedRecommendations['2410007289'] ? 'Alokasi Diterapkan' : 'Terapkan Alokasi →'}</span>
                    </button>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      Hemat Waktu: +25m
                    </span>
                  </div>
                </div>
              </div>

            </div>

            {/* Card 2: 2410007292 Power Train */}
            <div className="bg-white rounded-2xl border border-red-200 p-6 shadow-2xs flex flex-col lg:flex-row lg:items-center justify-between gap-6">
              
              {/* Left Column */}
              <div className="space-y-2 lg:max-w-md w-full">
                <div className="flex items-center gap-2">
                  <span className="text-base font-bold font-mono text-slate-900">
                    2410007292
                  </span>
                  <span className="text-[11px] font-semibold text-blue-700 bg-blue-50 border border-blue-200 px-2 py-0.2 rounded">
                    POWER TRAIN
                  </span>
                  <span className="text-[11px] font-bold text-red-600 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500" />
                    <span>Critical SLA Risk</span>
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="font-extrabold text-sm text-slate-900">HD785-7</span>
                  <span className="text-xs bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-medium">
                    TORQFLOW TRANSMISSION
                  </span>
                </div>

                <div className="text-xs text-slate-500">
                  KTR-785 (Planetary) • Main Relief 2.8 MPa • 7-FWD / 2-REV • Assembler: <strong className="text-slate-700">Rian Pratama</strong>
                </div>

                <div className="space-y-1 pt-1">
                  <div className="flex items-center justify-between text-xs text-slate-600">
                    <span>Aging: <strong className="text-slate-900 font-mono">39.5h</strong></span>
                    <span>Batas SLA: 48h</span>
                  </div>
                  <div className="w-full h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div className="h-full bg-red-500 rounded-full" style={{ width: '82%' }} />
                  </div>
                </div>
              </div>

              {/* Right Column */}
              <div className="space-y-3 lg:max-w-md w-full">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-1.5 text-xs font-bold text-slate-900 tracking-wide uppercase">
                    <Sparkles className="w-4 h-4 text-slate-700" />
                    <span>Rekomendasi Line AI</span>
                  </div>
                  <span className="text-xs font-mono font-bold text-slate-900">
                    97.4% Fit
                  </span>
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-base font-bold text-slate-900">Bench 1</span>
                  <span className="text-[10px] bg-slate-100 text-slate-700 px-2 py-0.5 rounded font-mono font-medium">
                    Antrean #1
                  </span>
                  <span className="text-[11px] text-slate-500 ml-auto">
                    Durasi Uji: ~90m
                  </span>
                </div>

                <div className="p-3 bg-amber-50/60 border border-amber-200/80 rounded-xl text-xs text-amber-900 flex items-start gap-2">
                  <span className="text-sm">💡</span>
                  <p className="leading-snug">
                    Aging 39.5 jam berada di zona risiko tinggi. Membutuhkan verifikasi valve respons instan.
                  </p>
                </div>

                <div className="flex items-center justify-between pt-1">
                  <button className="text-[11px] text-slate-500 hover:text-slate-800 flex items-center gap-1">
                    <span>Lihat Analisa Lengkap (Multi-Factor Breakdown)</span>
                  </button>

                  <div className="text-right">
                    <button
                      onClick={() => handleApplyAllocation('2410007292', 'TB1', 'Bench 1 (Transmission)')}
                      className={`px-4 py-2 rounded-lg text-xs font-semibold transition-colors flex items-center gap-1.5 ${
                        appliedRecommendations['2410007292']
                          ? 'bg-emerald-600 text-white'
                          : 'bg-black hover:bg-neutral-800 text-white'
                      }`}
                    >
                      <span>{appliedRecommendations['2410007292'] ? 'Alokasi Diterapkan' : 'Terapkan Alokasi →'}</span>
                    </button>
                    <span className="text-[10px] text-slate-400 block mt-0.5">
                      Hemat Waktu: +30m
                    </span>
                  </div>
                </div>
              </div>

            </div>

          </div>

        </div>
      ) : (
        /* SLA Working Hours View (Matches Screenshot 39) */
        <div className="space-y-6">
          
          {/* Info bar */}
          <div className="p-4 bg-slate-50 border border-slate-200 rounded-2xl flex items-center gap-2 text-xs text-slate-700">
            <Clock className="w-4 h-4 text-slate-500" />
            <span>Standard: <strong>Senin–Jumat (07:30 – 16:30)</strong> • Istirahat 60m</span>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* Left Card: Add Schedule Override */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs space-y-4">
              <div className="flex items-center gap-2 text-xs font-bold text-slate-900 border-b border-slate-100 pb-3">
                <Calendar className="w-4 h-4 text-slate-700" />
                <span>Add Schedule Override</span>
              </div>

              <form onSubmit={handleAddOverride} className="space-y-4">
                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Date</label>
                  <input
                    type="date"
                    required
                    value={overrideDate}
                    onChange={(e) => setOverrideDate(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Exception Type</label>
                  <select
                    value={overrideType}
                    onChange={(e) => setOverrideType(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  >
                    <option value="Holiday (Zero Hours)">Holiday (Zero Hours)</option>
                    <option value="Half Day (4 Hours)">Half Day (4 Hours)</option>
                    <option value="Overtime Shift (+4 Hours)">Overtime Shift (+4 Hours)</option>
                  </select>
                </div>

                <div>
                  <label className="block text-xs font-medium text-slate-700 mb-1">Description (Optional)</label>
                  <input
                    type="text"
                    placeholder="e.g. Eid al-Fitr / Year-End Push"
                    value={overrideDesc}
                    onChange={(e) => setOverrideDesc(e.target.value)}
                    className="w-full px-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900"
                  />
                </div>

                <button
                  type="submit"
                  className="w-full py-2.5 px-4 bg-black hover:bg-neutral-800 text-white font-semibold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5"
                >
                  <Plus className="w-4 h-4" />
                  <span>Add Override</span>
                </button>
              </form>
            </div>

            {/* Right Card: Configured SLA Schedule Exceptions */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-6 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between border-b border-slate-100 pb-3 mb-6">
                  <h3 className="text-xs font-bold text-slate-900">Configured SLA Schedule Exceptions</h3>
                  <span className="text-[11px] text-slate-500 font-mono">
                    Total: {overridesList.length} pengecualian
                  </span>
                </div>

                {overridesList.length === 0 ? (
                  <div className="py-16 text-center text-slate-400 space-y-2">
                    <Calendar className="w-10 h-10 text-slate-300 mx-auto" />
                    <p className="text-xs font-medium text-slate-500">
                      No schedule overrides defined. Standard working hours apply.
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2">
                    {overridesList.map((item, idx) => (
                      <div key={idx} className="p-3 bg-slate-50 rounded-xl border border-slate-200 flex items-center justify-between text-xs">
                        <div>
                          <strong className="text-slate-900 font-mono">{item.date}</strong> — <span>{item.type}</span>
                          {item.desc && <p className="text-[11px] text-slate-500 mt-0.5">{item.desc}</p>}
                        </div>
                        <button
                          onClick={() => setOverridesList((prev) => prev.filter((_, i) => i !== idx))}
                          className="text-slate-400 hover:text-red-600 text-xs"
                        >
                          Hapus
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            </div>

          </div>

        </div>
      )}

    </div>
  );
};
