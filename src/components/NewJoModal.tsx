import { doc, getDocFromServer } from 'firebase/firestore';
import { getFirebase } from '../services/firebase';
import { listReceivingCatalog } from '../services/catalog';
import {bindingId,type Product} from '../services/checksheets';
import {receivingProducts,type ReceivingProduct} from '../services/roomMaster';
import React, { useEffect, useState } from 'react';
import { X, AlertCircle } from 'lucide-react';
import { createJobOrder } from '../services/db';

interface NewJoModalProps {
  direct?: boolean;
  independentRetest?:boolean;
  onRegistered?:()=>void;
  receivingStationCode?: string;
  fixedGroup: 'Engine' | 'Power Train';

  isOpen: boolean;
  onClose: () => void;
}

export const NewJoModal: React.FC<NewJoModalProps> = ({
  isOpen, fixedGroup, direct=false, receivingStationCode, independentRetest=false,onRegistered,
  onClose,
}) => {
  const [assemblyDate,setAssemblyDate]=useState('');
  const [reason,setReason]=useState('');const [previousReference,setPreviousReference]=useState('');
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
  const [catalogRefresh,setCatalogRefresh]=useState(0);
  const [productId, setProductId] = useState('');
  const [assembler, setAssembler] = useState('');
  const family=direct?'CYL':fixedGroup==='Engine'?'ENG':'PT';
  const product = catalog.find((entry) => entry.id === productId && entry.unitModel===model);
  const models=[...new Set(catalog.map(p=>p.unitModel))].sort();
  const filteredModels=models.filter(m=>!search||catalog.some(p=>p.unitModel===m&&(`${p.unitModel} ${p.component}`).toLowerCase().includes(search.toLowerCase())));
  const checked=!!product&&bindingState?.id===product.id&&!bindingState.error;
  const useManual=core&&(!checked||!bindingState?.published);
  useEffect(()=>{let alive=true;setBindingState(undefined);if(!isOpen||!productId)return;const {db}=getFirebase();const processes=direct||independentRetest?['Performance'] as const:['GLT','Performance'] as const;Promise.all(processes.map(p=>getDocFromServer(doc(db,'sheetBindings',bindingId(productId,p))))).then(snapshots=>{if(alive)setBindingState({id:productId,published:snapshots.every((s,i)=>s.data()?.sheetId&&s.data()?.productId===productId&&s.data()?.process===processes[i])});},cause=>{if(alive)setBindingState({id:productId,published:false,error:String(cause.message??cause)});});return()=>{alive=false;};},[isOpen,productId,direct,independentRetest]);
  useEffect(() => {
    if (!isOpen) return;
    let alive = true;
    setReady(false); setErrorMsg(''); setProductId(''); setModel(''); setSearch('');setAssembler('');
    const { db,auth } = getFirebase();
    const uid=auth.currentUser?.uid??'';
    Promise.all([listReceivingCatalog(db, 'catalogProducts',uid,catalogRefresh>0), listReceivingCatalog(db, 'catalogAssemblers',uid,catalogRefresh>0),
      getDocFromServer(doc(db, 'systemConfig', 'checksheets')), getDocFromServer(doc(db,'systemConfig','coreTrial'))]).then(([products, staff, config, trial]) => {
      if (!alive) return;
      setCatalog(receivingProducts(products as Product[],fixedGroup,false,direct));
      setAssemblers(staff.filter((entry) => entry.active && typeof entry.name === 'string' && (!Array.isArray(entry.assemblerGroups)||entry.assemblerGroups.includes(family))) as { id: string; name: string }[]);
      setCore(trial.data()?.enabled === true);
      setCatalogRequired(trial.data()?.enabled !== true && config.data()?.enabled === true);
      setReady(true);
    }, (cause) => { if (alive) setErrorMsg(cause.message); });
    return () => { alive = false; };
  }, [isOpen,fixedGroup,direct,catalogRefresh]);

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
        independentRetest,notes:independentRetest?reason.trim():undefined,previousReference:independentRetest?previousReference.trim():undefined,
        receivingStationCode,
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
      setSerialNumber('');setAssembler('');
      onRegistered?.();onClose();
    } catch (err: any) {
      console.error('Error in JO registration:', err);
      setErrorMsg(err.message || String(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/75 backdrop-blur-xs p-4 overflow-y-auto">
      <div className="bg-white rounded-xl shadow-2xl max-w-2xl w-full border border-slate-200 overflow-hidden my-6 animate-in fade-in zoom-in-95 duration-150">
        
        {/* Header */}
        <div className="bg-slate-900 text-white px-6 py-4 flex items-center justify-between border-b border-slate-800">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded bg-amber-400 text-slate-900 flex items-center justify-center font-bold text-sm">
              +
            </div>
            <div>
              <h2 className="text-sm font-bold text-white">
                {independentRetest?'Receive Retest':'Receive Job Order'}
              </h2>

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

        <div className="flex justify-end px-6 pt-2"><button type="button" className="text-xs underline" disabled={!ready||isSubmitting} onClick={()=>setCatalogRefresh(v=>v+1)}>Refresh master choices</button></div>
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

            </div>

            <div className="text-sm"><span className="text-xs font-bold">Component Group</span><p className="mt-1 rounded-lg border bg-slate-50 p-2">{independentRetest?family+' · GLT N/A':direct?'Cylinder · Direct Performance':fixedGroup==='Engine'?'Engine · GLT-E':'PT-PPM · GLT-PT'}</p></div>
          </div>
          <div className="rounded-lg border border-slate-200 p-3 space-y-3">
            <label className="block text-xs font-bold">Search component / model
              <input className="block w-full rounded border p-2 mt-1" placeholder="Search HD785-7, TORQFLOW..." value={search} onChange={e=>{setSearch(e.target.value);setModel('');setProductId('');}}/>
            </label>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <label className="block text-sm">Assembler · {family}
              <select aria-label="Assembler" className="block w-full rounded border p-2" value={assembler} onChange={e=>setAssembler(e.target.value)}><option value="">Select assembler</option>{assemblers.map(entry=><option key={entry.id}>{entry.name}</option>)}</select>
              {!assemblers.length&&<span className="text-xs text-slate-500">No active {family} assembler registered.</span>}
            </label>
            <label className="block text-sm">Actual assembly date (WITA)
              <input type="date" required={!independentRetest} value={assemblyDate} onChange={e=>setAssemblyDate(e.target.value)} className="block w-full rounded border p-2"/>
            </label></div>
            <label className="block text-sm">Unit Model
              <select aria-label="Unit Model" className="block w-full rounded border p-2" required value={model} onChange={e=>{setModel(e.target.value);setProductId('');}}>
                <option value="">Select unit model</option>{filteredModels.map(m=><option key={m}>{m}</option>)}
              </select>
            </label>
            <label className="block text-sm">Product Master
              <select aria-label="Product Master" className="block w-full rounded border p-2" required disabled={!model} value={productId} onChange={e=>setProductId(e.target.value)}>
                <option value="">Select component model</option>{catalog.filter(p=>p.unitModel===model&&(!search||(`${p.unitModel} ${p.component}`).toLowerCase().includes(search.toLowerCase()))).map(p=><option key={p.id} value={p.id}>{p.component}</option>)}
              </select>
            </label>
            {ready&&!catalog.length&&<p className="text-sm text-amber-700">No active eligible product master records. Ask QA Master to review the catalog.</p>}
            {product&&bindingState?.error&&<p role="alert" className="text-xs text-red-700">Checksheet unavailable: {bindingState.error}</p>}
            {product&&!bindingState&&<p role="status" className="text-xs text-slate-500">Checking checksheet…</p>}
            {product&&checked&&!bindingState?.published&&!core&&<p role="alert" className="text-xs text-amber-800">QA Master must publish the checksheet.</p>}
            {product&&checked&&useManual&&<span className="inline-flex rounded bg-amber-50 px-2 py-1 text-xs text-amber-800">Paper checksheet</span>}
          </div>

          {independentRetest&&<div className="grid gap-3 sm:grid-cols-2"><label className="block text-sm">Retest reason *<textarea required rows={2} maxLength={4000} className="block w-full rounded border p-2" value={reason} onChange={e=>setReason(e.target.value)}/></label><label className="block text-sm">Previous JO / reference<input className="block w-full rounded border p-2" maxLength={160} value={previousReference} onChange={e=>setPreviousReference(e.target.value)}/></label></div>}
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
                  Urgent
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
              disabled={isSubmitting || !ready || !product || !checked || (!core&&!bindingState?.published)||(independentRetest&&!reason.trim())}
              className="px-5 py-2 text-xs font-bold bg-[#0F2744] hover:bg-slate-800 text-amber-400 rounded-lg transition-colors shadow-sm disabled:opacity-50 flex items-center gap-2"
            >
              {isSubmitting ? (
                <>
                  <span className="w-3 h-3 border-2 border-amber-400 border-t-transparent rounded-full animate-spin" />
                  <span>Registering JO...</span>
                </>
              ) : (
                <span>{independentRetest?'Register Retest':'Register Job Order'}</span>
              )}
            </button>
          </div>

        </form>

      </div>
    </div>
  );
};
