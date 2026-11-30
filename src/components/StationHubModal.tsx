import React, { useState } from 'react';
import { 
  X, 
  Search, 
  Key, 
  Shield, 
  Settings, 
  Gauge, 
  CheckSquare, 
  Wrench, 
  Smartphone,
  Cpu,
  Layers
} from 'lucide-react';
import { Workstation } from '../types';

interface StationHubModalProps {
  isOpen: boolean;
  onClose: () => void;
  stations: Workstation[];
  currentStation: Workstation;
  onSelectStation: (station: Workstation) => void;
}

export const StationHubModal: React.FC<StationHubModalProps> = ({
  isOpen,
  onClose,
  stations,
  currentStation,
  onSelectStation,
}) => {
  const [searchCode, setSearchCode] = useState('');

  if (!isOpen) return null;

  const handleQuickJump = (e: React.FormEvent) => {
    e.preventDefault();
    const query = searchCode.trim().toUpperCase();
    const match = stations.find(
      (s) => s.code.toUpperCase() === query || s.name.toUpperCase().includes(query)
    );
    if (match) {
      onSelectStation(match);
      onClose();
    }
  };

  const spvStation = stations.find((s) => s.code === 'SPV');
  const qmStation = stations.find((s) => s.code === 'QM');
  const d1Station = stations.find((s) => s.code === 'D1');
  const d2Station = stations.find((s) => s.code === 'D2');
  const d3Station = stations.find((s) => s.code === 'D3');
  const tbCylStation = stations.find((s) => s.code === 'TB-CYL');
  const glteStation = stations.find((s) => s.code === 'GLT-E');
  const gltptStation = stations.find((s) => s.code === 'GLT-PT');
  const tb1Station = stations.find((s) => s.code === 'TB1');
  const tb2Station = stations.find((s) => s.code === 'TB2');
  const tb3Station = stations.find((s) => s.code === 'TB3');
  const mbStation = stations.find((s) => s.code === 'MB');

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-2xs p-4 overflow-y-auto">
      <div className="bg-[#F8F9FA] rounded-2xl shadow-2xl max-w-6xl w-full border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
        
        {/* Top Header (Matches Screenshot 23) */}
        <div className="bg-white px-8 py-5 border-b border-slate-200/90 flex flex-col md:flex-row md:items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-lg bg-black text-white flex items-center justify-center shadow-xs">
              <Layers className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-xl font-bold tracking-tight text-slate-900">
                  DynoDyn Quality Gate
                </h1>
                <span className="text-xs bg-slate-100 text-slate-700 px-2.5 py-0.5 rounded-full font-medium">
                  11 Workstations
                </span>
              </div>
              <p className="text-xs text-slate-500 mt-0.5">
                Industrial Station Control Hub • Pilih terminal untuk otorisasi akses
              </p>
            </div>
          </div>

          <div className="flex items-center gap-3">
            <div className="relative w-full sm:w-64">
              <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
              <input
                type="text"
                placeholder="Cari D1, TB1, SPV..."
                value={searchCode}
                onChange={(e) => setSearchCode(e.target.value)}
                className="w-full pl-9 pr-3 py-1.5 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-2xs"
              />
            </div>

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-slate-700 p-1"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* 4 Bento Quadrants (Matches Screenshot 23 exactly) */}
        <div className="p-8 space-y-6 max-h-[75vh] overflow-y-auto">
          
          {/* Top Row: Command & Governance (Left) & Engine Bays (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* 1. Command & Governance (5 cols) */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 tracking-wide uppercase">
                    <Cpu className="w-4 h-4 text-slate-700" />
                    <span>Command & Governance</span>
                  </div>
                  <span className="text-[11px] text-slate-500 font-medium">
                    2 Roles
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* SPV */}
                  {spvStation && (
                    <button
                      onClick={() => {
                        onSelectStation(spvStation);
                        onClose();
                      }}
                      className="bg-slate-50/50 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl p-4 text-center transition-all group flex flex-col items-center justify-center cursor-pointer"
                    >
                      <div className="relative mb-2">
                        <div className="w-14 h-14 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-base text-slate-900 group-hover:border-slate-400 shadow-2xs">
                          SPV
                        </div>
                        <div className="w-5 h-5 rounded-full bg-white border border-slate-200 flex items-center justify-center absolute -bottom-1 left-1/2 -translate-x-1/2 text-slate-500">
                          <Shield className="w-3 h-3" />
                        </div>
                      </div>
                      <div className="font-bold text-xs text-slate-900 mt-1">QC Supervisor</div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">QC-SUPERVISOR</div>
                    </button>
                  )}

                  {/* QM */}
                  {qmStation && (
                    <button
                      onClick={() => {
                        onSelectStation(qmStation);
                        onClose();
                      }}
                      className="bg-slate-50/50 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl p-4 text-center transition-all group flex flex-col items-center justify-center cursor-pointer"
                    >
                      <div className="relative mb-2">
                        <div className="w-14 h-14 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-base text-slate-900 group-hover:border-slate-400 shadow-2xs">
                          QM
                        </div>
                        <div className="w-5 h-5 rounded-full bg-white border border-slate-200 flex items-center justify-center absolute -bottom-1 left-1/2 -translate-x-1/2 text-slate-500">
                          <Settings className="w-3 h-3" />
                        </div>
                      </div>
                      <div className="font-bold text-xs text-slate-900 mt-1">Quality Master</div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">QC-MASTER</div>
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-slate-400 text-center mt-4">
                Akses kontrol otorisasi QA, audit kepatuhan & konfigurasi master data.
              </p>
            </div>

            {/* 2. Engine Dynamometer Bays (7 cols) */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 tracking-wide uppercase">
                    <Gauge className="w-4 h-4 text-amber-600" />
                    <span>Engine Dynamometer & Cyl Bays</span>
                  </div>
                  <span className="text-[11px] text-amber-700 bg-amber-50 px-2 py-0.2 rounded-full font-medium">
                    4 Bays • MRI-B
                  </span>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                  {[d1Station, d2Station, d3Station, tbCylStation].map((st) => st && (
                    <button
                      key={st.id}
                      onClick={() => {
                        onSelectStation(st);
                        onClose();
                      }}
                      className="bg-slate-50/50 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl p-3 text-center transition-all group flex flex-col items-center justify-center cursor-pointer"
                    >
                      <div className="relative mb-2">
                        <div className="w-12 h-12 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-900 group-hover:border-slate-400 shadow-2xs">
                          {st.code}
                        </div>
                        <div className="w-4 h-4 rounded-full bg-white border border-slate-200 flex items-center justify-center absolute -bottom-1 left-1/2 -translate-x-1/2 text-slate-500">
                          <Gauge className="w-2.5 h-2.5" />
                        </div>
                      </div>
                      <div className="font-bold text-[11px] text-slate-900 truncate w-full">{st.name.replace(/\(.*?\)/, '')}</div>
                      <div className="text-[9px] text-slate-400 font-mono mt-0.5 truncate w-full">{st.roleTag}</div>
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-400 text-center mt-4">
                Uji daya mesin, torsi, temperatur gas buang, blowby & hydraulic cylinder test.
              </p>
            </div>

          </div>

          {/* Bottom Row: GLT Inspection Gates (Left) & Power Train & Bench Stations (Right) */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
            
            {/* 3. GLT Inspection Gates (5 cols) */}
            <div className="lg:col-span-5 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 tracking-wide uppercase">
                    <CheckSquare className="w-4 h-4 text-emerald-600" />
                    <span>GLT Inspection Gates</span>
                  </div>
                  <span className="text-[11px] text-emerald-700 bg-emerald-50 px-2 py-0.2 rounded-full font-medium">
                    MRI-A
                  </span>
                </div>

                <div className="grid grid-cols-2 gap-4">
                  {/* GLT-E */}
                  {glteStation && (
                    <button
                      onClick={() => {
                        onSelectStation(glteStation);
                        onClose();
                      }}
                      className="bg-slate-50/50 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl p-4 text-center transition-all group flex flex-col items-center justify-center cursor-pointer"
                    >
                      <div className="relative mb-2">
                        <div className="w-14 h-14 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-900 group-hover:border-slate-400 shadow-2xs">
                          GLT-E
                        </div>
                        <div className="w-5 h-5 rounded-full bg-white border border-slate-200 flex items-center justify-center absolute -bottom-1 left-1/2 -translate-x-1/2 text-slate-500">
                          <CheckSquare className="w-3 h-3" />
                        </div>
                      </div>
                      <div className="font-bold text-xs text-slate-900 mt-1">GLT Engine Gate</div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">OPR-GLT-E</div>
                    </button>
                  )}

                  {/* GLT-PT */}
                  {gltptStation && (
                    <button
                      onClick={() => {
                        onSelectStation(gltptStation);
                        onClose();
                      }}
                      className="bg-slate-50/50 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl p-4 text-center transition-all group flex flex-col items-center justify-center cursor-pointer"
                    >
                      <div className="relative mb-2">
                        <div className="w-14 h-14 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-900 group-hover:border-slate-400 shadow-2xs">
                          GLT-PT
                        </div>
                        <div className="w-5 h-5 rounded-full bg-white border border-slate-200 flex items-center justify-center absolute -bottom-1 left-1/2 -translate-x-1/2 text-slate-500">
                          <CheckSquare className="w-3 h-3" />
                        </div>
                      </div>
                      <div className="font-bold text-xs text-slate-900 mt-1">GLT Power Train</div>
                      <div className="text-[10px] text-slate-400 font-mono mt-0.5">OPR-GLT-PT</div>
                    </button>
                  )}
                </div>
              </div>

              <p className="text-[11px] text-slate-400 text-center mt-4">
                Gerbang pemeriksaan awal sebelum unit dialokasikan ke dyno / test bench.
              </p>
            </div>

            {/* 4. Power Train & Bench Stations (7 cols) */}
            <div className="lg:col-span-7 bg-white rounded-2xl border border-slate-200/90 p-5 shadow-2xs flex flex-col justify-between">
              <div>
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900 tracking-wide uppercase">
                    <Wrench className="w-4 h-4 text-blue-600" />
                    <span>Power Train & Bench Stations</span>
                  </div>
                  <span className="text-[11px] text-blue-700 bg-blue-50 px-2 py-0.2 rounded-full font-medium">
                    4 Benches • MRI-B
                  </span>
                </div>

                <div className="grid grid-cols-4 gap-3">
                  {[tb1Station, tb2Station, tb3Station, mbStation].map((st) => st && (
                    <button
                      key={st.id}
                      onClick={() => {
                        onSelectStation(st);
                        onClose();
                      }}
                      className="bg-slate-50/50 hover:bg-slate-100/80 border border-slate-200/80 rounded-xl p-3 text-center transition-all group flex flex-col items-center justify-center cursor-pointer"
                    >
                      <div className="relative mb-2">
                        <div className="w-12 h-12 rounded-full bg-white border border-slate-200 flex items-center justify-center font-bold text-xs text-slate-900 group-hover:border-slate-400 shadow-2xs">
                          {st.code}
                        </div>
                        <div className="w-4 h-4 rounded-full bg-white border border-slate-200 flex items-center justify-center absolute -bottom-1 left-1/2 -translate-x-1/2 text-slate-500">
                          {st.code === 'MB' ? <Smartphone className="w-2.5 h-2.5" /> : <Wrench className="w-2.5 h-2.5" />}
                        </div>
                      </div>
                      <div className="font-bold text-[11px] text-slate-900 truncate w-full">{st.name.replace(/\(.*?\)/, '')}</div>
                      <div className="text-[9px] text-slate-400 font-mono mt-0.5 truncate w-full">{st.roleTag}</div>
                    </button>
                  ))}
                </div>
              </div>

              <p className="text-[11px] text-slate-400 text-center mt-4">
                Uji transmisi, konverter torsi, hidrolik silinder & motor bench portabel.
              </p>
            </div>

          </div>

        </div>

        {/* Bottom Bar (Matches Screenshot 23) */}
        <div className="px-8 py-4 bg-white border-t border-slate-200/90 flex flex-col sm:flex-row items-center justify-between gap-4 text-xs text-slate-500">
          <form onSubmit={handleQuickJump} className="flex items-center gap-2">
            <span className="font-mono text-[11px] text-slate-500">Quick Code:</span>
            <input
              type="text"
              placeholder="KETIK D1, TB1, SPV.."
              value={searchCode}
              onChange={(e) => setSearchCode(e.target.value)}
              className="px-3 py-1 bg-slate-50 border border-slate-200 rounded text-xs font-mono w-44 focus:outline-none focus:ring-1 focus:ring-slate-900"
            />
            <button
              type="submit"
              className="px-3 py-1 bg-slate-900 text-white rounded text-xs font-semibold hover:bg-slate-800"
            >
              Go
            </button>
          </form>

          <div className="flex items-center gap-2 text-[11px]">
            <span className="w-2 h-2 rounded-full bg-emerald-500" />
            <span>11 Industrial Nodes Synchronized</span>
            <span>·</span>
            <span>Preset b0</span>
            <span>·</span>
            <span>React Aria</span>
          </div>
        </div>

      </div>
    </div>
  );
};
