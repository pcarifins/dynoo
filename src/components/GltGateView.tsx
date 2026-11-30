import React, { useState } from 'react';
import { 
  Plus, 
  AlertCircle, 
  Clock, 
  X, 
  Check, 
  Camera, 
  CheckCircle2,
  AlertTriangle
} from 'lucide-react';
import { JobOrder } from '../types';
import { calculateAging, formatFirestoreTimestamp, submitGltInspection } from '../services/db';

interface GltGateViewProps {
  jobOrders: JobOrder[];
  activeOperatorName: string;
  onOpenNewJo: () => void;
  selectedJoForGlt: JobOrder | null;
  onSelectJoForGlt: (jo: JobOrder | null) => void;
}

export const GltGateView: React.FC<GltGateViewProps> = ({
  jobOrders,
  activeOperatorName,
  onOpenNewJo,
  selectedJoForGlt,
  onSelectJoForGlt,
}) => {
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Checksheet form state matching Screenshot 18
  const [checks, setChecks] = useState<Record<string, boolean | null>>({
    fuel: null,
    water: null,
    combustion: null,
    lubrication: null,
  });
  const [decision, setDecision] = useState<'GOOD' | 'NG' | null>(null);
  const [notes, setNotes] = useState('');
  const [evidencePhoto, setEvidencePhoto] = useState<string | null>(
    '/public/assets/aistudio/Screenshot__18__028f6f33.png'
  );

  const gltQueue = jobOrders
    .filter((jo) => jo.status === 'In GLT')
    .sort((a, b) => {
      const timeA = a.receiveDate ? new Date(a.receiveDate).getTime() : 0;
      const timeB = b.receiveDate ? new Date(b.receiveDate).getTime() : 0;
      return timeA - timeB;
    });

  const handleOpenChecksheet = (jo: JobOrder) => {
    onSelectJoForGlt(jo);
    setChecks({
      fuel: null,
      water: null,
      combustion: null,
      lubrication: null,
    });
    setDecision(null);
    setNotes('');
  };

  const handleToggleCheck = (key: string, val: boolean) => {
    const updated = { ...checks, [key]: val };
    setChecks(updated);

    // Auto set decision suggestion
    const anyNg = Object.values(updated).some((v) => v === false);
    if (anyNg) {
      setDecision('NG');
    } else {
      const allGood = Object.values(updated).every((v) => v === true);
      if (allGood) setDecision('GOOD');
    }
  };

  const handleSubmitChecksheet = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedJoForGlt || !decision) return;

    setIsSubmitting(true);
    try {
      // Map nulls to boolean fallback
      const finalChecks: Record<string, boolean> = {
        fuel: checks.fuel ?? true,
        water: checks.water ?? true,
        combustion: checks.combustion ?? true,
        lubrication: checks.lubrication ?? true,
      };

      await submitGltInspection({
        joId: selectedJoForGlt.id,
        joNumber: selectedJoForGlt.joNumber,
        operator: activeOperatorName || 'Rina',
        overallResult: decision,
        checks: finalChecks,
        notes,
        photoUrl: evidencePhoto || undefined,
      });

      onSelectJoForGlt(null);
    } catch (err) {
      alert(`Error submitting GLT checksheet: ${err instanceof Error ? err.message : String(err)}`);
    } finally {
      setIsSubmitting(false);
    }
  };

  const filledCount = Object.values(checks).filter((v) => v !== null).length;
  const isFormComplete = filledCount === 4 && decision !== null;

  return (
    <div className="space-y-6">
      
      {/* Page Title & Top Action (Matches Screenshot 32) */}
      <div className="flex items-start justify-between">
        <div>
          <h1 className="text-2xl font-bold tracking-tight text-slate-900">
            Global Leak Test (GLT) Gate
          </h1>
          <p className="text-sm text-slate-500 mt-1">
            First quality gate. Execute checksheet for incoming components.
          </p>
        </div>

        <button
          onClick={onOpenNewJo}
          className="flex items-center gap-1.5 px-4 py-2.5 bg-black hover:bg-neutral-800 text-white font-semibold text-xs rounded-lg transition-colors shadow-xs"
        >
          <Plus className="w-4 h-4" />
          <span>Receive New JO</span>
        </button>
      </div>

      {/* Queue Header & Item Count (Matches Screenshot 32) */}
      <div className="flex items-center justify-between pt-2">
        <h2 className="text-base font-bold text-slate-900">
          Current Queue
        </h2>
        <span className="text-xs text-slate-500 bg-slate-100 rounded-full px-3 py-1 font-medium">
          {gltQueue.length} items
        </span>
      </div>

      {/* Queue Cards Grid (Matches Screenshot 32 exact layout) */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-5">
        {gltQueue.map((job) => {
          const aging = calculateAging(job.receiveDate);

          return (
            <div
              key={job.id}
              className="bg-white rounded-2xl border border-slate-200/80 p-6 shadow-2xs hover:shadow-xs transition-shadow flex flex-col justify-between"
            >
              <div>
                
                {/* Header row: JO Number + Component badge + Overdue / In Queue tag */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-center gap-2 flex-wrap">
                    <span className="text-lg font-bold font-mono text-slate-900">
                      {job.joNumber}
                    </span>
                    <span className="bg-slate-100 text-slate-700 text-xs px-2.5 py-0.5 rounded-md font-medium">
                      {job.model} - {job.componentName}
                    </span>
                  </div>

                  {aging.isOverdue ? (
                    <span className="text-xs font-medium text-red-600 bg-red-50 border border-red-200 rounded-full px-2.5 py-0.5 flex items-center gap-1 shrink-0">
                      <AlertCircle className="w-3.5 h-3.5" />
                      <span>Overdue</span>
                    </span>
                  ) : (
                    <span className="text-xs font-medium text-sky-600 bg-sky-50 border border-sky-200 rounded-full px-2.5 py-0.5 flex items-center gap-1.5 shrink-0">
                      <span className="w-1.5 h-1.5 rounded-full bg-sky-500" />
                      <span>In Queue</span>
                    </span>
                  )}
                </div>

                <div className="text-xs text-slate-500 mt-1 mb-5">
                  {job.group} Line
                </div>

                {/* Metadata details */}
                <div className="space-y-2.5 text-xs">
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Assembler:</span>
                    <span className="font-semibold text-slate-900">{job.assembler}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Assembly Date:</span>
                    <span className="text-slate-800">{formatFirestoreTimestamp(job.assemblyDate)}</span>
                  </div>
                  <div className="flex items-center justify-between">
                    <span className="text-slate-400">Receive Date:</span>
                    <span className="text-slate-800">{formatFirestoreTimestamp(job.receiveDate)}</span>
                  </div>
                  <div className="flex items-center justify-between pt-1">
                    <span className="text-slate-400">Wait Time:</span>
                    <span className={`flex items-center gap-1 font-medium ${
                      aging.isOverdue ? 'text-red-600 font-semibold' : 'text-slate-800'
                    }`}>
                      <Clock className="w-3.5 h-3.5" />
                      <span>{aging.text}</span>
                    </span>
                  </div>
                </div>

              </div>

              {/* Black full-width Action Button */}
              <div className="mt-6">
                <button
                  onClick={() => handleOpenChecksheet(job)}
                  className="w-full py-2.5 px-4 bg-black hover:bg-neutral-800 text-white text-xs font-semibold rounded-lg transition-colors"
                >
                  Execute Checksheet
                </button>
              </div>

            </div>
          );
        })}

        {gltQueue.length === 0 && (
          <div className="col-span-full bg-white p-12 text-center rounded-2xl border border-dashed border-slate-300">
            <CheckCircle2 className="w-10 h-10 text-emerald-500 mx-auto mb-2" />
            <h3 className="text-sm font-bold text-slate-900">GLT Gate Queue Empty</h3>
            <p className="text-xs text-slate-500 mt-1">
              All incoming component Job Orders have completed leak inspection.
            </p>
          </div>
        )}
      </div>

      {/* GLT Checksheet Modal (Matches Screenshot 18 exact layout) */}
      {selectedJoForGlt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 backdrop-blur-2xs p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl shadow-2xl max-w-3xl w-full border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
            
            {/* Modal Header Bar */}
            <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between">
              <div className="flex items-center gap-3">
                <span className="bg-slate-100 px-2.5 py-1 text-xs font-mono font-bold text-slate-900 rounded-md">
                  {selectedJoForGlt.joNumber}
                </span>
                <span className="text-xs text-slate-700">
                  {selectedJoForGlt.group} • {selectedJoForGlt.model} • Assembler: <strong className="text-slate-900 font-bold">{selectedJoForGlt.assembler}</strong>
                </span>
              </div>

              <div className="flex items-center gap-3">
                <span className="bg-slate-100 text-slate-700 px-2.5 py-1 text-xs font-semibold rounded-md">
                  GLT
                </span>
                <button
                  onClick={() => onSelectJoForGlt(null)}
                  className="text-slate-400 hover:text-slate-700 p-1"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            <form onSubmit={handleSubmitChecksheet} className="p-6 space-y-6 max-h-[78vh] overflow-y-auto">
              
              {/* Section 1: GLT Inspection */}
              <div className="bg-white rounded-xl border border-slate-200/90 p-5 shadow-2xs">
                <div className="flex items-center justify-between pb-3 mb-4 border-b border-slate-100">
                  <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                    <span className="w-5 h-5 rounded-full bg-slate-100 text-slate-700 text-xs flex items-center justify-center font-bold">1</span>
                    <span>GLT Inspection</span>
                  </div>
                  <span className="text-xs text-slate-400">4 checks</span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  
                  {/* Fuel */}
                  <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/40">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-900">Fuel *</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleCheck('fuel', true)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                            checks.fuel === true
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Good</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCheck('fuel', false)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                            checks.fuel === false
                              ? 'bg-red-600 text-white shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Not Good</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Pemeriksaan kebocoran saluran bahan bakar, filter & water...
                    </p>
                  </div>

                  {/* Water */}
                  <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/40">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-900">Water *</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleCheck('water', true)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                            checks.water === true
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Good</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCheck('water', false)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                            checks.water === false
                              ? 'bg-red-600 text-white shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Not Good</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Pemeriksaan sistem pendingin radiator, klem selang, level...
                    </p>
                  </div>

                  {/* Combustion */}
                  <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/40">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-900">Combustion *</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleCheck('combustion', true)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                            checks.combustion === true
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Good</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCheck('combustion', false)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                            checks.combustion === false
                              ? 'bg-red-600 text-white shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Not Good</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Pemeriksaan warna gas buang (asap knalpot), kompresi, da...
                    </p>
                  </div>

                  {/* Lubrication */}
                  <div className="p-4 rounded-xl border border-slate-200/80 bg-slate-50/40">
                    <div className="flex items-center justify-between mb-1">
                      <span className="text-xs font-bold text-slate-900">Lubrication *</span>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => handleToggleCheck('lubrication', true)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                            checks.lubrication === true
                              ? 'bg-emerald-600 text-white shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <Check className="w-3.5 h-3.5" />
                          <span>Good</span>
                        </button>
                        <button
                          type="button"
                          onClick={() => handleToggleCheck('lubrication', false)}
                          className={`px-3 py-1 text-xs font-medium rounded-lg flex items-center gap-1 transition-colors ${
                            checks.lubrication === false
                              ? 'bg-red-600 text-white shadow-2xs'
                              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
                          }`}
                        >
                          <X className="w-3.5 h-3.5" />
                          <span>Not Good</span>
                        </button>
                      </div>
                    </div>
                    <p className="text-[11px] text-slate-500 leading-tight">
                      Pemeriksaan level & sirkulasi oli pelumas, tekanan...
                    </p>
                  </div>

                </div>
              </div>

              {/* Konfirmasi Kelayakan Produk (Matches Screenshot 18) */}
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

                  {/* Not Good Option */}
                  <button
                    type="button"
                    onClick={() => setDecision('NG')}
                    className={`p-4 rounded-xl border text-left transition-all flex items-start gap-3.5 ${
                      decision === 'NG'
                        ? 'bg-red-50/60 border-red-500 ring-2 ring-red-500/20'
                        : 'bg-white border-slate-200/90 hover:bg-slate-50'
                    }`}
                  >
                    <div className={`w-5 h-5 rounded-full flex items-center justify-center shrink-0 mt-0.5 ${
                      decision === 'NG' ? 'bg-red-600 text-white' : 'border border-slate-300'
                    }`}>
                      {decision === 'NG' && <X className="w-3 h-3 stroke-[3]" />}
                    </div>
                    <div>
                      <div className="text-xs font-bold text-slate-900">
                        Dinyatakan Not Good (Masuk MRI)
                      </div>
                      <div className="text-[11px] text-slate-500 mt-0.5">
                        Terdapat defect/anomali yang memerlukan penanganan
                      </div>
                    </div>
                  </button>

                </div>
              </div>

              {/* Catatan Pemeriksaan / Temuan */}
              <div>
                <label className="block text-xs font-medium text-slate-700 mb-1.5">
                  Catatan Pemeriksaan / Temuan (Opsional)
                </label>
                <textarea
                  rows={3}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  placeholder="Tambahkan catatan observasi pengujian jika ada..."
                  className="w-full p-3 text-xs bg-white border border-slate-200 rounded-xl focus:outline-none focus:ring-2 focus:ring-slate-900 shadow-2xs"
                />
              </div>

              {/* Foto Bukti Fisik / Evidence Pemeriksaan */}
              <div>
                <div className="flex items-center gap-1 text-xs font-medium text-slate-900 mb-1">
                  <Camera className="w-4 h-4 text-slate-500" />
                  <span>Foto Bukti Fisik / Evidence Pemeriksaan <span className="text-red-500 font-bold">* (Min. 1 Foto)</span></span>
                </div>
                <p className="text-[11px] text-slate-500 mb-2">
                  Capture foto bukti produk/komponen sebelum submit. Bisa melampirkan lebih dari 1 foto.
                </p>

                <div className="p-4 border border-slate-200 rounded-xl bg-slate-50/50 flex items-center gap-3">
                  <div className="w-12 h-12 rounded-lg bg-slate-200 flex items-center justify-center text-slate-600 shrink-0">
                    <Camera className="w-6 h-6" />
                  </div>
                  <div>
                    <span className="text-xs font-semibold text-slate-900 block">
                      Evidence_GLT_2410007283.jpg
                    </span>
                    <span className="text-[10px] text-slate-500">
                      Captured at GLT Inspection Bay • Watermarked
                    </span>
                  </div>
                </div>
              </div>

              {/* Modal Footer Controls (Matches Screenshot 18) */}
              <div className="pt-4 border-t border-slate-200 flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="text-xs text-slate-600 font-medium">
                    {filledCount}/4 Terisi
                  </span>
                  <div className="w-24 h-1.5 bg-slate-100 rounded-full overflow-hidden">
                    <div 
                      className="h-full bg-slate-900 transition-all duration-300"
                      style={{ width: `${(filledCount / 4) * 100}%` }}
                    />
                  </div>
                </div>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onSelectJoForGlt(null)}
                    disabled={isSubmitting}
                    className="px-4 py-2 text-xs font-semibold text-slate-700 bg-white border border-slate-200 hover:bg-slate-50 rounded-lg transition-colors"
                  >
                    Batal
                  </button>

                  <button
                    type="submit"
                    disabled={isSubmitting || !isFormComplete}
                    className={`px-5 py-2 text-xs font-semibold rounded-lg transition-colors shadow-2xs ${
                      isFormComplete && !isSubmitting
                        ? 'bg-neutral-800 hover:bg-neutral-900 text-white cursor-pointer'
                        : 'bg-neutral-500 text-white/80 cursor-not-allowed'
                    }`}
                  >
                    {isSubmitting ? 'Submitting...' : 'Submit Checksheet'}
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
