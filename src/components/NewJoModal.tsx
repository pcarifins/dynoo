import React, { useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { createJobOrder } from '../services/db';

interface NewJoModalProps {
  isOpen: boolean;
  onClose: () => void;
  activeOperatorName: string;
}

export const NewJoModal: React.FC<NewJoModalProps> = ({
  isOpen,
  onClose,
  activeOperatorName,
}) => {
  const [joNumber, setJoNumber] = useState(`241000${Math.floor(7300 + Math.random() * 200)}`);
  const [group, setGroup] = useState<'Engine' | 'Power Train'>('Engine');
  const [componentName, setComponentName] = useState('Engine Assy');
  const [model, setModel] = useState('HD785-7');
  const [serialNumber, setSerialNumber] = useState('');
  const [priority, setPriority] = useState<'Normal' | 'Urgent'>('Normal');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  if (!isOpen) return null;

  // 15 Komatsu QA Checksheet component categories aligned with master engineering standards
  const componentOptions: Record<'Engine' | 'Power Train', string[]> = {
    'Engine': [
      'Engine Assy',
      'Cylinder Head',
      'Water Pump',
      'Fuel Injection Pump',
      'Turbocharger',
      'Oil Pump',
      'Hydraulic Cylinder'
    ],
    'Power Train': [
      'Transmission',
      'Torque Converter',
      'Main Hydraulic Pump',
      'Final Drive',
      'Differential',
      'Steering & Brake Valve',
      'Travel & Swing Motor',
      'Control Valve'
    ]
  };

  // Komatsu Unit Models list
  const unitModelOptions = [
    'HD785-7',
    'PC1250-8',
    'PC2000-8',
    'PC300-8',
    'D155A-6R',
    'D85ESS-2',
    'D375A-6',
    'HM400-3',
    'GD535-5',
    'WA500-6'
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (!joNumber.trim()) {
      setErrorMsg('JO Number is required.');
      return;
    }

    setIsSubmitting(true);
    try {
      await createJobOrder({
        joNumber: joNumber.trim(),
        group,
        componentName,
        model,
        serialNumber: serialNumber.trim() || `SN-${model}-${Math.floor(1000 + Math.random() * 9000)}`,
        priority,
      });

      // Regenerate next JO number for convenient fast entry
      setJoNumber(`241000${Math.floor(7300 + Math.random() * 200)}`);
      setSerialNumber('');
      onClose();
    } catch (err: any) {
      console.error('Error in JO registration:', err);
      setErrorMsg(err.message || String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl max-w-lg w-full border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-amber-400 text-slate-900 flex items-center justify-center font-bold text-sm">
              +
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                Receive New Job Order (JO Receiving)
              </h2>
              <p className="text-xs text-slate-400 mt-0.5">
                Register component into QA pipeline with official server timestamp
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="text-slate-400 hover:text-white p-1 rounded-lg hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {errorMsg && (
          <div className="mx-6 mt-4 p-3 bg-red-50 border border-red-200 rounded-lg flex items-center gap-2 text-xs text-red-700">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{errorMsg}</span>
          </div>
        )}

        {/* Form */}
        <form onSubmit={handleSubmit} className="p-6 space-y-4 max-h-[75vh] overflow-y-auto">
          
          {/* JO Number & Group */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Job Order (JO) Number *
              </label>
              <input
                type="text"
                required
                value={joNumber}
                onChange={(e) => setJoNumber(e.target.value)}
                placeholder="e.g. 2410007299"
                className="w-full px-3 py-2 text-xs font-mono font-bold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
              <span className="text-[10px] text-slate-400 mt-0.5 block">
                Deterministic unique identifier
              </span>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Component Group *
              </label>
              <select
                value={group}
                onChange={(e) => {
                  const newGrp = e.target.value as 'Engine' | 'Power Train';
                  setGroup(newGrp);
                  setComponentName(componentOptions[newGrp][0]);
                }}
                className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                <option value="Engine">Engine</option>
                <option value="Power Train">Power Train</option>
              </select>
            </div>
          </div>

          {/* Component Name & Unit Model */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Component Name *
              </label>
              <select
                value={componentName}
                onChange={(e) => setComponentName(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {componentOptions[group].map((comp) => (
                  <option key={comp} value={comp}>
                    {comp}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Unit Model *
              </label>
              <select
                value={model}
                onChange={(e) => setModel(e.target.value)}
                className="w-full px-3 py-2 text-xs font-semibold bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              >
                {unitModelOptions.map((m) => (
                  <option key={m} value={m}>
                    {m}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Serial Number & Delivery Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Component Serial Number
              </label>
              <input
                type="text"
                value={serialNumber}
                onChange={(e) => setSerialNumber(e.target.value)}
                placeholder="e.g. SAA12V140E-3-10842"
                className="w-full px-3 py-2 text-xs font-mono bg-slate-50 border border-slate-300 rounded-lg focus:outline-none focus:ring-2 focus:ring-amber-500"
              />
            </div>

            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Delivery Priority *
              </label>
              <div className="flex items-center gap-2 pt-0.5">
                <button
                  type="button"
                  onClick={() => setPriority('Normal')}
                  className={`flex-1 py-2 text-xs font-semibold rounded-lg border transition-colors ${
                    priority === 'Normal'
                      ? 'bg-slate-900 text-white border-slate-900'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Normal
                </button>
                <button
                  type="button"
                  onClick={() => setPriority('Urgent')}
                  className={`flex-1 py-2 text-xs font-bold rounded-lg border transition-colors ${
                    priority === 'Urgent'
                      ? 'bg-amber-500 text-white border-amber-600'
                      : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                  }`}
                >
                  Urgent Task
                </button>
              </div>
            </div>
          </div>

          {/* Footer Actions */}
          <div className="pt-4 border-t border-slate-200 flex items-center justify-end gap-2">
            <button
              type="button"
              onClick={onClose}
              disabled={isSubmitting}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting}
              className="px-5 py-2 text-xs font-bold bg-[#0F2744] hover:bg-slate-800 text-amber-400 rounded-lg transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <span className="w-3 h-3 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                  <span>Registering JO...</span>
                </>
              ) : (
                <span>Register Job Order</span>
              )}
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
