import {useEffect,useState} from 'react';
import {doc,getDocFromServer} from 'firebase/firestore';
import {getFirebase} from '../services/firebase';
import {submitManual,submitDigital} from '../services/db';
import {bindingId,evaluateSheet,loadSheet,type Field,type Sheet,type Process} from '../services/checksheets';
import {canFinishRun,ProcessControls} from './ProcessTiming';
import {compressEvidence} from '../services/photoEvidence';
import type {JobOrder} from '../types';

type Check=Field & {paper?:boolean};
type Ref={name:string;fields:Check[];approved:boolean};
const style='w-full min-w-0 rounded-md border border-slate-300 p-2 text-sm';
function acceptance(f:Check){if(f.paper)return 'Approved paper standard';if(f.kind==='number')return [f.min!==null?'Min '+f.min:'',f.max!==null?'Max '+f.max:'',f.unit].filter(Boolean).join(' · ')||'Limit not specified';if(f.kind==='judgment')return 'GOOD / NG';if(f.kind==='dropdown')return f.options.join(' / ');return 'Text';}
export function DigitalChecksheet({selected,current,station,uid,process,close}:{selected:JobOrder;current?:JobOrder;station:string;uid:string;process:Process;close:()=>void}){
 const revisionId=current?.activeTest?.sheetRevisionId;
 const manual=selected.inspectionMode==='manual';
 const [sheet,setSheet]=useState<Sheet>();const [reference,setReference]=useState<Ref>();
 const [loading,setLoading]=useState(!!revisionId||(manual&&!!selected.productId));const [error,setError]=useState('');const [busy,setBusy]=useState(false);
 const [answers,setAnswers]=useState<Record<string,string>>({});const [paper,setPaper]=useState<Record<string,string>>({});
 const [notes,setNotes]=useState('');const [paperConfirmed,setPaperConfirmed]=useState(false);
 const [draftLoaded,setDraftLoaded]=useState('');const [draftState,setDraftState]=useState('');
 const [photo,setPhoto]=useState('');const [photoBusy,setPhotoBusy]=useState(false);const [photoError,setPhotoError]=useState('');
 useEffect(()=>{
   let alive=true;setSheet(undefined);setReference(undefined);setAnswers({});setPaper({});setPaperConfirmed(false);setError('');
   if(!revisionId&&(!manual||!selected.productId)){setLoading(false);return;}
   setLoading(true);const db=getFirebase().db;
   (async()=>{
     if(revisionId){const approved=await loadSheet(db,revisionId);if(alive)setSheet(approved);return;}
     const key=bindingId(selected.productId!,process);const binding=(await getDocFromServer(doc(db,'sheetBindings',key))).data();
     if(binding?.sheetId){const approved=await loadSheet(db,binding.sheetId);if(alive)setReference({name:approved.name+' · approved reference',fields:approved.fields,approved:true});return;}
     const relation=(await getDocFromServer(doc(db,'catalogRelationships',key))).data();
     if(!relation?.templateId)return;
     const draft=(await getDocFromServer(doc(db,'catalogTemplates',relation.templateId))).data();
     if(!draft||!Array.isArray(draft.sections))return;
     const fields:Check[]=draft.sections.flatMap((s:{items?:Record<string,unknown>[]})=>(s.items??[]).filter(i=>i.active!==false).map(i=>({id:String(i.id),label:String(i.itemName),kind:i.inputType==='NUMERIC'?'number':i.inputType==='TEXT'?'text':i.inputType==='DROPDOWN'?'dropdown':'judgment',unit:typeof i.unit==='string'?i.unit:'',required:i.mandatory===true,min:null,max:null,options:Array.isArray(i.options)?i.options.filter((v):v is string=>typeof v==='string'):[],passing:[],paper:true})));
     if(alive)setReference({name:String(draft.name),fields,approved:false});
   })().catch(cause=>{if(alive)setError(cause instanceof Error?cause.message:String(cause));}).finally(()=>{if(alive)setLoading(false);});
   return()=>{alive=false;};
 },[revisionId,manual,selected.productId,process]);
 const fields:Check[]=sheet?.fields??reference?.fields??[];
 function judge(f:Check):string{
   const v=answers[f.id]?.trim()??'';if(!v)return 'Incomplete';
   if(f.paper&&f.kind!=='judgment'){
     if(f.kind==='number'&&!Number.isFinite(Number(v)))return 'Invalid';
     if(f.kind==='dropdown'&&!f.options.includes(v))return 'Invalid';
     return paper[f.id]||'Incomplete';
   }
   try{return evaluateSheet({fields:[f]} as Sheet,answers).result;}catch{return 'Invalid';}
 }
 const states=fields.map(f=>({f,result:judge(f)}));
 const complete=states.every(({f,result})=>!f.required&&!answers[f.id]?.trim()||['GOOD','NG'].includes(result));
 const hasNg=states.some(s=>s.result==='NG');const answered=states.filter(s=>['GOOD','NG'].includes(s.result)).length;
 let result:'GOOD'|'NG'|undefined;
 if(fields.length&&complete&&answered)result=hasNg?'NG':'GOOD';
 if(sheet){try{result=evaluateSheet(sheet,answers).result;}catch{result=undefined;}}
 const canFinish=canFinishRun(selected,current,uid,station,process);
 const ready=canFinish&&!busy&&!loading&&!photoBusy;
 const run=current?.activeTest;
 const draftKey=canFinish&&!loading&&(manual||sheet)&&run?.startedAt?'dynodyn-draft-v1:'+JSON.stringify([uid,selected.id,station,process,run.startedAt.toMillis(),revisionId??reference?.name??'paper',fields.map(f=>[f.id,f.kind,f.min,f.max,f.required,f.options])]):'';
 useEffect(()=>{if(!draftKey){setDraftLoaded('');return;}setDraftState('');try{const raw=localStorage.getItem(draftKey);if(raw){const saved=JSON.parse(raw);if(typeof saved.savedAt==='number'&&Date.now()-saved.savedAt<24*3600000&&saved.answers&&saved.paper&&typeof saved.notes==='string'){setAnswers(saved.answers);setPaper(saved.paper);setNotes(saved.notes);setPaperConfirmed(saved.paperConfirmed===true);setDraftState('Draft restored');}else localStorage.removeItem(draftKey);}}catch{setDraftState('Local draft unavailable');}setDraftLoaded(draftKey);},[draftKey]);
 useEffect(()=>{if(!draftKey||draftLoaded!==draftKey)return;try{localStorage.setItem(draftKey,JSON.stringify({savedAt:Date.now(),answers,paper,notes,paperConfirmed}));}catch{setDraftState('Local draft unavailable');}},[draftKey,draftLoaded,answers,paper,notes,paperConfirmed]);
 const manualFallback=manual&&!fields.length&&!loading&&!error;
 function manualNotes(){
   const lines=states.filter(s=>answers[s.f.id]?.trim()).map(({f,result})=>f.label+': '+answers[f.id]+(f.unit?' '+f.unit:'')+' ['+result+']');
   return [notes.trim(),lines.length?'Manual paper readings / reference judgment:\n'+lines.join('\n'):''].filter(Boolean).join('\n');
 }
 async function submit(target:'GOOD'|'NG'){
   if(!ready||!current||(!manualFallback&&(!complete||result!==target))||(manualFallback&&!paperConfirmed)||(target==='NG'&&!notes.trim()))return;
   const remarks=manual?manualNotes():notes.trim();
   if(remarks.length>4000){setError('Observation and recorded readings exceed 4,000 characters. Shorten the observation.');return;}
   if(!window.confirm('Record '+target+' for '+selected.joNumber+'?'))return;
   setBusy(true);setError('');
   try{const common={joId:selected.id,workflowVersion:current.workflowVersion??0,stationCode:station,testType:process,notes:remarks,...(target==='NG'&&photo?{photoEvidence:photo}:{})};
     if(manual)await submitManual({...common,result:target});
     else if(sheet)await submitDigital({...common,revisionId:sheet.id,answers});
     else return;
     if(draftKey)try{localStorage.removeItem(draftKey);}catch{/* confirmed submit takes precedence */}
     close();
   }catch(cause){setError(cause instanceof Error?cause.message:String(cause));}finally{setBusy(false);}
 }
 const inputValue=(id:string,v:string)=>setAnswers(old=>({...old,[id]:v}));
 const buttons=(value:string,change:(v:string)=>void,name:string)=><div className="grid grid-cols-2 gap-1" role="group" aria-label={name}>{['GOOD','NG'].map(v=><button key={v} type="button" aria-pressed={value===v} className={'rounded-md border py-2 px-2 text-xs font-bold '+(value===v?(v==='GOOD'?'bg-emerald-700 text-white border-emerald-700':'bg-red-700 text-white border-red-700'):'bg-white text-slate-700 border-slate-300')} onClick={()=>change(v)}>{v}</button>)}</div>;
 return <div className="fixed inset-0 z-50 grid place-items-center bg-slate-900/65 p-2 sm:p-4">
  <section role="dialog" aria-modal="true" aria-labelledby="digital-title" className="flex max-h-[95dvh] w-full max-w-5xl flex-col overflow-hidden rounded-xl bg-white shadow-xl">
   <header className="shrink-0 bg-[#142e50] text-white px-4 py-3 flex justify-between gap-3 items-center"><div><p className="text-xs text-slate-300">{station} · {manual?'Paper checksheet':'Digital inspection'}</p><h2 id="digital-title" className="font-bold text-lg">{(current?.retest||current?.inspectionPurpose==='Independent Retest')?'Retest':process} checksheet · {selected.joNumber}</h2></div><button type="button" disabled={busy} className="rounded border border-slate-400 px-3 py-1 text-sm" onClick={close}>Close</button></header>
   <div className="overflow-y-auto min-h-0 p-3 sm:p-4 space-y-3">
    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">{[['Unit model',selected.model],['Component',selected.componentName],['Workstation',station],['Serial number',selected.serialNumber||'—']].map(([l,v])=><div key={l} className="rounded-lg bg-slate-100 p-2.5 min-w-0"><p className="text-xs text-slate-500">{l}</p><b className="text-sm break-words">{v}</b></div>)}</div>
    <ProcessControls selected={selected} current={current} station={station} uid={uid} type={process}/>
    {loading&&<p role="status">Loading checksheet…</p>}
    {error&&<p role="alert" className="rounded bg-red-50 p-2 text-red-700 text-sm">{error}</p>}
    <h3 className="font-semibold">Checking points</h3>
    {sheet&&<p className="text-xs text-slate-600">{sheet.name} · template r{sheet.templateRevision} · standard r{sheet.profileRevision}</p>}
    {manual&&<p className="rounded bg-amber-50 p-2 text-xs text-amber-900">{reference?.approved?'Paper checksheet · reference only.':reference?'Use approved paper limits; draft limits are not valid.':'Use the approved paper checksheet.'}</p>}
    <fieldset disabled={!canFinish||busy||loading} className="min-w-0 space-y-3">
     {fields.length>0&&<div className="rounded-lg border border-slate-200 overflow-hidden">
      <div className="hidden md:grid grid-cols-[36px_minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.6fr)_90px] gap-2 bg-slate-100 px-3 py-2 text-xs font-semibold text-slate-600"><span>No</span><span>Checking point</span><span>Standard / limit</span><span>Actual / input</span><span>Result</span></div>
      {states.map(({f,result},i)=><div key={f.id} className="grid md:grid-cols-[36px_minmax(0,2fr)_minmax(0,1.4fr)_minmax(0,1.6fr)_90px] grid-cols-[28px_minmax(0,1fr)] items-center gap-2 border-t border-slate-200 px-3 py-3 text-sm">
       <span className="text-slate-500 font-medium">{i+1}</span><div className="min-w-0"><p className="font-medium break-words">{f.label}</p><small className="text-slate-500">{f.required?'Required':'Optional'}</small></div>
       <div className="col-start-2 md:col-start-auto min-w-0"><small className="md:hidden text-slate-500 block">Standard / limit</small><span className="break-words text-xs text-slate-700">{acceptance(f)}</span></div>
       <div className="col-start-2 md:col-start-auto min-w-0 space-y-1">{f.kind==='judgment'?buttons(answers[f.id]??'',v=>inputValue(f.id,v),f.label):
          f.kind==='dropdown'?<select className={style} aria-label={f.label} value={answers[f.id]??''} onChange={e=>inputValue(f.id,e.target.value)}><option value="">Select</option>{f.options.map(v=><option key={v}>{v}</option>)}</select>:
          <div className="flex gap-1 items-center"><input aria-label={f.label} type={f.kind==='number'?'number':'text'} step={f.kind==='number'?'any':undefined} inputMode={f.kind==='number'?'decimal':undefined} className={style} placeholder={f.kind==='number'?'Actual value':'Enter text'} maxLength={1000} value={answers[f.id]??''} onChange={e=>inputValue(f.id,e.target.value)}/>{f.unit&&<span className="shrink-0 text-xs">{f.unit}</span>}</div>}
          {f.paper&&f.kind!=='judgment'&&buttons(paper[f.id]??'',v=>setPaper(old=>({...old,[f.id]:v})),f.label+' paper judgment')}
       </div>
       <span className={'col-start-2 md:col-start-auto text-xs font-semibold '+(result==='GOOD'?'text-emerald-700':result==='NG'||result==='Invalid'?'text-red-700':'text-slate-500')}>{!f.required&&result==='Incomplete'?'Optional':result}</span>
      </div>)}
     </div>}
     {manualFallback&&<label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={paperConfirmed} onChange={e=>setPaperConfirmed(e.target.checked)}/>Approved paper checksheet completed</label>}
     <label className="block text-sm font-medium">Observation {hasNg?'(required for NG)':'(required if NG)'}<textarea aria-label="Observation" rows={3} className={style} value={notes} maxLength={4000} onChange={e=>setNotes(e.target.value)}/></label>
     {(hasNg||manualFallback)&&<div className="rounded-lg border p-3 space-y-2"><label className="text-sm font-medium">NG photo evidence (optional)<input aria-label="NG photo evidence" type="file" accept="image/jpeg,image/png,image/webp" className="block w-full text-xs mt-1" disabled={photoBusy} onChange={async e=>{const file=e.target.files?.[0];if(!file)return;setPhotoBusy(true);setPhotoError('');setPhoto('');try{setPhoto(await compressEvidence(file));}catch(cause){setPhotoError(String(cause));}finally{setPhotoBusy(false);e.target.value='';}}}/></label>
      {photoBusy&&<p className="text-xs">Compressing…</p>}{photoError&&<p role="alert" className="text-xs text-red-700">{photoError}</p>}
      {photo&&<div className="flex items-center gap-3"><img alt="Compressed evidence preview" src={photo} className="w-24 h-20 object-contain rounded border"/><span className="text-xs">{Math.ceil(photo.length*0.75/1024)} KB compressed</span><button type="button" className="underline text-xs" onClick={()=>setPhoto('')}>Remove</button></div>}</div>}
    </fieldset>
   </div>
   <footer className="shrink-0 border-t bg-white p-3 flex flex-wrap items-center justify-between gap-2">
    <div className="min-w-0 flex-1"><p className="font-semibold text-sm">Required checks · {states.filter(s=>s.f.required&&['GOOD','NG'].includes(s.result)).length}/{fields.filter(f=>f.required).length} · NG {states.filter(s=>s.result==='NG').length}</p>{draftState&&<p className="text-xs text-slate-500">{draftState}</p>}<p role="status" className="text-xs text-slate-600">Judgment · {result??(manualFallback&&paperConfirmed?'Paper judgment':'Incomplete')}</p><progress className="w-full accent-[#142e50]" max={Math.max(1,fields.filter(f=>f.required).length)} value={states.filter(s=>s.f.required&&['GOOD','NG'].includes(s.result)).length}/></div>
    <div className="flex gap-2"><button type="button" className="rounded bg-emerald-700 text-white px-4 py-2 text-sm font-semibold disabled:opacity-35" disabled={!ready||!(manualFallback?paperConfirmed:complete&&result==='GOOD')} onClick={()=>void submit('GOOD')}>{manual?'Finish GOOD':'Submit GOOD'}</button><button type="button" className="rounded bg-red-700 text-white px-4 py-2 text-sm font-semibold disabled:opacity-35" disabled={!ready||!notes.trim()||!(manualFallback?paperConfirmed:complete&&result==='NG')} onClick={()=>void submit('NG')}>{manual?'Finish NG':'Submit NG'}</button></div>
   </footer>
  </section></div>;
}
