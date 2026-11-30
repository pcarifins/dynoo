import React, { useState } from 'react';
import { 
  BookOpen, 
  Search, 
  Download, 
  Layers, 
  ShieldCheck, 
  Sliders, 
  CheckCircle2,
  FileSpreadsheet
} from 'lucide-react';
import { ChecksheetTemplate } from '../types';

interface QaMasterViewProps {
  templates: ChecksheetTemplate[];
}

export const QaMasterView: React.FC<QaMasterViewProps> = ({ templates }) => {
  const [selectedCategoryKey, setSelectedCategoryKey] = useState<string>(templates[0]?.categoryKey || 'engine_assy');
  const [searchQuery, setSearchQuery] = useState('');

  const activeTemplate = templates.find((t) => t.categoryKey === selectedCategoryKey) || templates[0];

  const handleExportTemplates = () => {
    const dataStr = 'data:text/json;charset=utf-8,' + encodeURIComponent(JSON.stringify(templates, null, 2));
    const downloadAnchor = document.createElement('a');
    downloadAnchor.setAttribute('href', dataStr);
    downloadAnchor.setAttribute('download', 'Komatsu_Reman_QA_Checksheet_Standards.json');
    document.body.appendChild(downloadAnchor);
    downloadAnchor.click();
    downloadAnchor.remove();
  };

  return (
    <div className="space-y-6">
      
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="text-xl font-extrabold tracking-tight text-slate-900">
              QA Master — Engineering Standards
            </h1>
            <span className="text-xs font-semibold px-2 py-0.5 bg-amber-100 text-amber-800 rounded font-mono">
              15 Categories
            </span>
          </div>
          <p className="text-xs text-slate-500 mt-1">
            Standard parameter specifications, min/max tolerances, and approved testing procedures for PT Komatsu Remanufacturing Asia.
          </p>
        </div>

        <button
          onClick={handleExportTemplates}
          className="flex items-center gap-1.5 px-3.5 py-1.5 bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold rounded-lg shadow-2xs transition-colors shrink-0"
        >
          <Download className="w-3.5 h-3.5 text-amber-400" />
          <span>Export Master Standards (JSON)</span>
        </button>
      </div>

      {/* Main Split Layout: Left Category List, Right Parameters Table */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        
        {/* Left Categories Sidebar (4 cols) */}
        <div className="lg:col-span-4 bg-white rounded-xl border border-slate-200 shadow-2xs p-4 space-y-2">
          <div className="text-xs font-bold text-slate-400 uppercase tracking-wider px-2 pb-1">
            Checksheet Templates (15)
          </div>

          <div className="space-y-1 max-h-[600px] overflow-y-auto pr-1">
            {templates.map((tmpl) => {
              const isSelected = tmpl.categoryKey === activeTemplate?.categoryKey;

              return (
                <button
                  key={tmpl.id}
                  onClick={() => setSelectedCategoryKey(tmpl.categoryKey)}
                  className={`w-full text-left p-3 rounded-lg border text-xs transition-all flex items-start justify-between gap-2 ${
                    isSelected
                      ? 'bg-amber-50/80 border-amber-400 font-bold text-slate-900 shadow-2xs ring-1 ring-amber-400/30'
                      : 'bg-white hover:bg-slate-50 border-slate-200 text-slate-700'
                  }`}
                >
                  <div>
                    <div className="leading-snug">{tmpl.title}</div>
                    <div className="text-[10px] text-slate-500 font-normal mt-0.5">
                      {tmpl.group} · {tmpl.sections.reduce((acc, s) => acc + s.items.length, 0)} test items
                    </div>
                  </div>

                  <span className="text-[10px] font-mono font-semibold px-1.5 py-0.2 bg-slate-100 text-slate-600 rounded shrink-0">
                    {tmpl.version}
                  </span>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right Active Template Details (8 cols) */}
        {activeTemplate && (
          <div className="lg:col-span-8 space-y-6">
            
            {/* Template Header Card */}
            <div className="bg-white p-5 rounded-xl border border-slate-200 shadow-2xs">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 border-b border-slate-100 pb-3 mb-3">
                <div>
                  <span className="text-xs font-bold text-amber-700 bg-amber-50 px-2 py-0.5 rounded uppercase">
                    {activeTemplate.group} Group
                  </span>
                  <h2 className="text-base font-bold text-slate-900 mt-1">
                    {activeTemplate.title}
                  </h2>
                </div>

                <div className="text-right">
                  <span className="text-xs font-mono font-bold text-slate-700 bg-slate-100 px-2.5 py-1 rounded">
                    Standard Ver: {activeTemplate.version}
                  </span>
                </div>
              </div>

              <div className="text-xs text-slate-600">
                <span className="font-semibold text-slate-900">Compatible Komatsu Models: </span>
                <span className="font-mono text-slate-700">
                  {activeTemplate.modelFamilies.join(', ')}
                </span>
              </div>
            </div>

            {/* Sections & Parameters Table */}
            <div className="space-y-4">
              {activeTemplate.sections.map((sec, sIdx) => (
                <div
                  key={sec.name}
                  className="bg-white rounded-xl border border-slate-200 shadow-2xs overflow-hidden"
                >
                  <div className="p-3.5 bg-slate-50 border-b border-slate-200 flex items-center justify-between">
                    <div className="flex items-center gap-2 text-xs font-bold text-slate-900">
                      <span className="w-5 h-5 rounded-full bg-slate-200 text-slate-700 text-xs flex items-center justify-center font-bold">
                        {sIdx + 1}
                      </span>
                      <span>{sec.name}</span>
                    </div>
                    <span className="text-xs font-mono text-slate-500">
                      {sec.items.length} Parameters
                    </span>
                  </div>

                  <div className="overflow-x-auto">
                    <table className="w-full text-left border-collapse text-xs">
                      <thead>
                        <tr className="bg-slate-50/50 border-b border-slate-200 text-[11px] font-bold text-slate-500 uppercase">
                          <th className="py-2.5 px-4">Test Parameter</th>
                          <th className="py-2.5 px-3">Type</th>
                          <th className="py-2.5 px-3">Unit</th>
                          <th className="py-2.5 px-4">Standard / Limit Tolerance</th>
                          <th className="py-2.5 px-3 text-center">Required</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-slate-100">
                        {sec.items.map((item) => (
                          <tr key={item.id} className="hover:bg-slate-50/60">
                            <td className="py-3 px-4 font-semibold text-slate-900">
                              {item.label}
                            </td>
                            <td className="py-3 px-3 font-mono text-slate-600">
                              {item.type}
                            </td>
                            <td className="py-3 px-3 font-mono text-slate-700">
                              {item.unit || '-'}
                            </td>
                            <td className="py-3 px-4 font-mono font-medium text-slate-800">
                              {item.standardText || `Min: ${item.min} | Max: ${item.max}`}
                            </td>
                            <td className="py-3 px-3 text-center">
                              {item.required ? (
                                <span className="text-[10px] font-bold text-red-700 bg-red-50 px-1.5 py-0.2 rounded">
                                  YES
                                </span>
                              ) : (
                                <span className="text-[10px] text-slate-400">
                                  Optional
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ))}
            </div>

          </div>
        )}

      </div>

    </div>
  );
};
