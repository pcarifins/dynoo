import React, { useState } from 'react';
import { 
  AlertTriangle, 
  CheckCircle2, 
  Wrench, 
  Clock, 
  RotateCcw, 
  FileText, 
  ChevronRight,
  UserCheck,
  Check
} from 'lucide-react';
import { MriRecord, JobOrder } from '../types';
import { resolveMriRecord, formatFirestoreTimestamp } from '../services/db';

interface MriDefectViewProps {
  mriRecords: MriRecord[];
  jobOrders: JobOrder[];
  supervisorName: string;
}

export const MriDefectView: React.FC<MriDefectViewProps> = ({
  mriRecords,
  jobOrders,
  supervisorName,
}) => {
  const [activeTab, setActiveTab] = useState<'ALL' | 'MRI-A' | 'MRI-B'>('ALL');
  const [selectedMri, setSelectedMri] = useState<MriRecord | null>(null);
  const [correctiveAction, setCorrectiveAction] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);

  const filteredRecords = mriRecords.filter((rec) => {
    if (activeTab === 'MRI-A' && rec.mriType !== 'MRI-A') return false;
    if (activeTab === 'MRI-B' && rec.mriType !== 'MRI-B') return false;
    return true;
  });

  const mriACount = mriRecords.filter((r) => r.mriType === 'MRI-A' && r.status !== 'Resolved').length;
  const mriBCount = mriRecords.filter((r) => r.mriType === 'MRI-B' && r.status !== 'Resolved').length;

  const handleOpenResolutionModal = (rec: MriRecord) => {
    setSelectedMri(rec);
    setCorrectiveAction(rec.correctiveAction || '');
  };

  const handleResolveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedMri) return;

    setIsSubmitting(true);
    try {
      await resolveMriRecord({
        mriId: selectedMri.id,
        joId: selectedMri.joId,
        correctiveAction,
        supervisor: supervisorName || 'QC Supervisor',
        retestGate: selectedMri.mriType === 'MRI-A' ? 'GLT' : 'Performance',
      });

      setSelectedMri(null);
    } catch (err) {
      alert(`Error resolving MRI record: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              Material Review Item (MRI) & Defect Governance
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 bg-red-100 text-red-800 rounded">
              QC Escalation
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Penanganan anomali teknis, investigasi akar masalah, tindakan korektif & otorisasi retest.
          </p>
        </div>

        {/* Tab switcher */}
        <div className="flex items-center p-1 bg-slate-100 rounded-lg text-xs font-semibold">
          <button
            onClick={() => setActiveTab('ALL')}
            className={`px-3 py-1.5 rounded transition-colors ${
              activeTab === 'ALL' ? 'bg-slate-900 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Defects ({mriRecords.length})
          </button>
          <button
            onClick={() => setActiveTab('MRI-A')}
            className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 ${
              activeTab === 'MRI-A' ? 'bg-blue-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>MRI-A (GLT)</span>
            {mriACount > 0 && <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.2 rounded-full">{mriACount}</span>}
          </button>
          <button
            onClick={() => setActiveTab('MRI-B')}
            className={`px-3 py-1.5 rounded transition-colors flex items-center gap-1.5 ${
              activeTab === 'MRI-B' ? 'bg-indigo-600 text-white' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <span>MRI-B (Performance)</span>
            {mriBCount > 0 && <span className="bg-red-500 text-white text-[10px] px-1.5 py-0.2 rounded-full">{mriBCount}</span>}
          </button>
        </div>
      </div>

      {/* Defect Cards List */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
        {filteredRecords.map((record) => {
          const isResolved = record.status === 'Resolved';

          return (
            <div
              key={record.id}
              className={`rounded-xl border transition-all flex flex-col justify-between overflow-hidden shadow-2xs ${
                isResolved
                  ? 'bg-slate-50/50 border-slate-200 opacity-80'
                  : 'bg-white border-red-200 hover:border-red-300'
              }`}
            >
              <div className="p-5">
                <div className="flex items-start justify-between gap-2 mb-2">
                  <div className="flex items-center gap-2">
                    <span className={`px-2 py-0.5 rounded text-[11px] font-bold font-mono ${
                      record.mriType === 'MRI-A'
                        ? 'bg-blue-100 text-blue-800 border border-blue-200'
                        : 'bg-purple-100 text-purple-800 border border-purple-200'
                    }`}>
                      {record.mriType}
                    </span>
                    <span className="font-mono font-bold text-xs text-slate-900">
                      {record.joNumber}
                    </span>
                  </div>

                  <span className={`px-2 py-0.5 rounded-full text-[10px] font-bold ${
                    isResolved ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-800'
                  }`}>
                    {record.status}
                  </span>
                </div>

                <div className="text-xs font-semibold text-slate-800 mb-1">
                  {record.model} · {record.componentName}
                </div>

                <div className="text-xs text-slate-500 mb-3">
                  Reported by: <span className="font-medium text-slate-700">{record.pic}</span> · {formatFirestoreTimestamp(record.createdAt)}
                </div>

                {/* Failed Parameters */}
                <div className="space-y-1 mb-3">
                  <span className="text-[11px] font-bold text-red-700 uppercase tracking-wide">
                    Parameter Anomaly:
                  </span>
                  <div className="flex flex-wrap gap-1">
                    {record.failedParameters.map((p, i) => (
                      <span key={i} className="text-[11px] bg-red-50 text-red-700 border border-red-200 px-2 py-0.5 rounded font-mono">
                        {p}
                      </span>
                    ))}
                  </div>
                </div>

                {/* Findings */}
                <div className="text-xs text-slate-600 bg-slate-50 p-3 rounded-lg border border-slate-100 mb-3">
                  <strong className="text-slate-800">Temuan Awal:</strong> {record.findings}
                </div>

                {/* Corrective Action if resolved */}
                {record.correctiveAction && (
                  <div className="text-xs text-emerald-800 bg-emerald-50/70 p-3 rounded-lg border border-emerald-200">
                    <strong>Tindakan Korektif:</strong> {record.correctiveAction}
                    {record.approvedBy && (
                      <div className="text-[10px] text-emerald-600 mt-1">
                        Disetujui oleh: {record.approvedBy}
                      </div>
                    )}
                  </div>
                )}
              </div>

              {/* Action Button */}
              <div className="p-4 bg-slate-50 border-t border-slate-100">
                {!isResolved ? (
                  <button
                    onClick={() => handleOpenResolutionModal(record)}
                    className="w-full py-2 px-3 bg-red-600 hover:bg-red-700 text-white font-bold text-xs rounded-lg transition-colors flex items-center justify-center gap-1.5 shadow-2xs"
                  >
                    <Wrench className="w-4 h-4" />
                    <span>Investigasi & Otorisasi Retest</span>
                  </button>
                ) : (
                  <div className="text-xs text-emerald-700 font-semibold flex items-center justify-center gap-1">
                    <CheckCircle2 className="w-4 h-4" />
                    <span>Corrective Action Completed & Retested</span>
                  </div>
                )}
              </div>

            </div>
          );
        })}

        {filteredRecords.length === 0 && (
          <div className="col-span-full bg-white p-12 text-center rounded-xl border border-dashed border-slate-300">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-900">Zero Open MRI Defects</h3>
            <p className="text-xs text-slate-500 mt-1">
              No anomalies reported in this scope. All components compliant with engineering specifications.
            </p>
          </div>
        )}
      </div>

      {/* Corrective Action Resolution Modal */}
      {selectedMri && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4 overflow-y-auto">
          <div className="bg-white rounded-xl shadow-2xl max-w-xl w-full border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            
            <div className="bg-slate-900 text-white px-5 py-4 flex items-center justify-between border-b border-slate-800">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-amber-400" />
                <h3 className="text-sm font-bold text-white">
                  Investigasi & Corrective Action #{selectedMri.joNumber}
                </h3>
              </div>
              <button
                onClick={() => setSelectedMri(null)}
                className="text-slate-400 hover:text-white"
              >
                ✕
              </button>
            </div>

            <form onSubmit={handleResolveSubmit} className="p-6 space-y-4">
              
              <div className="p-3 bg-red-50 border border-red-200 rounded-lg text-xs space-y-1">
                <div className="font-bold text-red-900">
                  {selectedMri.componentName} ({selectedMri.model}) — {selectedMri.mriType}
                </div>
                <div className="text-red-700">
                  Failed parameter: <strong>{selectedMri.failedParameters.join(', ')}</strong>
                </div>
                <div className="text-red-600">
                  Temuan tester: {selectedMri.findings}
                </div>
              </div>

              <div>
                <label className="block text-xs font-bold text-slate-900 mb-1">
                  Tindakan Korektif / Perbaikan Komponen (Corrective Action) *
                </label>
                <textarea
                  required
                  rows={4}
                  value={correctiveAction}
                  onChange={(e) => setCorrectiveAction(e.target.value)}
                  placeholder="Contoh: Re-torque clamping bolt ke 45 Nm, ganti copper gasket baru, flush oil manifold saluran bahan bakar..."
                  className="w-full p-3 text-xs bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
                />
              </div>

              <div className="text-xs text-slate-500 bg-slate-50 p-3 rounded-lg border border-slate-200">
                Persetujuan ini akan secara otomatis:
                <ul className="list-disc pl-4 mt-1 space-y-0.5">
                  <li>Mencatat tindakan perbaikan ke audit history permanen.</li>
                  <li>Membuka blokir Job Order untuk <strong>Retest (Attempt #2)</strong> di {selectedMri.mriType === 'MRI-A' ? 'GLT Gate' : 'Performance Test Bay'}.</li>
                  <li>Mempertahankan riwayat pengujian pertama tanpa menimpa data awal.</li>
                </ul>
              </div>

              <div className="flex items-center justify-end gap-2 pt-2 border-t border-slate-100">
                <button
                  type="button"
                  onClick={() => setSelectedMri(null)}
                  disabled={isSubmitting}
                  className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 rounded-lg"
                >
                  Batal
                </button>
                <button
                  type="submit"
                  disabled={isSubmitting}
                  className="px-5 py-2 text-xs font-bold bg-[#0F2744] hover:bg-slate-800 text-amber-400 rounded-lg transition-colors flex items-center gap-1.5 shadow-xs disabled:opacity-50"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{isSubmitting ? 'Menyimpan...' : 'Otorisasi Retest'}</span>
                </button>
              </div>

            </form>

          </div>
        </div>
      )}

    </div>
  );
};
