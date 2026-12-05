import { doc, getDocFromServer } from 'firebase/firestore';
import { getFirebase } from '../services/firebase';
import { listCatalog } from '../services/catalog';
import {bindingId,type Product} from '../services/checksheets';
import {receivingProducts,compatibilityReference,type ReceivingProduct} from '../services/roomMaster';
import React, { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { createJobOrder } from '../services/db';

interface NewJoModalProps {
  direct?: boolean;
  receivingStationCode?: string;
  fixedGroup: 'Engine' | 'Power Train';

  isOpen: boolean;
  onClose: () => void;
}

export const NewJoModal: React.FC<NewJoModalProps> = ({
  isOpen, fixedGroup, direct=false, receivingStationCode,
  onClose,
}) => {
  const [assemblyDate,setAssemblyDate]=useState('');
  const [joNumber, setJoNumber] = useState('');
  const [model,setModel]=useState('');
  const [search,setSearch]=useState('');
  const [serialNumber, setSerialNumber] = useState('');
  const [priority, setPriority] = useState<'Normal' | 'Urgent'>('Normal');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [errorMsg, setErrorMsg] = useState('');

  const [catalog, setCatalog] = useState<ReceivingProduct[]>([]);
  const [assemblers, setAssemblers] = useState<{ id: string; name: string }[]>([]);
  const [catalogRequired, setCatalogRequired] = useState(false);
  const [core, setCore] = useState(false);
  const [bindingState,setBindingState]=useState<{id:string;published:boolean;error?:string}>();
  const [ready, setReady] = useState(false);
  const [productId, setProductId] = useState('');
  const [assembler, setAssembler] = useState('');
  const [customers,setCustomers]=useState<{id:string;name:string}[]>([]);
  const [customer,setCustomer]=useState('');
  const product = catalog.find((entry) => entry.id === productId && entry.unitModel===model);
  const models=[...new Set(catalog.map(p=>p.unitModel))].sort();
  const filteredModels=models.filter(m=>!search||catalog.some(p=>p.unitModel===m&&(`${p.unitModel} ${p.component}`).toLowerCase().includes(search.toLowerCase())));
  const reference=product?compatibilityReference(product):undefined;
  const checked=!!product&&bindingState?.id===product.id&&!bindingState.error;
  const useManual=core&&(!checked||!bindingState?.published);
  useEffect(()=>{let alive=true;setBindingState(undefined);if(!isOpen||!productId)return;const {db}=getFirebase();const processes=direct?['Performance'] as const:['GLT','Performance'] as const;Promise.all(processes.map(p=>getDocFromServer(doc(db,'sheetBindings',bindingId(productId,p))))).then(snapshots=>{if(alive)setBindingState({id:productId,published:snapshots.every((s,i)=>s.data()?.sheetId&&s.data()?.productId===productId&&s.data()?.process===processes[i])});},cause=>{if(alive)setBindingState({id:productId,published:false,error:String(cause.message??cause)});});return()=>{alive=false;};},[isOpen,productId,direct]);
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setReady(false); setErrorMsg(''); setProductId(''); setModel(''); setSearch('');
    const { db } = getFirebase();
    Promise.all([listCatalog(db, 'catalogProducts'), listCatalog(db, 'catalogAssemblers'),
      getDocFromServer(doc(db, 'systemConfig', 'checksheets')), getDocFromServer(doc(db,'systemConfig','coreTrial')),listCatalog(db,'catalogCustomers')]).then(([products, staff, config, trial, customerRows]) => {
      if (!alive) return;
      setCatalog(receivingProducts(products as Product[],fixedGroup,false,direct));
      setAssemblers(staff.filter((entry) => entry.active && typeof entry.name === 'string') as { id: string; name: string }[]);
      setCustomers(customerRows.filter(entry=>entry.active && typeof entry.name==='string') as {id:string;name:string}[]);
      setCore(trial.data()?.enabled === true);
      setCatalogRequired(trial.data()?.enabled !== true && config.data()?.enabled === true);
      setReady(true);
    }, (cause) => { if (alive) setErrorMsg(cause.message); });
    return () => { alive = false; };
  }, [isOpen,fixedGroup,direct]);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg('');

    if (joNumber.trim().toUpperCase().startsWith('UAT-')) {
      setErrorMsg('UAT- identifiers are reserved for automation.');
      return;
    }
    if (!joNumber.trim()) {
      setErrorMsg('JO Number is required.');
      return;
    }

    if (!ready || !product || !checked || (!core&&!bindingState?.published) || (catalogRequired && product.source!=='live')) {
      setErrorMsg('Select an active Product Master record.');
      return;
    }
    setIsSubmitting(true);
    try {
      await createJobOrder({
        joNumber: joNumber.trim(),
        expectedManual: useManual,
        receivingStationCode,
        customer,
        productId: product.id,
        assemblyDate,
        group: fixedGroup,
        componentName: product.component,
        model: product.unitModel,
        assembler,
        serialNumber: serialNumber.trim(),
        priority,
      });

      setJoNumber('');
      setSerialNumber('');setAssembler('');setCustomer('');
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
            <label className="block text-sm">Assembler
              <select className="block w-full rounded border p-2" value={assembler} onChange={(event) => setAssembler(event.target.value)}>
                <option value="">Select assembler</option>
                {assemblers.map((entry) => <option key={entry.id}>{entry.name}</option>)}
              </select>
            </label>
            <label className="block text-sm">Customer
              <select className="block w-full rounded border p-2" value={customer} onChange={e=>setCustomer(e.target.value)}>
                <option value="">Select customer</option>{customers.map(entry=><option key={entry.id}>{entry.name}</option>)}
              </select>
              {!customers.length && <span className="text-xs text-slate-500">Customer Master is empty; optional during trial.</span>}
            </label>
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

            <div className="text-sm"><span className="text-xs font-bold">Component Group</span><p className="mt-1 rounded-lg border bg-slate-50 p-2">{direct?'Cylinder · Direct Performance':fixedGroup==='Engine'?'Engine · GLT-E':'PT-PPM · GLT-PT'}</p></div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 space-y-3">
            <label className="block text-xs font-bold">Search component / model
              <input className="block w-full rounded border p-2 mt-1" placeholder="Search HD785-7, TORQFLOW..." value={search} onChange={e=>{setSearch(e.target.value);setModel('');setProductId('');}}/>
            </label>
            <label className="block text-sm">Actual assembly date (WITA)
              <input type="date" required value={assemblyDate} onChange={e=>setAssemblyDate(e.target.value)} className="block w-full rounded border p-2"/>
            </label>
            <label className="block text-sm">Unit Model
              <select aria-label="Unit Model" className="block w-full rounded border p-2" required value={model} onChange={e=>{setModel(e.target.value);setProductId('');}}>
                <option value="">Select unit model</option>{filteredModels.map(m=><option key={m}>{m}</option>)}
              </select>
            </label>
            <label className="block text-sm">Product Master
              <select aria-label="Product Master" className="block w-full rounded border p-2" required disabled={!model} value={productId} onChange={e=>setProductId(e.target.value)}>
                <option value="">Select component model</option>{catalog.filter(p=>p.unitModel===model&&(!search||(`${p.unitModel} ${p.component}`).toLowerCase().includes(search.toLowerCase()))).map(p=><option key={p.id} value={p.id}>{p.component} · {p.id}</option>)}
              </select>
            </label>
            {ready&&!catalog.length&&<p className="text-sm text-amber-700">No active eligible product master records. Ask QA Master to review the catalog.</p>}
            {product&&reference&&<div className="rounded bg-slate-50 p-2 text-xs space-y-1">
              <p className="font-semibold">{product.unitModel} · {product.component}</p>
              <p>Standard routing reference (exceptions require review): {reference.rooms.join(', ')||'Not mapped'}</p>
              {reference.issues.map(issue=><p key={issue} className="text-amber-700">{issue}</p>)}
              <p>{bindingState?.error?'Checksheet status unavailable: '+bindingState.error:!checked?'Checking published checksheets…':bindingState?.published?'Digital inspection · approved checksheet available. Serial number required.':core?'Manual trial · no complete approved binding. Paper checksheet remains official.':'QA Master must publish the required checksheets before receiving.'}</p>
              {product.source==='reference'&&<p>Bundled reference only · not an imported or approved live record.</p>}
            </div>}
          </div>

          {/* Serial Number & Delivery Priority */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-900 mb-1">
                Component Serial Number
              </label>
              <input
                type="text"
                required={!useManual}
                maxLength={120}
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
              disabled={isSubmitting || !ready}
              className="px-4 py-2 text-xs font-semibold text-slate-600 hover:text-slate-900 bg-slate-100 hover:bg-slate-200 rounded-lg transition-colors"
            >
              Batal
            </button>
            <button
              type="submit"
              disabled={isSubmitting || !ready || !product || !checked || (!core&&!bindingState?.published)}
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
