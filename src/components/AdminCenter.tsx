import { useEffect, useState } from 'react';
import { doc, runTransaction, updateDoc, type DocumentData } from 'firebase/firestore';
import { getFirebase } from '../services/firebase';
import { importReference, listCatalog, saveDraft, type CatalogCollection } from '../services/catalog';
import { compileFields, publishSheet } from '../services/checksheets';
import {RoomMasterView} from './RoomMasterView';
import {NamedStaffManager} from './NamedStaffManager';
import {compatibilityDraftKind} from '../services/roomMaster';
import type { StaffRole, Workstation } from '../types';

const sections = {
  catalogProducts: 'Product Master', catalogTemplates: 'Checksheet Master',
  catalogStandards: 'Engineering Standard Profile', catalogRelationships: 'Template Relationship',
  roomMaster: 'Room Compatibility', workstations: 'Workstation Master', catalogAssemblers: 'Assembler Master', catalogCustomers:'Customer Master', staff: 'Staff and User Management',
} as const;

export function AdminCenter({ role, uid, stations, administration=false }: { role: StaffRole; uid: string; stations: Workstation[]; administration?:boolean }) {
  const { db } = getFirebase();
  const [tab, setTab] = useState<keyof typeof sections>(administration?'staff':'catalogProducts');
  const [rows, setRows] = useState<DocumentData[]>([]);
  const [selected, setSelected] = useState<DocumentData>();
  const [id, setId] = useState('');
  const [content, setContent] = useState('{}');
  const [search, setSearch] = useState('');
  const [reviewed, setReviewed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [messages, setMessages] = useState<string[]>([]);
  const [reload, setReload] = useState(0);
  const [masterName,setMasterName]=useState('');
  const [masterActive,setMasterActive]=useState(true);
  const isQa=role==='qaMaster'&&!administration;
  const sheetTabs=['catalogTemplates','catalogStandards','catalogRelationships'];
  const inSheet=isQa&&sheetTabs.includes(tab);
  const [process,setProcess]=useState<'GLT'|'Performance'>('GLT');
  const [linked,setLinked]=useState<{products:DocumentData[];templates:DocumentData[];profiles:DocumentData[];relationships:DocumentData[]}>({products:[],templates:[],profiles:[],relationships:[]});
  const [sheetProduct,setSheetProduct]=useState('');
  const [linkReady,setLinkReady]=useState(false);
  useEffect(()=>{
    if(!inSheet)return;
    let alive=true;setLinkReady(false);
    Promise.all([listCatalog(db,'catalogProducts'),listCatalog(db,'catalogTemplates'),listCatalog(db,'catalogStandards'),listCatalog(db,'catalogRelationships')])
      .then(([products,templates,profiles,relationships])=>{if(alive){setLinked({products,templates,profiles,relationships});setLinkReady(true);}},cause=>{if(alive)setError(String(cause.message??cause));});
    return()=>{alive=false;};
  },[db,inSheet,reload]);
  const relation=linked.relationships.find(r=>r.productId===sheetProduct&&r.process===process);
  const linkedTemplate=linked.templates.find(t=>t.id===relation?.templateId);
  const linkedProfile=linked.profiles.find(p=>p.id===relation?.profileId);
  let compiled:ReturnType<typeof compileFields>=[];let compileError='';
  if(linkedTemplate&&linkedProfile)try{compiled=compileFields({sections:linkedTemplate.sections},{checkingPointStandards:linkedProfile.checkingPointStandards});}catch(cause){compileError=String(cause instanceof Error?cause.message:cause);}
  const simpleMaster=tab==='catalogAssemblers'||tab==='catalogCustomers';
  const staff = tab === 'staff';
  const workstation = tab === 'workstations';
  const roomMaster = tab === 'roomMaster';
  useEffect(() => {
    let alive = true;
    if (workstation || staff || roomMaster) return;
    const read = listCatalog(db, tab as CatalogCollection);
    read.then((data) => { if (alive) setRows(data.filter(row=>row.kind!==compatibilityDraftKind)); },
      (cause) => { if (alive) setError(cause.message); });
    return () => { alive = false; };
  }, [db, tab, reload, staff, workstation, roomMaster]);

  function edit(row?: DocumentData) {
    setSelected(row); setId(row?.id ?? ''); setReviewed(false);setMasterName(row?.name??'');setMasterActive(row?.active!==false);
    const { updatedAt: _time, ...fields } = row ?? {};
    setContent(JSON.stringify(fields, null, 2));
  }

  async function action(fn: () => Promise<void>, message: string) {
    setBusy(true); setError(''); setMessages([]);
    try { await fn(); setMessages((previous) => [...previous, message]); setReload((value) => value + 1); edit(); }
    catch (cause) { setError(cause instanceof Error ? cause.message : String(cause)); }
    finally { setBusy(false); }
  }

  const records: DocumentData[] = workstation ? stations : rows;
  const entries = records.filter((row) => [row.id, row.name, row.displayName, row.unitModel, row.component]
    .some((value) => typeof value === 'string' && value.toLowerCase().includes(search.toLowerCase())));
  return <section className="space-y-4 rounded-xl border border-slate-200 bg-white p-5">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <h1 className="text-xl font-bold">{isQa?'Master Data Management':'Admin Center'}</h1>
      {!isQa&&<button className="rounded border px-3 py-2 text-sm" disabled={busy} onClick={() => void action(
        () => importReference(db, (line) => setMessages((previous) => [...previous, line])), 'Reference import complete.')}>Import missing AQuality PRO drafts</button>}
    </div>
    <nav aria-label="Master data" className="flex flex-wrap gap-2">
      {Object.entries(sections).filter(([key]) => role === 'admin' || (administration?['staff','workstations','roomMaster','catalogCustomers','catalogProducts','catalogTemplates','catalogStandards','catalogRelationships'].includes(key):['catalogProducts','catalogTemplates','catalogAssemblers'].includes(key))).map(([key, label]) =>
        <button key={key} type="button" className="rounded border px-2 py-1 text-sm aria-pressed:bg-slate-200" aria-pressed={tab === key || (inSheet && key==='catalogTemplates')}
          disabled={busy} onClick={() => { setTab(key as keyof typeof sections); setRows([]); setSearch(''); setError(''); edit(); }}>{isQa&&key==='catalogTemplates'?'Checksheet':label}</button>)}
    </nav>
    {error && <p role="alert" className="text-sm text-red-700">{error}</p>}
    {!!messages.length && <p role="status" className="text-sm">{messages.join(' · ')}</p>}
    {staff && <NamedStaffManager managerRole={role}/>}
    {workstation && <p className="text-sm">Create a station or edit its status and description. The existing initializer restores missing bundled definitions.</p>}
    {staff && <div className="flex flex-wrap gap-3 text-sm">
      <a className="underline" href={`https://console.firebase.google.com/project/${getFirebase().auth.app.options.projectId}/authentication/users`} target="_blank" rel="noreferrer">Open Firebase Authentication users</a>
      <a className="underline" href={`https://console.firebase.google.com/project/${getFirebase().auth.app.options.projectId}/firestore/databases/-default-/data`} target="_blank" rel="noreferrer">Open staff profile store</a>
    </div>}
    {roomMaster && <RoomMasterView stations={stations}/>}
    {inSheet&&<section aria-label="Checksheet management" className="space-y-3">
      <h2 className="text-xl font-bold">Checksheet Management</h2>
      <div className="flex gap-2">{(['GLT','Performance'] as const).map(p=><button type="button" key={p} disabled={busy} aria-pressed={process===p} className="rounded border px-3 py-2 text-sm aria-pressed:bg-slate-200" onClick={()=>{setProcess(p);setSheetProduct('');edit();}}>{p==='GLT'?'GLT':'Dyno & TB'}</button>)}</div>
      {!linkReady?<p>Loading linked master records…</p>:<label className="block text-sm">Product / Unit Model<select className="block w-full rounded border p-2" value={sheetProduct} disabled={busy} onChange={e=>{setSheetProduct(e.target.value);edit();}}>
        <option value="">Select product</option>{linked.products.filter(p=>p.active&&(process!=='GLT'||p.compGroup!=='Cylinder')).map(p=><option key={p.id} value={p.id}>{p.unitModel} · {p.component}</option>)}</select></label>}
      {sheetProduct&&linkReady&&(!relation||!linkedTemplate||!linkedProfile?<p className="text-sm text-amber-800">No saved template / standard configuration. Review in Administrator settings.</p>:<>
        <div className="rounded-lg border p-3"><strong>{linkedTemplate.name}</strong><p className="text-xs text-slate-600">Template r{linkedTemplate.revision} · Standard r{linkedProfile.revision}</p></div>
        <h3 className="font-semibold">Inspection items & engineering limits</h3>
        {compileError?<p role="alert" className="text-sm text-red-700">{compileError}</p>:<div className="overflow-x-auto"><table className="w-full text-left text-sm"><thead><tr className="border-b"><th>Inspection item</th><th>Unit</th><th>Acceptance</th><th>Mandatory</th></tr></thead><tbody>{compiled.map(f=><tr key={f.id} className="border-b"><td className="p-2">{f.label}</td><td>{f.unit||'—'}</td><td>{f.kind==='number'?'Min '+(f.min??'—')+' / Max '+(f.max??'—'):f.kind==='judgment'?'GOOD / NG':f.options.join(', ')||'Text'}</td><td>{f.required?'Yes':'No'}</td></tr>)}</tbody></table></div>}
        <details className="rounded border p-3"><summary className="font-semibold cursor-pointer">Advanced checksheet editing</summary><p className="text-xs text-slate-600 mt-2">Edit linked drafts using the existing revision controls. Shared templates or standards may affect other products when republished.</p>
          <div className="flex flex-wrap gap-2 mt-2">{[{key:'catalogTemplates',row:linkedTemplate,label:'Edit inspection items'},{key:'catalogStandards',row:linkedProfile,label:'Edit acceptance limits'},{key:'catalogRelationships',row:relation,label:'Review / publish checksheet'}].map(a=><button key={a.key} type="button" disabled={busy} className="rounded border px-3 py-2 text-sm" onClick={()=>{setTab(a.key as keyof typeof sections);setRows([]);setSearch('');setError('');edit(a.row);}}>{a.label}</button>)}</div>
        </details>
      </>)}
    </section>}
    {!staff && !roomMaster && (!inSheet || !!selected) && <div className="grid gap-4 md:grid-cols-2">
      <div className={inSheet?"hidden":"space-y-2"}>
        <input aria-label="Filter master records" placeholder="Filter master records" value={search} onChange={(event) => setSearch(event.target.value)} className="w-full rounded border p-2 text-sm" />
        <div className="max-h-80 space-y-1 overflow-auto">
          {!entries.length && <p className="p-2 text-sm">No matching records.</p>}
          {entries.map((row) => <button className="block w-full rounded border p-2 text-left text-sm" key={row.id}
            onClick={() => edit(row)} disabled={busy}>
            {row.name ?? row.displayName ?? row.component ?? row.id} {row.unitModel ?? ''}{row.role ? ` · ${row.role}` : ''}
            {row.revision ? ` · draft r${row.revision}` : ''}
          </button>)}
        </div>
      </div>
      <div className="space-y-2">
        {!staff && !inSheet && <button className="rounded border px-2 py-1 text-sm" disabled={busy} onClick={() => {
          edit();
          if (workstation) setContent(JSON.stringify({ code: '', name: '', category: '', roleTag: '', description: '', compatibleGroups: [] }, null, 2));
        }}>{workstation ? 'New workstation' : 'New draft'}</button>}
        {simpleMaster && <div className="space-y-3 rounded-xl bg-slate-50 p-4"><h2 className="font-semibold">{tab==='catalogAssemblers'?'Assembler':'Customer'} details</h2>
          <label className="block text-sm">Name<input className="block w-full rounded border p-2" value={masterName} maxLength={120} onChange={e=>setMasterName(e.target.value)} /></label>
          <label className="flex gap-2"><input type="checkbox" checked={masterActive} onChange={e=>setMasterActive(e.target.checked)}/>Active in receiving dropdown</label>
          <button className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" disabled={busy||!masterName.trim()} onClick={()=>void action(async()=>{
            const name=masterName.trim(); const key=selected?.id??('master-'+crypto.randomUUID());
            await saveDraft(db,tab as CatalogCollection,key,{name,active:masterActive},selected?.revision??0);
          },'Master record saved.')}>Save master record</button></div>}
        {!simpleMaster && <><label className="block text-sm">Record ID
          <input className="block w-full rounded border p-2" value={id} onChange={(event) => setId(event.target.value)}
            readOnly={!!selected || staff} disabled={busy} />
        </label>
        <label className="block text-sm">{staff ? 'Profile' : 'Record fields (JSON)'}
          <textarea aria-label={staff ? "Profile" : "Record fields (JSON)"} className="block h-56 w-full rounded border p-2 font-mono text-xs" value={content}
            onChange={(event) => { setContent(event.target.value); setReviewed(false); }}
            readOnly={staff} disabled={busy} />
        </label>
        {!staff && <button className="rounded border px-3 py-2 text-sm" disabled={!id || busy}
          onClick={() => void action(async () => {
            const data = JSON.parse(content);
            if (!data || Array.isArray(data) || typeof data !== 'object') throw new Error('Enter a JSON object.');
            if (workstation && selected) await updateDoc(doc(db, 'workstations', id), { status: data.status, description: data.description });
            else if (workstation) {
              if (typeof data.code !== 'string' || id !== 'ws-' + data.code.toLowerCase()) throw new Error('Use ws- followed by the lowercase station code as the record ID.');
              await runTransaction(db, async (tx) => {
                const ref = doc(db, 'workstations', id);
                if ((await tx.get(ref)).exists()) throw new Error('This workstation already exists.');
                tx.set(ref, { ...data, id, status: 'Idle' });
              });
            } else await saveDraft(db, tab as CatalogCollection, id, data, selected?.revision ?? 0);
          }, workstation ? 'Workstation saved.' : 'Draft saved.')}>Save {workstation ? 'workstation' : 'draft'}</button>}
        </>}{tab === 'catalogRelationships' && selected && <div className="space-y-2 border-t pt-2 text-sm">
          <label className="flex gap-2"><input type="checkbox" checked={reviewed} onChange={(event) => setReviewed(event.target.checked)} />
            I reviewed the saved product, template, and engineering limits for this model and process.</label>
          <button className="rounded bg-slate-900 px-3 py-2 text-white disabled:opacity-50" disabled={!reviewed || busy || JSON.stringify(
            Object.fromEntries(Object.entries(selected).filter(([key]) => key !== 'updatedAt')), null, 2) !== content}
            onClick={() => void action(() => publishSheet(db, uid, id), 'Published a new immutable checksheet revision.')}>Approve and publish saved relationship</button>
        </div>}
      </div>
    </div>}
  </section>;
}
