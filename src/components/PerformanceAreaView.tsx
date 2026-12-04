import React, { useState } from 'react';
import { 
  Clock, 
  AlertCircle, 
  Check, 
  X, 
  ChevronDown, 
  AlertTriangle,
  Play
} from 'lucide-react';
import { JobOrder, Workstation, ChecksheetTemplate, TestMeasurementRecord } from '../types';
import { calculateAging, formatFirestoreTimestamp, submitPerformanceTest } from '../services/db';

import { ProcessControls, canFinishRun, useServerNow } from './ProcessTiming';

interface PerformanceAreaViewProps {
  uid: string;
  jobOrders: JobOrder[];
  workstations: Workstation[];
  templates: ChecksheetTemplate[];
  currentStation: Workstation;
  canSubmit: boolean;
  hideQueue?: boolean;
  selectedJoForPerf: JobOrder | null;
  onSelectJoForPerf: (jo: JobOrder | null) => void;
}

export const PerformanceAreaView: React.FC<PerformanceAreaViewProps> = ({
  uid,
  jobOrders,
  workstations,
  templates,
  currentStation,
  canSubmit,
  hideQueue = false,
  selectedJoForPerf,
  onSelectJoForPerf,
}) => {
  const serverNow = useServerNow();
  const testStations = workstations.filter(
    (w) => w.category === 'Engine Dynamometer Bays' || w.category === 'Power Train & Bench Stations'
  );

  const initialStation = testStations.find((s) => s.code === currentStation.code) || testStations[0];
  const [selectedStationCode, setSelectedStationCode] = useState<string>(initialStation?.code || 'D1');
  const activeStation = testStations.find((s) => s.code === selectedStationCode) || testStations[0];

  // Checksheet execution state
  const [measurements, setMeasurements] = useState<Record<string, { value: string; result: 'GOOD' | 'NG' | 'NA' }>>({});
  const [decision, setDecision] = useState<'GOOD' | 'NG' | null>(null);
  const [notes, setNotes] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState('');

  // Filter jobs for this specific test station (Prioritize Urgent to match Screenshot 4)
  const assignedJobs = jobOrders
    .filter((j) => j.status === 'In Performance' && j.assignedStationCode === activeStation?.code)
    .sort((a, b) => {
      if (a.priority === 'Urgent' && b.priority !== 'Urgent') return -1;
      if (b.priority === 'Urgent' && a.priority !== 'Urgent') return 1;
      return a.queueOrder - b.queueOrder;
    });

  const totalAssignedWaiting = assignedJobs.length;
  const unassignedQueueCount = jobOrders.filter((j) => j.status === 'In Performance' && !j.assignedStationCode).length;
  const stationMriCount = jobOrders.filter((j) => j.assignedStationCode === activeStation?.code && j.performanceStatus === 'NG').length;

  function getTemplateForJo(job: JobOrder) {
    const normalize = (value: string) => value.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const name = normalize(job.componentName);
    return templates.find((template) => template.group === job.group &&
      (name.includes(normalize(template.categoryKey)) || normalize(template.title).includes(name)));
  }

  function handleOpenChecksheet(job: JobOrder) {
    setMeasurements({});
    setDecision(null);
    setNotes('');
    setError('');
    onSelectJoForPerf(job);
  }

  function handleValueChange(itemId: string, rawValue: string, min?: number, max?: number) {
    const numeric = Number(rawValue);
    const failed = (min !== undefined && numeric < min) || (max !== undefined && numeric > max);
    const result = !rawValue.trim() ? 'NA' : failed ? 'NG' : 'GOOD';
    setMeasurements((previous) => ({ ...previous, [itemId]: { value: rawValue, result } }));
    if (failed) setDecision('NG');
  }

  const currentTmpl = selectedJoForPerf ? getTemplateForJo(selectedJoForPerf) : undefined;
  const items = currentTmpl?.sections.flatMap((section) => section.items) ?? [];
  const required = items.filter((item) => item.required);
  const anyFailed = Object.values(measurements).some((measurement) => measurement.result === 'NG');
  const totalItemsCount = items.length;
  const filledItemsCount = Object.values(measurements).filter((measurement) => measurement.result !== 'NA').length;
  const isFormComplete = !!currentTmpl && filledItemsCount > 0 &&
    required.every((item) => !!measurements[item.id]?.value.trim()) && decision !== null &&
    (!anyFailed || decision === 'NG') && (decision !== 'NG' || anyFailed || !!notes.trim());

  const liveOrder = jobOrders.find((job) => job.id === selectedJoForPerf?.id);
  const canFinish = !!selectedJoForPerf && canFinishRun(selectedJoForPerf, liveOrder, uid, activeStation?.code ?? '', 'Performance');

  async function handleSubmitChecksheet(event: React.FormEvent) {
    event.preventDefault();
    if (!canFinish || !liveOrder) return;
    if (!canSubmit || !selectedJoForPerf || !activeStation || !currentTmpl || !decision || !isFormComplete) return;
    setError('');
    setIsSubmitting(true);
    try {
      const formatted: Record<string, TestMeasurementRecord> = {};
      for (const item of items) {
        const measurement = measurements[item.id];
        if (!measurement || measurement.result === 'NA') continue;
        formatted[item.id] = {
          value: item.type === 'number' ? Number(measurement.value) : measurement.value.trim(),
          result: measurement.result,
          ...(item.min === undefined ? {} : { min: item.min }),
          ...(item.max === undefined ? {} : { max: item.max }),
          ...(item.unit ? { unit: item.unit } : {}),
        };
      }
      await submitPerformanceTest({
        joId: selectedJoForPerf.id, workflowVersion: liveOrder.workflowVersion ?? 0,
        stationCode: activeStation.code, measurements: formatted, overallResult: decision, notes,
        templateId: currentTmpl.id, templateVersion: currentTmpl.version,
      });
      onSelectJoForPerf(null);
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : String(cause));
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <div className="space-y-6">
      
      {!hideQueue && <>
      {/* Title & Station Selector */}
      <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Performance Test Area
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            Eksekusi checksheet performa untuk Job Order yang dialokasikan ke Line Anda.
          </p>
        </div>

        {/* Line Switcher */}
        {!canSubmit && <div className="flex items-center gap-1.5 overflow-x-auto p-1 bg-slate-100 rounded-lg text-xs font-semibold">
          {testStations.map((station) => (
            <button
              key={station.id}
              onClick={() => { setSelectedStationCode(station.code); onSelectJoForPerf(null); }}
              className={`px-3 py-1.5 rounded-md transition-colors whitespace-nowrap ${
                selectedStationCode === station.code
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              {station.name}
            </button>
          ))}
        </div>}
      </div>

      {/* 4 KPI Cards (Matches Screenshot 29 and Screenshot 4) */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        
        {/* Card 1: Incoming Queue */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Incoming Queue</span>
            <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-500" />
              <span>Waiting</span>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {unassignedQueueCount}
            </span>
            <span className="text-xs text-slate-500">units</span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
            <span>Unassigned to lines</span>
          </div>
        </div>

        {/* Card 2: Assigned to Me */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Assigned to Me</span>
            <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-500" />
              <span>Active</span>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              {totalAssignedWaiting}
            </span>
            <span className="text-xs text-slate-500">units waiting</span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
            <span>Ready for checksheet</span>
          </div>
        </div>

        {/* Card 3: Leadtime Perf (Avg) */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Leadtime Perf (Avg)</span>
            <span className="text-[11px] font-semibold text-slate-700 bg-slate-100 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <Clock className="w-3 h-3 text-slate-500" />
              <span>Wait → Test</span>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-slate-900 tabular-nums">
              2h 51m
            </span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-slate-900" />
            <span>SLA: 4 hours</span>
          </div>
        </div>

        {/* Card 4: Retest review */}
        <div className="bg-white rounded-2xl border border-slate-200/80 p-5 shadow-2xs">
          <div className="flex items-center justify-between text-xs text-slate-500 font-medium">
            <span>Retest review</span>
            <span className="text-[11px] font-semibold text-red-600 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-full flex items-center gap-1">
              <AlertCircle className="w-3 h-3 text-red-600" />
              <span>Defects</span>
            </span>
          </div>
          <div className="mt-4 flex items-baseline gap-1.5">
            <span className="text-3xl font-extrabold text-red-600 tabular-nums">
              {stationMriCount}
            </span>
            <span className="text-xs text-slate-500">issues logged</span>
          </div>
          <div className="mt-3 text-xs text-slate-500 flex items-center gap-2">
            <span className="w-1.5 h-1.5 rounded-full bg-red-600" />
            <span>Flagged in October 2026</span>
          </div>
        </div>

      </div>

      {/* Workbench Header & Table (Matches Screenshot 29 and Screenshot 4) */}
      <div className="space-y-3">
        <div>
          <h2 className="text-base font-bold text-slate-900">
            My Workbench - {activeStation.name} ({assignedJobs.length} units)
          </h2>
          <p className="text-xs text-slate-500 mt-0.5">
            Sistem menyajikan urutan prioritas sesuai instruksi Supervisor. Mulai pengujian dan isi checksheet pada unit di urutan teratas.
          </p>
        </div>

        <div className="bg-white rounded-2xl border border-slate-200/80 overflow-hidden shadow-2xs">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-200/90 text-[11px] font-semibold text-slate-500">
                  <th className="py-3.5 px-4 font-normal">Urutan</th>
                  <th className="py-3.5 px-4 font-normal">Line / Test Bench</th>
                  <th className="py-3.5 px-4 font-normal">Job Order</th>
                  <th className="py-3.5 px-4 font-normal">Model & Component</th>
                  <th className="py-3.5 px-4 font-normal">Assembler</th>
                  <th className="py-3.5 px-4 font-normal">Time In (GLT Out)</th>
                  <th className="py-3.5 px-4 font-normal">Aging Status</th>
                  <th className="py-3.5 px-4 font-normal text-center">Performance NG</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {assignedJobs.map((job) => {
                  const aging = calculateAging(job.gltGoodAt, serverNow);

                  return (
                    <tr 
                      key={job.id} 
                      onClick={() => { if (canSubmit && activeStation?.status !== 'Maintenance') handleOpenChecksheet(job); }}
                      className="hover:bg-slate-50/80 cursor-pointer transition-colors"
                    >
                      {/* Urutan */}
                      <td className="py-3.5 px-4 font-bold text-slate-700">
                        #{job.queueOrder}
                      </td>

                      {/* Line / Test Bench */}
                      <td className="py-3.5 px-4">
                        <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full text-xs font-medium bg-emerald-50 text-emerald-800 border border-emerald-200">
                          <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                          <span>{activeStation.name}</span>
                        </span>
                      </td>

                      {/* Job Order */}
                      <td className="py-3.5 px-4 font-mono font-bold text-slate-900">
                        <div className="flex items-center gap-2">
                          <span>{job.joNumber}</span>
                          {job.priority === 'Urgent' && (
                            <span className="px-2 py-0.5 text-[10px] font-bold bg-amber-500 text-white rounded-md">
                              Urgent
                            </span>
                          )}
                        </div>
                      </td>

                      {/* Model & Component */}
                      <td className="py-3.5 px-4">
                        <div className="font-bold text-slate-900">{job.componentName}</div>
                        <div className="text-[11px] text-slate-500">{job.model}</div>
                      </td>

                      {/* Assembler */}
                      <td className="py-3.5 px-4 text-slate-800 font-medium">
                        {job.assembler}
                      </td>

                      {/* Time In */}
                      <td className="py-3.5 px-4 text-slate-800">
                        {formatFirestoreTimestamp(job.gltFinishDate || job.receiveDate)}
                      </td>

                      {/* Aging Status */}
                      <td className="py-3.5 px-4">
                        <div className="flex items-center gap-2">
                          <span className={`font-medium flex items-center gap-1 ${
                            aging.isOverdue ? 'text-red-600' : 'text-slate-800'
                          }`}>
                            <Clock className="w-3.5 h-3.5" />
                            <span>{aging.text}</span>
                          </span>

                          {aging.isOverdue ? (
                            <span className="text-[11px] font-medium text-red-600 bg-red-50 border border-red-200 rounded-full px-2 py-0.2 flex items-center gap-1">
                              <AlertCircle className="w-3 h-3 text-red-600" />
                              <span>Overdue</span>
                            </span>
                          ) : (
                            <span className="text-[11px] font-medium text-emerald-700 bg-emerald-50 border border-emerald-200 rounded-full px-2 py-0.2 flex items-center gap-1">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              <span>On Time</span>
                            </span>
                          )}
                        </div>
                      </td>

                      {/* MRI-B */}
                      <td className="py-3.5 px-4 text-center text-slate-400">
                        {job.performanceStatus === 'NG' ? (
                          <span className="text-red-600 font-bold">Yes</span>
                        ) : 'No'}
                      </td>
                    </tr>
                  );
                })}

                {assignedJobs.length === 0 && (
                  <tr>
                    <td colSpan={8} className="py-12 text-center text-xs text-slate-400">
                      No Job Orders currently queued on {activeStation.name}.
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>
      </div>

      </>}
      {/* Performance Test Checksheet Modal (Matches Screenshot 2) */}
      {selectedJoForPerf && !currentTmpl && (
        <div role="alert" className="rounded-lg border border-red-200 bg-white p-4 text-sm text-red-800">
          There is no matching saved checksheet template for {selectedJoForPerf.componentName}.
          <button type="button" className="ml-3 underline" onClick={() => onSelectJoForPerf(null)}>Dismiss</button>
        </div>
      )}
      {canSubmit && selectedJoForPerf && currentTmpl && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-2xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            
            {/* Modal Header */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="bg-slate-100 px-2.5 py-1 text-xs font-mono font-bold text-slate-900 rounded-md">
                  {selectedJoForPerf.joNumber}
                </span>
                <span className="text-xs text-slate-700">
                  {selectedJoForPerf.group} • {selectedJoForPerf.model} • Assembler: <strong className="text-slate-900 font-bold">{selectedJoForPerf.assembler}</strong>
                </span>
              </div>

              <div className="flex items-center gap-3">
                <div className="flex items-center gap-1 bg-slate-100 text-slate-700 px-3 py-1 text-xs font-semibold rounded-md border border-slate-200">
                  <span>Dynotest</span>
                </div>
                <button
                  onClick={() => onSelectJoForPerf(null)}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmitChecksheet} className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
              <ProcessControls selected={selectedJoForPerf} current={liveOrder} station={activeStation?.code ?? ''} uid={uid} type="Performance" />
              
              {/* Dynamic Checksheet Sections */}
              {currentTmpl.sections.map((sec, sIdx) => (
                <div key={sec.name} className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs space-y-4">
                  <div className="flex items-center justify-between pb-3 border-b border-slate-100">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 text-xs flex items-center justify-center font-bold">
                        {sIdx + 1}
                      </span>
                      <span>{sec.name}</span>
                    </div>
                    <span className="text-xs text-slate-400">{sec.items.length} checks</span>
                  </div>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                    {sec.items.map((item) => {
                      const curVal = measurements[item.id]?.value || '';

                      return (
                        <div
                          key={item.id}
                          className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/40 flex items-center justify-between gap-4"
                        >
                          <div>
                            <div className="text-xs font-bold text-slate-900">
                              {item.label} {item.required && <span className="text-red-500">*</span>}
                            </div>
                            <div className="text-[11px] text-slate-500 mt-0.5">
                              {item.standardText || `Std: ${item.min || 0} - ${item.max || 0} ${item.unit || ''}`}
                            </div>
                          </div>

                          <div className="relative w-36 shrink-0">
                            <input
                              type={item.type === 'number' ? 'number' : 'text'}
                              step="any"
                              value={curVal}
                              onChange={(e) => handleValueChange(item.id, e.target.value, item.min, item.max)}
                              placeholder={item.unit ? `(${item.unit})` : ''}
                              className="w-full pl-3 pr-10 py-2 text-xs bg-white border border-slate-200 rounded-lg focus:outline-none focus:ring-2 focus:ring-slate-900 font-medium"
                            />
                            {item.unit && (
                              <span className="absolute right-3 top-2 text-[11px] text-slate-400 font-mono pointer-events-none">
                                {item.unit}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              ))}

              {/* Konfirmasi Kelayakan Produk (Matches Screenshot 31) */}
              <div className="space-y-2">
                <div>
                  <h3 className="text-xs font-bold text-slate-900">
                    Konfirmasi Kelayakan Produk *
                  </h3>
                  <p className="text-xs text-slate-500 mt-0.5">
                    Nyatakan hasil akhir evaluasi teknis produk ini:
                  </p>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Good Option */}
                  <button
                    type="button"
                    onClick={() => setDecision('GOOD')}
                    disabled={anyFailed}
                    className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 ${
                      decision === 'GOOD'
                        ? 'bg-emerald-50/60 border-emerald-500 ring-2 ring-emerald-500/20'
                        : 'bg-white border-slate-200/90 hover:bg-slate-50'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      decision === 'GOOD' ? 'bg-emerald-600 text-white' : 'border border-slate-300'
                    }`}>
                      {decision === 'GOOD' && <Check className="w-3 h-3 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Dinyatakan Good (Lolos)
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Memenuhi kriteria kelayakan operasional
                      </div>
                    </div>
                  </button>

                  {/* Not Good Option (Matches Screenshot 2) */}
                  <button
                    type="button"
                    onClick={() => setDecision('NG')}
                    className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 ${
                      decision === 'NG'
                        ? 'bg-amber-50/60 border-amber-500 ring-2 ring-amber-500/20'
                        : 'bg-white border-slate-200/90 hover:bg-slate-50'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      decision === 'NG' ? 'bg-amber-600 text-white' : 'border border-slate-300'
                    }`}>
                      <AlertTriangle className={`w-3.5 h-3.5 ${decision === 'NG' ? 'text-white' : 'text-slate-400'}`} />
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Dinyatakan Not Good (Perlu otorisasi retest)
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Terdapat defect/anomali yang memerlukan penanganan
                      </div>
                    </div>
                  </button>

                </div>
              </div>

              <label className="block text-sm font-medium">
                Test notes {decision === 'NG' && !anyFailed ? '(required for this NG decision)' : ''}
                <textarea className="mt-1 block w-full rounded-lg border border-slate-300 p-2" value={notes}
                  maxLength={4000} onChange={(event) => setNotes(event.target.value)} />
              </label>
              {error && <p role="alert" className="text-sm text-red-700">{error}</p>}

              {/* Modal Footer Controls (Matches Screenshot 2) */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-600 font-medium">
                    {filledItemsCount}/{totalItemsCount} Terisi
                  </span>
                  <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-slate-900 transition-all duration-300"
                      style={{ width: `${totalItemsCount > 0 ? (filledItemsCount / totalItemsCount) * 100 : 0}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectJoForPerf(null)}
                    disabled={isSubmitting}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors cursor-pointer"
                  >
                    Batal
                  </button>

                  <button
                    type="submit"
                    disabled={!canFinish || isSubmitting || !isFormComplete}
                    className={`px-5 py-2 text-xs font-semibold rounded-lg transition-colors shadow-2xs flex items-center gap-1.5 ${
                      isFormComplete && !isSubmitting
                        ? 'bg-neutral-800 hover:bg-neutral-900 text-white cursor-pointer'
                        : 'bg-neutral-500 text-white/80 cursor-not-allowed'
                    }`}
                  >
                    <Check className="w-3.5 h-3.5 stroke-[2.5]" />
                    <span>{isSubmitting ? 'Submitting...' : 'Submit Checksheet'}</span>
                  </button>
                </div>
              </div>

            </form>

          </div>
        </div>
      )}

    </div>
  );
};
