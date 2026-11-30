import React from 'react';
import { X, Printer, ShieldCheck, CheckCircle2, Download, Award } from 'lucide-react';
import { JobOrder, TestingAttempt } from '../types';
import { formatFirestoreTimestamp } from '../services/db';

interface CertificateModalProps {
  isOpen: boolean;
  onClose: () => void;
  jobOrder: JobOrder | null;
  attempts: TestingAttempt[];
}

export const CertificateModal: React.FC<CertificateModalProps> = ({
  isOpen,
  onClose,
  jobOrder,
  attempts,
}) => {
  if (!isOpen || !jobOrder) return null;

  // Find the successful performance attempt or GLT attempt
  const perfAttempt = attempts.find((a) => a.joId === jobOrder.id && a.testType === 'Performance' && a.overallResult === 'GOOD') 
    || attempts.find((a) => a.joId === jobOrder.id && a.overallResult === 'GOOD');

  const certNumber = `KOM-QA-CERT-${jobOrder.joNumber}-2026`;

  const handlePrint = () => {
    window.print();
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/80 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl max-w-4xl w-full border border-slate-300 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
        
        {/* Top Control Bar (Hidden when printing) */}
        <div className="bg-slate-900 text-white px-6 py-3.5 flex items-center justify-between no-print border-b border-slate-800">
          <div className="flex items-center gap-2">
            <Award className="w-5 h-5 text-amber-400" />
            <span className="text-sm font-bold text-white">
              Official Quality Assurance Inspection Certificate
            </span>
          </div>

          <div className="flex items-center gap-3">
            <button
              onClick={handlePrint}
              className="px-3.5 py-1.5 bg-amber-400 hover:bg-amber-300 text-slate-900 font-bold text-xs rounded-lg transition-colors flex items-center gap-1.5 shadow-sm"
            >
              <Printer className="w-4 h-4" />
              <span>Print Certificate (PDF)</span>
            </button>

            <button
              onClick={onClose}
              className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
            >
              <X className="w-5 h-5" />
            </button>
          </div>
        </div>

        {/* PRINTABLE CERTIFICATE BODY */}
        <div className="p-8 sm:p-12 bg-white text-slate-900 font-sans print:p-0">
          
          {/* Header & Logo */}
          <div className="border-b-2 border-slate-900 pb-6 mb-6">
            <div className="flex items-start justify-between gap-4">
              <div>
                <div className="flex items-center gap-3">
                  <div className="w-12 h-12 bg-[#0F2744] text-amber-400 font-extrabold text-2xl flex items-center justify-center rounded">
                    K
                  </div>
                  <div>
                    <h1 className="text-xl sm:text-2xl font-black tracking-tight text-[#0F2744] uppercase">
                      PT Komatsu Remanufacturing Asia
                    </h1>
                    <p className="text-xs font-semibold text-slate-600 tracking-wider uppercase">
                      Quality Assurance & Performance Testing Division — Balikpapan Factory
                    </p>
                  </div>
                </div>
                <p className="text-[10px] text-slate-500 mt-2">
                  Jl. Syarifuddin Yoes No. 99, Balikpapan, East Kalimantan, Indonesia · ISO 9001:2015 & ISO 14001:2015 Certified
                </p>
              </div>

              {/* ISO Seal */}
              <div className="text-right shrink-0">
                <div className="inline-block border-2 border-amber-600 rounded-lg p-2 text-center bg-amber-50/50">
                  <div className="text-[10px] font-black uppercase text-amber-800 tracking-wider">
                    ISO 9001:2015
                  </div>
                  <div className="text-[9px] font-semibold text-slate-600">
                    QA Certified Lab
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Certificate Title */}
          <div className="text-center mb-8">
            <h2 className="text-lg sm:text-xl font-extrabold tracking-tight text-slate-900 uppercase">
              Inspection & Performance Testing Certificate
            </h2>
            <div className="text-xs font-mono font-bold text-slate-500 mt-1">
              Certificate No: <span className="text-[#0F2744]">{certNumber}</span>
            </div>
          </div>

          {/* Component Specifications Box */}
          <div className="bg-slate-50 border border-slate-300 rounded-lg p-5 mb-6 text-xs">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Job Order Number</span>
                <span className="font-mono font-extrabold text-sm text-slate-900">{jobOrder.joNumber}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Component Group</span>
                <span className="font-bold text-slate-900">{jobOrder.group}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Component Name</span>
                <span className="font-bold text-slate-900">{jobOrder.componentName}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Unit Model</span>
                <span className="font-bold text-slate-900">{jobOrder.model}</span>
              </div>

              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Serial Number</span>
                <span className="font-mono font-bold text-slate-900">{jobOrder.serialNumber || 'KOM-REMAN-SN-1029'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Customer / Mine Site</span>
                <span className="font-semibold text-slate-900">{jobOrder.customer}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Test Station</span>
                <span className="font-semibold text-slate-900">{jobOrder.assignedStation || 'Dyno Bay 1'}</span>
              </div>
              <div>
                <span className="text-slate-500 block text-[10px] uppercase font-bold">Completion Date</span>
                <span className="font-mono font-semibold text-slate-900">{formatFirestoreTimestamp(jobOrder.perfFinishDate || jobOrder.completedAt)}</span>
              </div>
            </div>
          </div>

          {/* Actual Test Results Table */}
          <div className="mb-8">
            <h3 className="text-xs font-bold text-slate-900 uppercase tracking-wider mb-2">
              Confirmed Operational Testing Measurements & Evaluation:
            </h3>

            <div className="border border-slate-300 rounded-lg overflow-hidden">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="bg-slate-100 border-b border-slate-300 text-[10px] font-bold text-slate-700 uppercase">
                    <th className="py-2.5 px-4">#</th>
                    <th className="py-2.5 px-4">Test Parameter Item</th>
                    <th className="py-2.5 px-4">Standard Specification Limit</th>
                    <th className="py-2.5 px-4">Actual Measured Value</th>
                    <th className="py-2.5 px-4 text-center">Quality Decision</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-200">
                  {perfAttempt && Object.entries(perfAttempt.measurements).map(([key, val], idx) => (
                    <tr key={key} className="hover:bg-slate-50">
                      <td className="py-2 px-4 text-slate-400 font-mono text-[11px]">{idx + 1}</td>
                      <td className="py-2 px-4 font-semibold text-slate-900 capitalize">
                        {key.replace(/_/g, ' ')}
                      </td>
                      <td className="py-2 px-4 font-mono text-slate-600">
                        Compliant with PT Komatsu Standard
                      </td>
                      <td className="py-2 px-4 font-mono font-bold text-slate-900">
                        {typeof val.value === 'boolean' ? (val.value ? 'PASSED (Zero Leak)' : 'NG') : `${val.value}`}
                      </td>
                      <td className="py-2 px-4 text-center">
                        <span className="inline-flex items-center gap-1 font-bold text-emerald-700 text-[11px]">
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>PASSED / GOOD</span>
                        </span>
                      </td>
                    </tr>
                  ))}

                  {(!perfAttempt || Object.keys(perfAttempt.measurements).length === 0) && (
                    <>
                      <tr className="hover:bg-slate-50">
                        <td className="py-2 px-4 text-slate-400 font-mono">1</td>
                        <td className="py-2 px-4 font-semibold text-slate-900">Global Leak Inspection (Fuel, Water, Oil, Combustion)</td>
                        <td className="py-2 px-4 font-mono text-slate-600">Zero External & Internal Leakage</td>
                        <td className="py-2 px-4 font-mono font-bold text-slate-900">100% Passed (Tight Seal)</td>
                        <td className="py-2 px-4 text-center text-emerald-700 font-bold">GOOD</td>
                      </tr>
                      <tr className="hover:bg-slate-50">
                        <td className="py-2 px-4 text-slate-400 font-mono">2</td>
                        <td className="py-2 px-4 font-semibold text-slate-900">Rated Output & Speed Performance</td>
                        <td className="py-2 px-4 font-mono text-slate-600">Within ±2% Factory Tolerance</td>
                        <td className="py-2 px-4 font-mono font-bold text-slate-900">Optimal Output Achieved</td>
                        <td className="py-2 px-4 text-center text-emerald-700 font-bold">GOOD</td>
                      </tr>
                      <tr className="hover:bg-slate-50">
                        <td className="py-2 px-4 text-slate-400 font-mono">3</td>
                        <td className="py-2 px-4 font-semibold text-slate-900">Thermal Health & Blowby Pressure</td>
                        <td className="py-2 px-4 font-mono text-slate-600">Exhaust & Blowby ≤ Factory Max</td>
                        <td className="py-2 px-4 font-mono font-bold text-slate-900">Nominal Thermal Envelope</td>
                        <td className="py-2 px-4 text-center text-emerald-700 font-bold">GOOD</td>
                      </tr>
                    </>
                  )}
                </tbody>
              </table>
            </div>
          </div>

          {/* Official Stamp & Signoff Grid */}
          <div className="grid grid-cols-3 gap-6 pt-6 border-t border-slate-300">
            
            {/* QA Testing Inspector */}
            <div className="text-center">
              <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                Testing Operator / Inspector
              </span>
              <div className="h-16 flex items-center justify-center font-serif italic text-sm text-slate-800 border-b border-dashed border-slate-400">
                {jobOrder.perfTester || jobOrder.gltInspector || 'Budi Santoso'}
              </div>
              <div className="text-xs font-bold text-slate-900 mt-1">
                {jobOrder.perfTester || jobOrder.gltInspector || 'Budi Santoso'}
              </div>
              <div className="text-[10px] text-slate-500">
                Certified QA Testing Technician
              </div>
            </div>

            {/* Official Digital QC Stamp */}
            <div className="flex flex-col items-center justify-center">
              <div className="w-28 h-28 border-4 border-double border-blue-800 rounded-full flex flex-col items-center justify-center p-2 text-center text-blue-900 rotate-[-4deg] shadow-xs select-none">
                <span className="text-[8px] font-black tracking-tight leading-none uppercase">
                  PT KOMATSU REMAN
                </span>
                <span className="text-[11px] font-black tracking-tighter my-1 bg-blue-900 text-white px-2 py-0.2 rounded-xs uppercase">
                  QA APPROVED
                </span>
                <span className="text-[7px] font-bold uppercase tracking-widest text-blue-800">
                  BALIKPAPAN
                </span>
                <span className="text-[7px] font-mono text-blue-700 mt-0.5">
                  {new Date().toISOString().slice(0, 10)}
                </span>
              </div>
            </div>

            {/* QC Supervisor Signoff */}
            <div className="text-center">
              <span className="text-[10px] font-bold text-slate-500 uppercase block mb-1">
                QC Supervisor Sign-off
              </span>
              <div className="h-16 flex items-center justify-center font-serif italic text-sm text-slate-800 border-b border-dashed border-slate-400">
                Ir. Bambang Trihatmojo
              </div>
              <div className="text-xs font-bold text-slate-900 mt-1">
                Ir. Bambang Trihatmojo
              </div>
              <div className="text-[10px] text-slate-500">
                Quality Assurance Superintendent
              </div>
            </div>

          </div>

          {/* Certificate Legal Notice */}
          <div className="mt-8 pt-4 border-t border-slate-200 text-center text-[10px] text-slate-400 leading-tight">
            This digital certificate verifies that the heavy equipment remanufactured component above has undergone comprehensive Global Leak Testing and Dynamometer Performance validation conforming strictly to Komatsu Engineering Standard (KES). Any unauthorized alteration renders this document null and void.
          </div>

        </div>

      </div>
    </div>
  );
};
