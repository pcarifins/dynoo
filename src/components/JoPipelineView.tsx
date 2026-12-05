import React, { useState } from 'react';
import { Search, ArrowUpDown, ChevronUp, ChevronDown, Download } from 'lucide-react';
import { LiveElapsed } from './ProcessTiming';
import { durationBetween, formatDuration } from '../services/leadTime';
import { JobOrder } from '../types';
import { formatFirestoreTimestamp, findJobOrder } from '../services/db';

import { inScope, type OrderScope } from '../services/operationalQueries';
interface JoPipelineViewProps {
  scope: OrderScope;
  allowLookup?: boolean;
  jobOrders: JobOrder[];
  onOpenNewJo?: () => void;
  onSelectHistory: (jo: JobOrder) => void;
  onExecuteGlt: (jo: JobOrder) => void;
  onExecutePerf: (jo: JobOrder) => void;
}

export const JoPipelineView: React.FC<JoPipelineViewProps> = ({
  scope, allowLookup=true, jobOrders,
  onOpenNewJo,
  onSelectHistory,
  onExecuteGlt,
  onExecutePerf,
}) => {
  const [productFilter, setProductFilter] = useState<'All' | 'Engine' | 'Power Train'>('All');
  const [statusFilter, setStatusFilter] = useState<'All' | 'In GLT' | 'In Performance' | 'Done' | 'Retest Review'>('All');
  const [searchQuery, setSearchQuery] = useState('');

  const [lookupError, setLookupError] = useState('');
  const [lookingUp, setLookingUp] = useState(false);

  async function lookup() {
    setLookupError('');
    setLookingUp(true);
    try {
      if (!inScope(searchQuery.trim().toUpperCase(), scope)) throw new Error('That JO number belongs to a different workspace scope.');
      const order = allowLookup ? await findJobOrder(searchQuery) : jobOrders.find(job=>job.id===searchQuery.trim().toUpperCase());
      if (order) onSelectHistory(order);
      else setLookupError('No order has that exact number.');
    } catch (error) {
      setLookupError(error instanceof Error ? error.message : String(error));
    } finally {
      setLookingUp(false);
    }
  }

  // Counters
  const allCount = jobOrders.length;
  const inGltCount = jobOrders.filter((j) => j.status === 'In GLT').length;
  const inPerfCount = jobOrders.filter((j) => j.status === 'In Performance').length;
  const closedCount = jobOrders.filter((j) => j.status === 'Done').length;
  const reviewCount = jobOrders.filter((j) => ['MRI Review', 'Retest Review'].includes(j.status)).length;

  const filteredJobs = jobOrders.filter((jo) => {
    if (productFilter !== 'All' && jo.group !== productFilter) return false;

    if (statusFilter === 'In GLT' && jo.status !== 'In GLT') return false;
    if (statusFilter === 'In Performance' && jo.status !== 'In Performance') return false;
    if (statusFilter === 'Done' && jo.status !== 'Done') return false;
    if (statusFilter === 'Retest Review' && !['MRI Review', 'Retest Review'].includes(jo.status)) return false;

    if (searchQuery.trim()) {
      const q = searchQuery.toLowerCase();
      const matchJo = jo.joNumber.toLowerCase().includes(q);
      const matchModel = jo.model.toLowerCase().includes(q);
      const matchComp = jo.componentName.toLowerCase().includes(q);
      const matchAssembler = jo.assembler.toLowerCase().includes(q);
      if (!matchJo && !matchModel && !matchComp && !matchAssembler) return false;
    }

    return true;
  });

  function downloadVisible(){
    const cell=(value:unknown)=>{let str=String(value??'');if(/^\s*[=+\-@]|^[\t\r\n]/.test(str))str="'"+str;return '"'+str.replace(/"/g,'""')+'"';};
    const header=['JO','Group','Component','Model','Serial number','Customer','Assembler','Status','GLT','Performance','Station','Queue','Priority','Received WITA','Completed WITA','Lead time hours'];
    const rows=filteredJobs.map(j=>[j.joNumber,j.route==='Direct Cylinder'?'Cylinder':j.group,j.componentName,j.model,j.serialNumber,j.customer,j.assembler,j.status,j.gltStatus,j.performanceStatus,j.assignedStationCode,j.queueOrder,j.priority,formatFirestoreTimestamp(j.receivedAt),formatFirestoreTimestamp(j.finalGoodAt),j.receivedAt&&j.finalGoodAt&&j.finalGoodAt.toMillis()>=j.receivedAt.toMillis()?((j.finalGoodAt.toMillis()-j.receivedAt.toMillis())/3600000).toFixed(3):'']);
    const blob=new Blob(['\ufeff'+[header,...rows].map(row=>row.map(cell).join(',')).join('\r\n')],{type:'text/csv;charset=utf-8'});
    const url=URL.createObjectURL(blob);const a=document.createElement('a');a.href=url;a.download='DynoDyn-JO-Pipeline.csv';document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);
  }
  return (
    <div className="space-y-6">
      
      {/* Title & Product Filter Bar (Matches Screenshot 24 and 30) */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Job Order Pipeline
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Real-time stage tracking and actual lead times.
          </p>
        </div>

        {/* Product: All | Engine | Power Train */}
        <div className="flex items-center gap-2">
          <span className="text-xs text-slate-500 font-medium">Product:</span>
          <div className="flex items-center p-0.5 bg-slate-100 rounded-lg text-xs font-semibold">
            <button
              onClick={() => setProductFilter('All')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                productFilter === 'All' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              All
            </button>
            <button
              onClick={() => setProductFilter('Engine')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                productFilter === 'Engine' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Engine
            </button>
            <button
              onClick={() => setProductFilter('Power Train')}
              className={`px-3 py-1.5 rounded-md transition-colors ${
                productFilter === 'Power Train' ? 'bg-white text-slate-900 shadow-2xs' : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Power Train
            </button>
          </div>
        </div>
      </div>

      {/* Filter Tabs & Search Bar Row (Matches Screenshot 24 and 30) */}
      <div className="flex flex-col md:flex-row items-stretch md:items-center justify-between gap-4">
        
        {/* Pills */}
        <div className="flex items-center gap-2 overflow-x-auto pb-1 md:pb-0 text-xs font-medium">
          <button
            onClick={() => setStatusFilter('All')}
            className={`px-3.5 py-1.5 rounded-full whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              statusFilter === 'All'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <span>All Jobs</span>
            <span className="text-[11px] font-semibold opacity-90">{allCount}</span>
          </button>

          <button
            onClick={() => setStatusFilter('In GLT')}
            className={`px-3.5 py-1.5 rounded-full whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              statusFilter === 'In GLT'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <span>In GLT</span>
            <span className="text-[11px] font-semibold opacity-90">{inGltCount}</span>
          </button>

          <button
            onClick={() => setStatusFilter('In Performance')}
            className={`px-3.5 py-1.5 rounded-full whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              statusFilter === 'In Performance'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <span>In Performance</span>
            <span className="text-[11px] font-semibold opacity-90">{inPerfCount}</span>
          </button>

          <button
            onClick={() => setStatusFilter('Done')}
            className={`px-3.5 py-1.5 rounded-full whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              statusFilter === 'Done'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <span>Closed</span>
            <span className="text-[11px] font-semibold opacity-90">{closedCount}</span>
          </button>

          <button
            onClick={() => setStatusFilter('Retest Review')}
            className={`px-3.5 py-1.5 rounded-full whitespace-nowrap transition-colors flex items-center gap-1.5 ${
              statusFilter === 'Retest Review'
                ? 'bg-slate-900 text-white'
                : 'bg-slate-100 text-slate-600 hover:bg-slate-200'
            }`}
          >
            <span>Retest Review</span>
            <span className="text-[11px] font-semibold opacity-90">{reviewCount}</span>
          </button>
        </div>

        {/* Search Input Box */}
        <div className="relative w-full sm:w-72 shrink-0">
          <Search className="w-4 h-4 absolute left-3 top-2.5 text-slate-400" />
          <input
            type="text"
            placeholder="Filter by JO, assembler, model..."
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-2xs"
          />
        </div>

      </div>

      <div className="flex flex-wrap items-center gap-3 text-sm">
        <button type="button" onClick={downloadVisible} disabled={!filteredJobs.length} className="flex items-center gap-2 rounded-md border px-3 py-2 font-semibold disabled:opacity-50"><Download className="h-4 w-4"/>Download CSV ({filteredJobs.length})</button><span className="text-xs text-slate-500">Visible filtered rows only · current workspace scope</span>
        {onOpenNewJo && <button type="button" onClick={onOpenNewJo}
          className="rounded-md bg-slate-900 px-3 py-2 font-semibold text-white">Receive New JO</button>}
        <button type="button" className="underline disabled:opacity-50" disabled={!searchQuery.trim() || lookingUp} onClick={lookup}>
          {lookingUp ? 'Looking up…' : 'Look up exact JO number in Firestore'}
        </button>
        {lookupError && <p role="alert" className="mt-1 text-red-700">{lookupError}</p>}
      </div>

      {/* Pipeline Table (Matches Screenshot 24 and 30 exactly) */}
      <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200/90 text-[11px] font-semibold text-slate-500">
                <th className="py-3.5 px-4 font-normal">
                  <div className="flex items-center gap-1">
                    <span>Job Order</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
                <th className="py-3.5 px-3 font-normal">
                  <div className="flex items-center gap-1">
                    <span>Group</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
                <th className="py-3.5 px-4 font-normal">
                  <div className="flex items-center gap-1">
                    <span>Model</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
                <th className="py-3.5 px-3 font-normal">
                  <div className="flex items-center gap-1">
                    <span>Status</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
                <th className="py-3.5 px-3 text-center font-normal">
                  <div className="flex items-center justify-center gap-1">
                    <span>GLT NG</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
                <th className="py-3.5 px-3 text-center font-normal">
                  <div className="flex items-center justify-center gap-1">
                    <span>Performance NG</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
                <th className="py-3.5 px-3 font-normal">
                  <div className="flex items-center gap-1">
                    <span>Assembler</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
                <th className="py-3.5 px-3 font-normal">
                  <div className="flex items-center gap-1">
                    <span>Assembly Date</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
                <th className="py-3.5 px-3 font-normal">
                  <div className="flex items-center gap-1">
                    <span>Receive Date</span>
                    <span className="text-slate-400 text-[10px]">⌵</span>
                  </div>
                </th>
                <th className="py-3.5 px-4 text-right font-normal">
                  <div className="flex items-center justify-end gap-1">
                    <span>Lead Time / Aging</span>
                    <span className="text-slate-400 text-[10px]">⇅</span>
                  </div>
                </th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {filteredJobs.map((jo) => {
                const hasMriA = jo.gltStatus === 'NG';
                const hasMriB = jo.performanceStatus === 'NG';
                const hasUrgentDot = jo.priority === 'Urgent';

                return (
                  <tr 
                    key={jo.id} 
                    onClick={() => {
                      if (jo.status === 'In GLT') onExecuteGlt(jo);
                      else if (jo.status === 'In Performance') onExecutePerf(jo);
                      else onSelectHistory(jo);
                    }}
                    className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                  >
                    
                    {/* Job Order (with optional orange dot like Screenshot 24) */}
                    <td className="py-3.5 px-4 font-bold text-slate-900 font-mono">
                      <div className="flex items-center gap-1.5">
                        <button type="button" className="underline underline-offset-2"
                          onClick={(event) => { event.stopPropagation(); onSelectHistory(jo); }}>
                          {jo.joNumber}
                        </button>
                        {hasUrgentDot && (
                          <span className="w-2 h-2 rounded-full bg-amber-500 inline-block" />
                        )}
                      </div>
                    </td>

                    {/* Group */}
                    <td className="py-3.5 px-3 text-slate-800">
                      {jo.group}
                    </td>

                    {/* Model */}
                    <td className="py-3.5 px-4">
                      <span className="font-bold text-slate-900">{jo.model} </span>
                      <span className="text-slate-500 font-normal">{jo.componentName}</span>
                    </td>

                    {/* Status */}
                    <td className="py-3.5 px-3">
                      {jo.status === 'In GLT' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-blue-50 text-blue-600 border border-blue-200/60">
                          <span className="w-1.5 h-1.5 rounded-full bg-blue-600" />
                          <span>In GLT</span>
                        </span>
                      )}
                      {jo.status === 'In Performance' && (
                        <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-medium bg-indigo-50 text-indigo-600 border border-indigo-200/60">
                          <span className="w-1.5 h-1.5 rounded-full bg-indigo-600" />
                          <span>In Performance</span>
                        </span>
                      )}
                      {jo.status === 'Done' && (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-emerald-50 text-emerald-600 border border-emerald-200/60">
                          <span>✓</span>
                          <span>Done</span>
                        </span>
                      )}
                      {['MRI Review', 'Retest Review'].includes(jo.status) && (
                        <span className="inline-flex items-center gap-1 px-3 py-1 rounded-full text-xs font-medium bg-amber-50 text-amber-700 border border-amber-200/60">
                          <span>!</span>
                          <span>Retest Review</span>
                        </span>
                      )}
                    </td>

                    {/* MRI-A */}
                    <td className="py-3.5 px-3 text-center text-slate-400">
                      {hasMriA ? <span className="text-red-600 font-bold">Yes</span> : 'No'}
                    </td>

                    {/* MRI-B */}
                    <td className="py-3.5 px-3 text-center text-slate-400">
                      {hasMriB ? <span className="text-red-600 font-bold">Yes</span> : 'No'}
                    </td>

                    {/* Assembler */}
                    <td className="py-3.5 px-3 text-slate-800 font-medium">
                      {jo.assembler}
                    </td>

                    {/* Assembly Date */}
                    <td className="py-3.5 px-3 text-slate-700">
                      {formatFirestoreTimestamp(jo.assemblyDate)}
                    </td>

                    {/* Receive Date */}
                    <td className="py-3.5 px-3 text-slate-700">
                      {formatFirestoreTimestamp(jo.receiveDate)}
                    </td>

                    {/* GLT Leadtime */}
                    <td className="py-3.5 px-4 text-right text-slate-700 font-medium font-mono">
                      <div>{jo.status === 'Done'
                        ? formatDuration(durationBetween(jo.receivedAt, jo.finalGoodAt))
                        : <LiveElapsed since={jo.receivedAt} pending={jo.pendingTiming} />}</div>
                      {jo.activeTest && <div className="text-xs text-slate-500">{jo.activeTest.testType} · <LiveElapsed since={jo.activeTest.startedAt} pending={jo.pendingTiming} /></div>}
                    </td>

                  </tr>
                );
              })}

              {filteredJobs.length === 0 && (
                <tr>
                  <td colSpan={10} className="py-12 text-center text-xs text-slate-400">
                    No Job Orders matching filters.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </div>

    </div>
  );
};
