import React from 'react';
import { 
  LayoutGrid, 
  ShieldCheck, 
  Activity, 
  Layers, 
  SlidersHorizontal, 
  Bell, 
  LogOut,
  Sparkles,
  ChevronDown
} from 'lucide-react';
import { StaffRole, Workstation } from '../types';

interface NavbarProps {
  currentStation: Workstation;
  currentView: string;
  onSelectView: (view: string) => void;
  onOpenStationHub: () => void;
  urgentCount: number;
  staffRole: StaffRole;
}

export const Navbar: React.FC<NavbarProps> = ({
  currentStation,
  currentView,
  onSelectView,
  onOpenStationHub,
  urgentCount,
  staffRole,
}) => {
  const isSupervisor = staffRole !== 'operator';
  const isGlt = currentStation.category === 'GLT Inspection Gates';
  const isDynoOrBench = currentStation.category === 'Engine Dynamometer Bays' || currentStation.category === 'Power Train & Bench Stations';

  // Navigation tabs contextual to station role (matches screenshots)
  const renderNavTabs = () => {
    if (isSupervisor) {
      return (
        <div className="flex items-center gap-1.5 overflow-x-auto py-1">
          <button
            onClick={() => onSelectView('dashboard')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              currentView === 'dashboard'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <LayoutGrid className="w-3.5 h-3.5 text-slate-700" />
            <span>Dashboard</span>
          </button>

          <button
            onClick={() => onSelectView('glt')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              currentView === 'glt'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-slate-700" />
            <span>GLT Gate (Monitoring)</span>
          </button>

          <button
            onClick={() => onSelectView('performance')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              currentView === 'performance'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Activity className="w-3.5 h-3.5 text-slate-700" />
            <span>Performance Test (Allocation)</span>
          </button>

          <button
            onClick={() => onSelectView('pipeline')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              currentView === 'pipeline'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-slate-700" />
            <span>JO Pipeline</span>
          </button>

          {staffRole !== 'qaMaster' && (
          <button
            onClick={() => onSelectView('supervisor')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              currentView === 'supervisor'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <SlidersHorizontal className="w-3.5 h-3.5 text-slate-700" />
            <span>Supervisor SLA</span>
          </button>
          )}

          <button
            onClick={() => onSelectView('mri')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              currentView === 'mri'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <span>MRI Review</span>
            {urgentCount > 0 && (
              <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.2 rounded-full font-bold">
                {urgentCount}
              </span>
            )}
          </button>

          {staffRole !== 'supervisor' && (
          <button
            onClick={() => onSelectView('qamaster')}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold whitespace-nowrap transition-colors ${
              currentView === 'qamaster'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900 hover:bg-slate-50'
            }`}
          >
            <span>QA Master</span>
          </button>
          )}
        </div>
      );
    }

    if (isGlt) {
      return (
        <div className="flex items-center gap-2">
          <button
            onClick={() => onSelectView('glt')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              currentView === 'glt'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <ShieldCheck className="w-3.5 h-3.5 text-slate-700" />
            <span>{currentStation.code === 'GLT-PT' ? 'GLT Gate (PT)' : 'GLT Gate (Engine)'}</span>
          </button>

          <button
            onClick={() => onSelectView('pipeline')}
            className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
              currentView === 'pipeline'
                ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Layers className="w-3.5 h-3.5 text-slate-700" />
            <span>JO Pipeline</span>
          </button>
        </div>
      );
    }

    // Default for Dyno / Bench Operator
    return (
      <div className="flex items-center gap-2">
        <button
          onClick={() => onSelectView('performance')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            currentView === 'performance'
              ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Activity className="w-3.5 h-3.5 text-slate-700" />
          <span>Performance ({currentStation.name})</span>
        </button>

        <button
          onClick={() => onSelectView('pipeline')}
          className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors ${
            currentView === 'pipeline'
              ? 'bg-slate-100 text-slate-900 border border-slate-200 shadow-2xs'
              : 'text-slate-600 hover:text-slate-900'
          }`}
        >
          <Layers className="w-3.5 h-3.5 text-slate-700" />
          <span>JO Pipeline</span>
        </button>
      </div>
    );
  };

  return (
    <header className="sticky top-0 z-40 bg-white border-b border-slate-200/90 shadow-2xs">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8">
        <div className="flex items-center justify-between h-16 gap-4">
          
          {/* ZONE 1: Brand Wordmark & Icon (Matches Screenshot 32) */}
          <div className="flex items-center gap-6 shrink-0">
            <button
              onClick={() => onSelectView('dashboard')}
              className="flex items-center gap-2.5 text-left focus:outline-none group"
            >
              <div className="w-8 h-8 rounded-lg bg-black text-white flex items-center justify-center font-bold shadow-xs">
                <Sparkles className="w-4 h-4 fill-white text-white" />
              </div>
              <span className="text-lg font-extrabold tracking-tight text-slate-900 group-hover:text-amber-600 transition-colors">
                DynoDyn
              </span>
            </button>

            {/* Middle Nav Tabs (Contextual to Station) */}
            <nav className="hidden md:flex items-center">
              {renderNavTabs()}
            </nav>
          </div>

          {/* ZONE 3: Right Controls (Capacity + Bell + Station Switcher) */}
          <div className="flex items-center gap-3 shrink-0">
            {/* Netflix Capacity Room Dashboard Button */}
            <button
              onClick={() => onSelectView('capacity')}
              className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black tracking-wide uppercase transition-all shadow-2xs ${
                currentView === 'capacity'
                  ? 'bg-red-600 text-white shadow-md'
                  : 'bg-slate-900 hover:bg-black text-amber-400 border border-slate-800'
              }`}
              title="Open full-room Netflix capacity dashboard"
            >
              <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
              <span>Capacity</span>
            </button>

            {/* Notification Bell with Red Badge "1" */}
            <div className="relative">
              <button
                onClick={() => onSelectView('mri')}
                className="w-9 h-9 rounded-full bg-slate-100 hover:bg-slate-200 text-slate-700 flex items-center justify-center transition-colors"
                title="Notifications"
              >
                <Bell className="w-4 h-4 text-slate-700" />
              </button>
              <span className="absolute -top-0.5 -right-0.5 w-4 h-4 rounded-full bg-red-600 text-white text-[10px] font-bold flex items-center justify-center shadow-xs">
                {urgentCount}
              </span>
            </div>

            {/* Station / User Profile Button (Click triggers 11-node hub) */}
            <button
              onClick={onOpenStationHub}
              title="Click to switch terminal station"
              className="flex items-center gap-3 pl-3 pr-2 py-1.5 rounded-lg hover:bg-slate-100 text-left transition-colors border border-transparent hover:border-slate-200 group"
            >
              <div className="text-right leading-tight hidden sm:block">
                <div className="text-xs font-bold text-slate-900 group-hover:text-blue-700 transition-colors flex items-center gap-1 justify-end">
                  <span>{currentStation.name}</span>
                  <ChevronDown className="w-3 h-3 text-slate-400 group-hover:text-slate-700" />
                </div>
                <div className="text-[11px] text-slate-500">
                  {staffRole === 'qaMaster' ? 'QA Master' : staffRole}
                </div>
              </div>

              <div className="w-8 h-8 rounded-full bg-slate-100 border border-slate-200 flex items-center justify-center text-slate-600 group-hover:text-slate-900 group-hover:bg-white shadow-2xs">
                <LogOut className="w-4 h-4" />
              </div>
            </button>

          </div>

        </div>
      </div>
    </header>
  );
};
