import {useEffect,useMemo,useState} from 'react';
import {getFirebase} from '../services/firebase';
import {listCatalog,saveDraft,type Draft} from '../services/catalog';
import {roomMaster,referenceProducts,unitModelMaster,referenceCommit,compatibilityReference,compatibilityDraftKind,compatibilityDraftId,performanceRooms,approveRoomProposal} from '../services/roomMaster';
import type {Workstation} from '../types';

export function RoomMasterView({stations}:{stations:Workstation[]}){
  const {db,auth}=getFirebase();
  const [drafts,setDrafts]=useState<Draft[]>([]);
  const [ready,setReady]=useState(false);
  const [search,setSearch]=useState('');
  const [group,setGroup]=useState('');
  const [room,setRoom]=useState('');
  const [page,setPage]=useState(0);
  const [selected,setSelected]=useState('');
  const [proposed,setProposed]=useState<string[]>([]);
  const [notes,setNotes]=useState('');
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [message,setMessage]=useState('');
  const [reload,setReload]=useState(0);
  useEffect(()=>{let alive=true;setReady(false);listCatalog(db,'catalogRelationships').then(rows=>{
    if(alive){setDrafts(rows.filter(r=>r.kind===compatibilityDraftKind));setReady(true);}
  },cause=>{if(alive)setError(String(cause.message??cause));});return()=>{alive=false;};},[db,reload]);
  const byProduct=useMemo(()=>new Map(drafts.map(d=>[d.productId,d])),[drafts]);
  const entries=referenceProducts.filter(p=>(!group||p.compGroup===group)&&(!room||compatibilityReference(p).rooms.includes(room))&&(`${p.unitModel} ${p.component} ${p.id}`).toLowerCase().includes(search.toLowerCase()));
  const product=referenceProducts.find(p=>p.id===selected);
  const saved=byProduct.get(selected);
  const ref=product?compatibilityReference(product):undefined;
  const pages=Math.max(1,Math.ceil(entries.length/20));
  function select(id:string){
    const p=referenceProducts.find(p=>p.id===id);
    if(!p)return;
    const draft=byProduct.get(id);
    setSelected(id);setProposed(Array.isArray(draft?.proposedStationCodes)?draft.proposedStationCodes.filter((s):s is string=>typeof s==='string'&&performanceRooms.some(r=>r===s)):compatibilityReference(p).rooms);
    setNotes(typeof draft?.notes==='string'?draft.notes:'');setError('');setMessage('');
  }
  async function save(){
    if(!product||!ready||busy)return;
    setBusy(true);setError('');setMessage('');
    try{
      await saveDraft(db,'catalogRelationships',compatibilityDraftId(product.id),{
        kind:compatibilityDraftKind,productId:product.id,unitModel:product.unitModel,component:product.component,compGroup:product.compGroup,
        referenceStationCodes:ref?.rooms??[],proposedStationCodes:proposed,notes:notes.trim(),reviewStatus:'PENDING_REVIEW',sourceCommit:referenceCommit
      },typeof saved?.revision==='number'?saved.revision:0);
      setMessage('Compatibility proposal saved. It grants no testing authorization.');setSelected('');setReload(n=>n+1);
    }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}
  }
  async function approve(){
    if(!product||typeof saved?.revision!=='number'||!auth.currentUser||busy)return;
    if(!window.confirm('Approve the saved station proposal for this exact product?'))return;
    setBusy(true);setError('');
    try{await approveRoomProposal(db,product.id,saved.revision,auth.currentUser.uid);setMessage('Saved station proposal approved.');}
    catch(cause){setError(String(cause));}finally{setBusy(false);}
  }
  return <div className="space-y-4">
    <p className="rounded-lg bg-amber-50 border border-amber-200 p-3 text-sm text-amber-900">Standard workshop mappings are available without a per-product approval. Save and approve a proposal only for an exception or a verified change. Actual dyno capacity must be confirmed at allocation. Checksheet approval is separate.</p>
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['Component models',referenceProducts.length],['Unit models',unitModelMaster.length],['Rooms',roomMaster.length],['Saved proposals',ready?drafts.length:'—']].map(([label,n])=><div key={label} className="rounded-lg border p-3"><p className="text-xs text-slate-500">{label}</p><strong className="text-xl">{n}</strong></div>)}</div>
    <details className="rounded border p-3"><summary className="cursor-pointer font-semibold">Unit Model Master ({unitModelMaster.length})</summary><div className="mt-2 flex flex-wrap gap-2">{unitModelMaster.map(m=><span key={m} className="rounded bg-slate-100 px-2 py-1 text-xs">{m}</span>)}</div></details>
    <section className="overflow-x-auto rounded border p-3"><h2 className="font-semibold mb-2">Workstation specification reference</h2><table className="w-full text-left text-sm"><thead><tr><th>Room</th><th>Specialization</th><th>Receiving</th><th>Live registration</th></tr></thead><tbody>{roomMaster.map(r=><tr key={r.code} className="border-t"><td className="p-2 font-semibold">{r.code}</td><td className="p-2">{r.specialization}</td><td className="p-2">{r.receiving??'No'}</td><td className="p-2">{stations.find(s=>s.code===r.code)?.name??'Not registered'}</td></tr>)}</tbody></table></section>
    {error&&<p role="alert" className="text-red-700 text-sm">{error}</p>}{message&&<p role="status" className="text-emerald-700 text-sm">{message}</p>}
    <div className="grid gap-3 lg:grid-cols-2">
      <section className="space-y-2 min-w-0">
        <h2 className="font-semibold">Component model reference & compatibility</h2>
        <input aria-label="Search component model" className="w-full rounded border p-2 text-sm" placeholder="Search model, component, ID" value={search} onChange={e=>{setSearch(e.target.value);setPage(0);}}/>
        <div className="grid grid-cols-2 gap-2">
          <label className="text-xs">Group<select className="block w-full rounded border p-2" value={group} onChange={e=>{setGroup(e.target.value);setPage(0);}}><option value="">All groups</option>{['Engine','PT-PPM','Cylinder'].map(g=><option key={g}>{g}</option>)}</select></label>
          <label className="text-xs">Reference room<select className="block w-full rounded border p-2" value={room} onChange={e=>{setRoom(e.target.value);setPage(0);}}><option value="">All rooms</option>{performanceRooms.map(r=><option key={r}>{r}</option>)}</select></label>
        </div>
        <p className="text-xs text-slate-500">{entries.length} reference products · page {page+1} / {pages}</p>
        <div className="max-h-96 overflow-auto space-y-1">{entries.slice(page*20,(page+1)*20).map(p=><button disabled={!ready||busy} key={p.id} onClick={()=>select(p.id)} className={'block w-full rounded border p-2 text-left text-sm '+(selected===p.id?'bg-slate-100':'bg-white')}><b>{p.unitModel} · {p.component}</b><p className="text-xs text-slate-500">{p.compGroup} · {compatibilityReference(p).rooms.join(', ')||'Unmapped'} · {byProduct.has(p.id)?'Saved proposal':'Reference'}</p></button>)}</div>
        <div className="flex gap-2"><button disabled={page===0} className="rounded border px-2 py-1 text-sm disabled:opacity-40" onClick={()=>setPage(p=>p-1)}>Previous</button><button disabled={page+1>=pages} className="rounded border px-2 py-1 text-sm disabled:opacity-40" onClick={()=>setPage(p=>p+1)}>Next</button></div>
      </section>
      <section className="rounded-lg border p-3 space-y-3 min-w-0">
        <h2 className="font-semibold">Edit compatibility proposal</h2>
        {!product?<p className="text-sm text-slate-500">Select a component model. Drafts are separate from checksheet relationships.</p>:<>
          <p className="font-semibold">{product.unitModel} · {product.component}</p><p className="text-xs break-all">{product.id}</p>
          <p className="text-xs">Reference rooms: {ref?.rooms.join(', ')||'Unmapped'}</p>
          {ref?.issues.map(issue=><p className="text-xs text-amber-700" key={issue}>{issue}</p>)}
          <div className="grid grid-cols-2 gap-2">{performanceRooms.map(r=><label key={r} className="flex gap-2 items-center rounded border p-2 text-sm"><input type="checkbox" checked={proposed.includes(r)} disabled={busy} onChange={e=>setProposed(old=>e.target.checked?[...old,r]:old.filter(x=>x!==r))}/>{r}</label>)}</div>
          <label className="block text-sm">Review notes<textarea className="block w-full rounded border p-2" value={notes} maxLength={1000} onChange={e=>setNotes(e.target.value)} disabled={busy}/></label>
          <button className="rounded bg-slate-900 text-white px-3 py-2 text-sm disabled:opacity-40" disabled={!ready||busy} onClick={()=>void save()}>Save compatibility proposal</button>{saved && <button className="ml-2 rounded border px-3 py-2 text-sm" disabled={busy} onClick={()=>void approve()}>Approve saved proposal</button>}
        </>}
      </section>
    </div>
  </div>;
}
