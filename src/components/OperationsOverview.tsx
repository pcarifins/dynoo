import { ChevronRight, Clock, Gauge, ShieldCheck, Zap } from 'lucide-react';
import type { JobOrder } from '../types';
import { calculateAging } from '../services/db';

export function OperationsOverview({ active, now, finishGltCount, finishPerfCount, lead, aging, onNavigateToPerf, onNavigateToGlt }: {
  active: JobOrder[]; now?: number; finishGltCount: number | string; finishPerfCount: number | string;
  lead: string; aging: string; onNavigateToPerf: () => void; onNavigateToGlt: () => void;
}) {
  const activeWipCount = active.length;
  const urgentJobs = active.filter((job) => job.priority === 'Urgent' && job.status === 'In Performance');
  const waiting = (stage: JobOrder['status']) => active.filter((job) => job.status === stage && !job.activeTest)
    .sort((a, b) => a.queueOrder - b.queueOrder || a.receiveDate.localeCompare(b.receiveDate));
  const gltQueue = waiting('In GLT');
  const perfQueue = waiting('In Performance');
  return <div className="space-y-6">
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
              {finishGltCount}
            </span>
            <span className="text-xs text-slate-500">units</span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
            <span>Selected reporting period</span>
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
              {finishPerfCount}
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
              {lead}
            </span>
            <span className="text-xs text-slate-500"></span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-purple-500" />
            <span>Receipt to final GOOD</span>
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
              {aging}
            </span>
            <span className="text-xs text-slate-500">avg</span>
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
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-all font-bold text-xs font-mono text-slate-900">{job.joNumber}</span>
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
                    <span>{calculateAging(job.receivedAt, now).text}</span>
                  </div>
                  <div className="text-[10px] text-slate-400">Current aging</div>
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
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="break-all font-bold text-xs font-mono text-slate-900">{job.joNumber}</span>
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
                    <span>{calculateAging(job.receivedAt, now).text}</span>
                  </div>
                  <div className="text-[10px] text-slate-400">Current aging</div>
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

  </div>;
}
