import { useServerNow } from './ProcessTiming';
import { durationBetween, formatDuration } from '../services/leadTime';
import React, { useState } from 'react';
import { 
  Zap, 
  Clock, 
  ChevronRight, 
  ShieldCheck, 
  Gauge, 
  Activity, 
  Layers 
} from 'lucide-react';
import { JobOrder, Workstation } from '../types';
import { calculateAging } from '../services/db';

interface DashboardViewProps {
  jobOrders: JobOrder[];
  workstations: Workstation[];
  onNavigateToGlt: () => void;
  onNavigateToPerf: () => void;
  onOpenNewJo: () => void;
  onNavigateToCapacity?: () => void;
}

export const DashboardView: React.FC<DashboardViewProps> = ({
  jobOrders,
  workstations,
  onNavigateToGlt,
  onNavigateToPerf,
  onOpenNewJo,
  onNavigateToCapacity,
}) => {
  const [productFilter, setProductFilter] = useState<'All' | 'Engine' | 'Power Train'>('All');
  const [timeFilter, setTimeFilter] = useState<'Month' | 'Year' | 'All'>('Month');

  const filteredJobs = jobOrders.filter((jo) => {
    if (productFilter === 'All') return true;
    return jo.group === productFilter;
  });

  const serverNow = useServerNow();
  const period = new Intl.DateTimeFormat('en-GB', {
    timeZone: 'Asia/Makassar', year: 'numeric', ...(timeFilter === 'Month' ? { month: '2-digit' } : {}),
  });
  const currentPeriod = serverNow === undefined ? undefined : period.format(serverNow);
  const inPeriod = (event?: number) => event !== undefined &&
    (timeFilter === 'All' || (currentPeriod !== undefined && currentPeriod === period.format(event)));
  const finishGltCount = filteredJobs.filter((job) => !job.pendingTiming && inPeriod(job.gltGoodAt?.toMillis())).length;
  const finishPerfCount = filteredJobs.filter((job) => !job.pendingTiming && inPeriod(job.finalGoodAt?.toMillis())).length;
  const activeWipCount = filteredJobs.filter((j) => j.status !== 'Done').length;
  const urgentJobs = filteredJobs.filter((j) => j.priority === 'Urgent' && j.status !== 'Done');

  const gltQueue = filteredJobs.filter((j) => j.status === 'In GLT');
  const perfQueue = filteredJobs.filter((j) => j.status === 'In Performance');

  const leadTimes = filteredJobs.filter((job) => job.status === 'Done' && !job.pendingTiming && inPeriod(job.finalGoodAt?.toMillis()))
    .map((job) => durationBetween(job.receivedAt, job.finalGoodAt)).filter((duration) => duration !== undefined);
  const ages = filteredJobs.filter((job) => job.status !== 'Done' && job.receivedAt && !job.pendingTiming)
    .map((job) => serverNow === undefined ? undefined : Math.max(0, serverNow - job.receivedAt!.toMillis()))
    .filter((age) => age !== undefined);
  const average = (values: number[]) => formatDuration(values.length ? values.reduce((sum, n) => sum + n, 0) / values.length : undefined);

  return (
    <div className="space-y-6">
      
      {/* Page Title & Filter Bar (Matches Screenshot 19 & 37) */}
      <div className="flex flex-col md:flex-row md:items-center justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-2xl font-bold tracking-tight text-slate-900">
              Real-time Operations
            </h1>
            <span className="text-xs font-semibold px-2.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-full">
              Supervisor View
            </span>
          </div>
          <p className="text-sm text-slate-500 mt-1">
            Real-time overview of GLT, Performance Testing, Lead time & Aging.
          </p>
        </div>

        {/* Filter Controls Row */}
        <div className="flex flex-wrap items-center gap-3">
          {/* Time Filter */}
          <div className="flex items-center p-0.5 bg-slate-100 rounded-full text-xs font-medium">
            <button
              onClick={() => setTimeFilter('Month')}
              className={`px-3.5 py-1 rounded-full transition-colors ${
                timeFilter === 'Month' ? 'bg-white text-slate-900 shadow-2xs font-semibold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              This Month
            </button>
            <button
              onClick={() => setTimeFilter('Year')}
              className={`px-3.5 py-1 rounded-full transition-colors ${
                timeFilter === 'Year' ? 'bg-white text-slate-900 shadow-2xs font-semibold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              This Year
            </button>
            <button
              onClick={() => setTimeFilter('All')}
              className={`px-3.5 py-1 rounded-full transition-colors ${
                timeFilter === 'All' ? 'bg-white text-slate-900 shadow-2xs font-semibold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All Time
            </button>
          </div>

          {/* Product Filter */}
          <div className="flex items-center p-0.5 bg-slate-100 rounded-full text-xs font-medium">
            <button
              onClick={() => setProductFilter('All')}
              className={`px-3.5 py-1 rounded-full transition-colors ${
                productFilter === 'All' ? 'bg-white text-slate-900 shadow-2xs font-semibold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setProductFilter('Engine')}
              className={`px-3.5 py-1 rounded-full transition-colors ${
                productFilter === 'Engine' ? 'bg-white text-slate-900 shadow-2xs font-semibold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Engine
            </button>
            <button
              onClick={() => setProductFilter('Power Train')}
              className={`px-3.5 py-1 rounded-full transition-colors ${
                productFilter === 'Power Train' ? 'bg-white text-slate-900 shadow-2xs font-semibold' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Power Train
            </button>
          </div>
        </div>
      </div>

      {/* Urgent Warning Banner (Matches Screenshot 19) */}
      {urgentJobs.length > 0 && (
        <div className="bg-[#FFF8E6] border border-[#FDE68A] rounded-2xl p-4 flex items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <div className="w-8 h-8 rounded-lg bg-[#F59E0B] text-white flex items-center justify-center shrink-0">
              <Zap className="w-4 h-4 fill-white" />
            </div>
            <div>
              <h2 className="text-sm font-bold text-slate-900">
                {urgentJobs.length} Urgent Priority Tasks in Performance Gate
              </h2>
              <p className="text-xs text-amber-900/80">
                Immediate testing required to meet delivery SLA.
              </p>
            </div>
          </div>
          <button
            onClick={onNavigateToPerf}
            className="px-4 py-2 bg-[#EA580C] hover:bg-[#C2410C] text-white text-xs font-semibold rounded-lg transition-colors flex items-center gap-1.5 shrink-0"
          >
            <span>Open Queue</span>
            <ChevronRight className="w-3.5 h-3.5" />
          </button>
        </div>
      )}

      {/* 4 Primary KPI Summary Cards (Matches Screenshot 19) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Finish GLT Qty */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Finish GLT Qty</span>
            <span className="text-[11px] font-semibold text-sky-700 bg-sky-50 border border-sky-200/60 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 text-sky-600" />
              <span>Gate 1</span>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {!currentPeriod && timeFilter !== 'All' ? '—' : finishGltCount}
            </span>
            <span className="text-xs text-slate-500">units</span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
            <span>In the loaded orders</span>
          </div>
        </div>

        {/* Card 2: Finish Dyno / Test Bench */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Finish Dyno / Test Bench</span>
            <span className="text-[11px] font-semibold text-emerald-700 bg-emerald-50 border border-emerald-200/60 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <Gauge className="w-3 h-3 text-emerald-600" />
              <span>Gate 2</span>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {!currentPeriod && timeFilter !== 'All' ? '—' : finishPerfCount}
            </span>
            <span className="text-xs text-slate-500">passed</span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
            <span>Passed Final Performance Test</span>
          </div>
        </div>

        {/* Card 3: Leadtime Average */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Leadtime Average</span>
            <span className="text-[11px] font-semibold text-purple-700 bg-purple-50 border border-purple-200/60 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <Clock className="w-3 h-3 text-purple-600" />
              <span>Cycle</span>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {average(leadTimes)}
            </span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
            <span>Receipt to final GOOD · completed orders with confirmed timestamps</span>
          </div>
        </div>

        {/* Card 4: Current Aging */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Current Aging</span>
            <span className="text-[11px] font-semibold text-amber-700 bg-amber-50 border border-amber-200/60 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <Clock className="w-3 h-3 text-amber-600" />
              <span>WIP</span>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {average(ages)}
            </span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-amber-500" />
            <span>{activeWipCount} Units Active in Process</span>
          </div>
        </div>

      </div>

      {/* Split Queues (Matches Screenshot 19) */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        
        {/* Next in GLT Queue */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-sky-500" />
              <h2 className="text-sm font-bold text-slate-900">Next in GLT Queue</h2>
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 rounded-full px-2 py-0.2">
                {gltQueue.length}
              </span>
            </div>
            <button
              onClick={onNavigateToGlt}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-0.5"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {gltQueue.slice(0, 3).map((job, idx) => (
              <div
                key={job.id}
                className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-100/60 transition-colors flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-400 font-mono">
                    #{idx + 1}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs font-mono text-slate-900">{job.joNumber}</span>
                      <span className="text-xs text-slate-600">{job.model}</span>
                      <span className="text-[11px] text-slate-500">{job.group}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Assembler: <span className="font-semibold text-slate-800">{job.assembler}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs font-medium text-slate-700 flex items-center justify-end gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>{calculateAging(job.receivedAt, serverNow).text}</span>
                  </div>
                  <div className="text-[10px] text-slate-400">Waiting in queue</div>
                </div>
              </div>
            ))}

            {gltQueue.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400">
                GLT queue is currently empty.
              </div>
            )}
          </div>
        </div>

        {/* Next in Performance Queue */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs space-y-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500" />
              <h2 className="text-sm font-bold text-slate-900">Next in Performance Queue</h2>
              <span className="text-xs font-semibold text-slate-500 bg-slate-100 rounded-full px-2 py-0.2">
                {perfQueue.length}
              </span>
            </div>
            <button
              onClick={onNavigateToPerf}
              className="text-xs font-semibold text-slate-500 hover:text-slate-900 flex items-center gap-0.5"
            >
              <span>View All</span>
              <ChevronRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="space-y-3">
            {perfQueue.slice(0, 3).map((job, idx) => (
              <div
                key={job.id}
                className="p-3.5 rounded-xl border border-slate-100 bg-slate-50/50 hover:bg-slate-100/60 transition-colors flex items-center justify-between"
              >
                <div className="flex items-center gap-3">
                  <span className="text-xs font-bold text-slate-400 font-mono">
                    #{idx + 1}
                  </span>
                  <div>
                    <div className="flex items-center gap-2">
                      <span className="font-bold text-xs font-mono text-slate-900">{job.joNumber}</span>
                      {job.priority === 'Urgent' && (
                        <span className="text-[10px] font-bold px-1.5 py-0.2 bg-[#F59E0B] text-white rounded flex items-center gap-0.5">
                          <Zap className="w-2.5 h-2.5 fill-white" />
                          <span>Urgent</span>
                        </span>
                      )}
                      <span className="text-xs text-slate-600">{job.model} - {job.componentName}</span>
                      <span className="text-[11px] text-slate-500">{job.group}</span>
                    </div>
                    <div className="text-[11px] text-slate-500 mt-0.5">
                      Line: <span className="font-semibold text-slate-800">{job.assignedStation || 'Unassigned'}</span>
                    </div>
                  </div>
                </div>

                <div className="text-right">
                  <div className="text-xs font-medium text-slate-700 flex items-center justify-end gap-1">
                    <Clock className="w-3 h-3 text-slate-400" />
                    <span>{calculateAging(job.gltGoodAt, serverNow).text}</span>
                  </div>
                  <div className="text-[10px] text-slate-400">GLT Finished</div>
                </div>
              </div>
            ))}

            {perfQueue.length === 0 && (
              <div className="py-8 text-center text-xs text-slate-400">
                Performance queue is currently empty.
              </div>
            )}
          </div>
        </div>

      </div>

    </div>
  );
};
