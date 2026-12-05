import {useState,type ReactNode} from 'react';
import type {DocumentData} from 'firebase/firestore';
import {unitModelMaster} from '../services/roomMaster';
import {compileFields} from '../services/checksheets';

type Row=DocumentData;
type Links={products:Row[];templates:Row[];profiles:Row[];relationships:Row[]};
type Props={kind:string;data:Row;onChange:(data:Row)=>void;links:Links;disabled:boolean};
const input='block w-full rounded border border-slate-300 bg-white p-2 text-sm';
const small='rounded border px-2 py-1 text-xs disabled:opacity-40';
const types=['GOOD / NOT GOOD','NUMERIC','TEXT','DROPDOWN'];
const validations=['NONE','RANGE','MINIMUM','MAXIMUM','EXACT','TOLERANCE','TARGET'];
const compGroups=['Engine','PT-PPM','Cylinder'];
const text=(v:unknown)=>typeof v==='string'?v:'';
const num=(v:unknown)=>typeof v==='number'?String(v):'';
const arr=(v:unknown):Row[]=>Array.isArray(v)?v:[];
function Field({label,children}:{label:string;children:ReactNode}){return <label className="block text-xs font-medium text-slate-700 space-y-1">{label}{children}</label>;}
function TextField({label,value,onChange,list}:{label:string;value:unknown;onChange:(v:string)=>void;list?:string}){return <Field label={label}><input className={input} value={text(value)} onChange={e=>onChange(e.target.value)} list={list}/></Field>;}
function NumberField({label,value,onChange}:{label:string;value:unknown;onChange:(v:number|null)=>void}){return <Field label={label}><input type="number" step="any" className={input} value={num(value)} onChange={e=>onChange(e.target.value===''?null:Number(e.target.value))}/></Field>;}
function SelectField({label,value,options,onChange}:{label:string;value:unknown;options:{value:string;label:string}[];onChange:(v:string)=>void}){const v=text(value);return <Field label={label}><select className={input} value={v} onChange={e=>onChange(e.target.value)}><option value="">Select</option>{v&&!options.some(o=>o.value===v)&&<option value={v}>{v} (existing)</option>}{options.map(o=><option key={o.value} value={o.value}>{o.label}</option>)}</select></Field>;}
const opts=(v:string[])=>v.map(value=>({value,label:value}));
function Check({label,checked,onChange}:{label:string;checked:boolean;onChange:(v:boolean)=>void}){return <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={checked} onChange={e=>onChange(e.target.checked)}/>{label}</label>;}
function Notes({value,onChange}:{value:unknown;onChange:(v:string)=>void}){return <Field label="Notes"><textarea aria-label="Notes" className={input} rows={2} value={text(value)} onChange={e=>onChange(e.target.value)}/></Field>;}
function Limits({data,onChange,profile=false}:{data:Row;onChange:(v:Row)=>void;profile?:boolean}){
 const key=profile?'validationType':'validation';const rule=text(data[key])||'NONE';const set=(k:string,v:unknown)=>onChange({...data,[k]:v});
 return <div className="grid gap-2 sm:grid-cols-3"><SelectField label="Validation" value={rule} options={opts(validations)} onChange={v=>set(key,v)}/>
 {['RANGE','MINIMUM'].includes(rule)&&<NumberField label="Minimum" value={data.minimumValue} onChange={v=>set('minimumValue',v)}/>}
 {['RANGE','MAXIMUM'].includes(rule)&&<NumberField label="Maximum" value={data.maximumValue} onChange={v=>set('maximumValue',v)}/>}
 {['EXACT','TARGET','TOLERANCE'].includes(rule)&&<><NumberField label="Target" value={data.targetValue} onChange={v=>set('targetValue',v)}/><NumberField label="Tolerance ±" value={data.toleranceValue??0} onChange={v=>set('toleranceValue',v)}/></>}
 </div>;
}
export function VisualMasterEditor({kind,data,onChange,links,disabled}:Props){
 const [productFilter,setProductFilter]=useState('');
 const set=(k:string,v:unknown)=>onChange({...data,[k]:v});
 const productOptions=links.products.map(p=>({value:String(p.id),label:p.unitModel+' · '+p.component+' · '+p.compGroup}));
 const templateOptions=links.templates.map(t=>({value:String(t.id),label:t.name+' · '+(t.process??t.testStage)}));
 const profileOptions=links.profiles.map(p=>({value:String(p.id),label:p.unitModel+' · '+p.name}));
 const models=[...new Set([...unitModelMaster,...links.products.map(p=>text(p.unitModel)).filter(Boolean)])].sort();
 const sections=arr(data.sections);
 const items=sections.flatMap(s=>arr(s.items));
 const activeCount=items.filter(i=>i.active!==false).length;
 const replaceSection=(index:number,patch:Row)=>set('sections',sections.map((s,i)=>i===index?patch:s));
 const updateItem=(si:number,ii:number,patch:Row)=>replaceSection(si,{...sections[si],items:arr(sections[si].items).map((item,i)=>i===ii?patch:item)});
 const moveItem=(si:number,ii:number,delta:number)=>{const section=sections[si];const rows=[...arr(section.items)];const next=ii+delta;if(next<0||next>=rows.length)return;[rows[ii],rows[next]]=[rows[next],rows[ii]];replaceSection(si,{...section,items:rows.map((r,i)=>({...r,displayOrder:i+1}))});};
 const productIdentity=(patch:Row)=>{const updated={...data,...patch};if(patch.unitModel!==undefined||patch.component!==undefined){updated.modelName='['+text(updated.unitModel)+'] '+text(updated.component);updated.code=text(updated.unitModel)+'/'+text(updated.component);}onChange(updated);};
 const template=links.templates.find(t=>t.id===data.templateId);
 const templateItems=arr(template?.sections).flatMap(s=>arr(s.items));
 const standards=arr(data.checkingPointStandards);
 const overlay=(id:string)=>standards.find(s=>s.itemId===id);
 const putOverlay=(id:string,row?:Row)=>set('checkingPointStandards',row?[...standards.filter(s=>s.itemId!==id),row]:standards.filter(s=>s.itemId!==id));
 const relProduct=links.products.find(p=>p.id===data.productId);
 const relTemplates=links.templates.filter(t=>(!relProduct||t.compGroup===relProduct.compGroup)&&(!data.process||t.process===data.process));
 const relProfiles=links.profiles.filter(p=>(!data.templateId||p.templateId===data.templateId)&&(!relProduct||p.unitModel===relProduct.unitModel));
 const selectedProductIds=Array.isArray(data.compatibleProductIds)?data.compatibleProductIds as string[]:[];
 return <fieldset disabled={disabled} className="min-w-0 space-y-4 rounded-lg border border-slate-200 p-4">
 <datalist id="master-unit-models">{models.map(m=><option key={m} value={m}/>)}</datalist>
 {kind==='catalogProducts'&&<>
 <h2 className="font-semibold">Product details</h2>
 <div className="grid gap-3 sm:grid-cols-2">
 <TextField label="Unit model" value={data.unitModel} list="master-unit-models" onChange={v=>productIdentity({unitModel:v})}/>
 <TextField label="Component name" value={data.component} onChange={v=>productIdentity({component:v})}/>
 <SelectField label="Component group" value={data.compGroup} options={opts(compGroups)} onChange={v=>productIdentity({compGroup:v,group:v==='Engine'?'Engine':'Power Train',category:v==='Engine'?'Engine':v==='Cylinder'?'Cylinder':'Power Train Component',subGroup:v==='PT-PPM'?'PT':null})}/>
 <SelectField label="Sub group" value={data.subGroup??''} options={opts(['PT','PPM'])} onChange={v=>set('subGroup',v||null)}/>
 <TextField label="Category" value={data.category} onChange={v=>set('category',v)}/>
 <TextField label="Product code" value={data.code} onChange={v=>set('code',v)}/>
 <TextField label="Display name" value={data.modelName} onChange={v=>set('modelName',v)}/>
 <Field label="Receiving group"><input className={input} readOnly value={text(data.group)}/></Field>
 </div><Check label="Active in receiving" checked={data.active!==false} onChange={v=>set('active',v)}/>
 <p className="text-xs text-slate-500">Existing product IDs stay unchanged. Changing model or group may require reviewing linked checksheets and room compatibility.</p>
 </>}
 {kind==='catalogTemplates'&&<>
 <h2 className="font-semibold">Checksheet details</h2>
 <div className="grid gap-2 sm:grid-cols-2"><TextField label="Checksheet name" value={data.name} onChange={v=>set('name',v)}/>
 <SelectField label="Process" value={data.process} options={opts(['GLT','Performance'])} onChange={v=>onChange({...data,process:v,testStage:v==='GLT'?'GLT':data.compGroup==='Engine'?'Dynotest':'Hydraulic Test'})}/>
 <SelectField label="Component group" value={data.compGroup} options={opts(compGroups)} onChange={v=>set('compGroup',v)}/>
 <SelectField label="Reference product" value={data.productMasterId} options={productOptions} onChange={v=>{const p=links.products.find(p=>p.id===v);onChange({...data,productMasterId:v,...(p?{unitModel:p.unitModel,component:p.component,compGroup:p.compGroup}:{})});}}/></div>
 <Notes value={data.notes} onChange={v=>set('notes',v)}/>
 <details className="rounded border p-2"><summary className="cursor-pointer text-sm font-semibold">Compatible products ({selectedProductIds.length})</summary><input className={input+' mt-2'} aria-label="Search compatible products" placeholder="Search model or component" value={productFilter} onChange={e=>setProductFilter(e.target.value)}/><div className="max-h-44 overflow-auto space-y-1 mt-2">{links.products.filter(p=>(p.compGroup===data.compGroup||selectedProductIds.includes(p.id))&&(p.unitModel+' '+p.component).toLowerCase().includes(productFilter.toLowerCase())).map(p=><Check key={p.id} label={p.unitModel+' · '+p.component} checked={selectedProductIds.includes(p.id)} onChange={v=>set('compatibleProductIds',v?[...selectedProductIds,p.id]:selectedProductIds.filter(id=>id!==p.id))}/>)}</div></details>
 <div className="flex justify-between items-center"><h3 className="font-semibold">Inspection items</h3><span className="text-xs text-slate-600">{activeCount}/8 active</span></div>
 <p className="text-xs text-slate-500">Shared template: changes affect future publications. Disable an item instead of deleting its stable ID.</p>
 {sections.map((section,si)=><section key={section.id??si} className="rounded border p-3 space-y-3"><TextField label={'Section '+(si+1)} value={section.name} onChange={v=>replaceSection(si,{...section,name:v})}/>
 {arr(section.items).map((item,ii)=><div key={item.id??ii} className="rounded border bg-slate-50 p-3 space-y-2"><div className="flex items-center justify-between"><span className="text-xs font-semibold">Item {ii+1}</span><div className="flex gap-1"><button type="button" className={small} disabled={ii===0} onClick={()=>moveItem(si,ii,-1)} aria-label={'Move item '+(ii+1)+' up'}>↑</button><button type="button" className={small} disabled={ii+1===arr(section.items).length} onClick={()=>moveItem(si,ii,1)} aria-label={'Move item '+(ii+1)+' down'}>↓</button></div></div>
 <TextField label="Inspection item" value={item.itemName} onChange={v=>updateItem(si,ii,{...item,itemName:v})}/>
 <div className="grid gap-2 sm:grid-cols-2"><SelectField label="Input type" value={item.inputType} options={opts(types)} onChange={v=>updateItem(si,ii,{...item,inputType:v,validation:v==='NUMERIC'?'RANGE':'NONE'})}/><TextField label="Unit" value={item.unit} onChange={v=>updateItem(si,ii,{...item,unit:v})}/></div>
 {item.inputType==='NUMERIC'&&<Limits data={item} onChange={v=>updateItem(si,ii,v)}/>}
 {item.inputType==='DROPDOWN'&&<div className="grid gap-2 sm:grid-cols-2"><TextField label="Options (comma separated)" value={Array.isArray(item.options)?item.options.join(','):''} onChange={v=>updateItem(si,ii,{...item,options:v.split(',').map(x=>x.trim())})}/><TextField label="Passing options (comma separated)" value={Array.isArray(item.passingOptions)?item.passingOptions.join(','):''} onChange={v=>updateItem(si,ii,{...item,passingOptions:v.split(',').map(x=>x.trim()).filter(Boolean)})}/></div>}
 <div className="flex gap-4 flex-wrap"><Check label="Mandatory" checked={item.mandatory===true} onChange={v=>updateItem(si,ii,{...item,mandatory:v})}/><Check label="Active item" checked={item.active!==false} onChange={v=>updateItem(si,ii,{...item,active:v})}/></div></div>)}
 <button type="button" className={small} disabled={activeCount>=8} onClick={()=>replaceSection(si,{...section,items:[...arr(section.items),{id:'item-'+crypto.randomUUID(),itemName:'',inputType:'GOOD / NOT GOOD',validation:'NONE',displayOrder:arr(section.items).length+1,mandatory:true,active:true}]})}>+ Add inspection item</button></section>)}
 <button type="button" className={small} onClick={()=>set('sections',[...sections,{id:'section-'+crypto.randomUUID(),name:'New section',displayOrder:sections.length+1,items:[]}])}>+ Add section</button>
 </>}
 {kind==='catalogStandards'&&<>
 <h2 className="font-semibold">Engineering standard details</h2>
 <TextField label="Standard profile name" value={data.name} onChange={v=>set('name',v)}/>
 <div className="grid gap-2 sm:grid-cols-2"><TextField label="Unit model" value={data.unitModel} list="master-unit-models" onChange={v=>set('unitModel',v)}/><SelectField label="Linked checksheet" value={data.templateId} options={templateOptions} onChange={v=>{if(standards.length&&!window.confirm('Change the template and clear its old item overrides?'))return;onChange({...data,templateId:v,checkingPointStandards:[]});}}/></div>
 <Notes value={data.notes} onChange={v=>set('notes',v)}/>
 <h3 className="font-semibold">Model-specific acceptance limits</h3>
 <p className="text-xs text-slate-500">Inherited values come from the shared checksheet. Override only the verified limits for this model.</p>
 {!template&&<p className="text-sm">Select a checksheet to view its inspection items.</p>}
 {templateItems.filter(i=>i.active!==false).map(item=>{const rule=overlay(item.id);return <div key={item.id} className="rounded border bg-slate-50 p-3 space-y-2"><strong className="text-sm">{item.itemName}</strong><p className="text-xs text-slate-600">{item.inputType} · {item.unit||'No unit'} · {item.validation||'NONE'}{item.minimumValue!=null?' · min '+item.minimumValue:''}{item.maximumValue!=null?' · max '+item.maximumValue:''}</p><Check label="Override for this model" checked={!!rule} onChange={v=>putOverlay(item.id,v?{itemId:item.id,itemName:item.itemName,unit:item.unit??'',validationType:item.validation??'NONE',mandatory:item.mandatory===true,...(item.minimumValue!=null?{minimumValue:item.minimumValue}:{}),...(item.maximumValue!=null?{maximumValue:item.maximumValue}:{}),...(item.targetValue!=null?{targetValue:item.targetValue}:{}),...(item.toleranceValue!=null?{toleranceValue:item.toleranceValue}:{})}:undefined)}/>
 {rule&&<><TextField label="Unit" value={rule.unit} onChange={v=>putOverlay(item.id,{...rule,unit:v})}/>{item.inputType==='NUMERIC'&&<Limits data={rule} profile onChange={v=>putOverlay(item.id,v)}/>}<Check label="Mandatory for this model" checked={rule.mandatory??item.mandatory??false} onChange={v=>putOverlay(item.id,{...rule,mandatory:v})}/></>}</div>;})}
 {standards.filter(r=>!templateItems.some(i=>i.id===r.itemId&&i.active!==false)).map(r=><div key={r.itemId} className="rounded border border-amber-300 p-2 text-sm">Unmatched override: {r.itemName??r.itemId} <button type="button" className={small} onClick={()=>putOverlay(r.itemId)}>Remove override</button></div>)}
 {['maxAllowableLoad','torqueLimits','vibrationThresholds','targetFlowRates'].some(k=>data[k]!=null)&&<p className="text-xs text-slate-500">Additional imported reference metadata is preserved when saving.</p>}
 </>}
 {kind==='catalogRelationships'&&<>
 <h2 className="font-semibold">Checksheet relationship</h2>
 <SelectField label="Product" value={data.productId} options={productOptions} onChange={v=>onChange({...data,productId:v,templateId:'',profileId:''})}/>
 <SelectField label="Process" value={data.process} options={opts(['GLT','Performance'])} onChange={v=>onChange({...data,process:v,templateId:'',profileId:''})}/>
 <SelectField label="Checksheet template" value={data.templateId} options={relTemplates.map(t=>({value:t.id,label:t.name}))} onChange={v=>onChange({...data,templateId:v,profileId:''})}/>
 <SelectField label="Engineering standard" value={data.profileId} options={relProfiles.map(p=>({value:p.id,label:p.name}))} onChange={v=>set('profileId',v)}/>
 <p className="text-xs text-slate-500">Approval publishes a new immutable revision. Existing JO revisions and testing history are retained.</p>
 </>}
 </fieldset>;
}
export function newMasterDraft(kind:string):Row{
 if(kind==='catalogProducts')return {active:true,unitModel:'',component:'',compGroup:'Engine',group:'Engine',category:'Engine',subGroup:null,code:'',modelName:''};
 if(kind==='catalogTemplates')return {name:'',compGroup:'Engine',process:'GLT',testStage:'GLT',sections:[],compatibleProductIds:[],notes:''};
 if(kind==='catalogStandards')return {name:'',templateId:'',unitModel:'',checkingPointStandards:[],notes:''};
 if(kind==='catalogRelationships')return {productId:'',process:'GLT',templateId:'',profileId:''};
 return {};
}
export function validateVisualMaster(kind:string,data:Row,links:Links,selectedId:string){
 const required=(v:unknown,label:string)=>{if(!text(v).trim())throw Error(label+' is required.');};
 if(kind==='catalogProducts'){
  required(data.unitModel,'Unit model');required(data.component,'Component');required(data.code,'Product code');required(data.modelName,'Display name');
  if(!compGroups.includes(data.compGroup)||data.group!==(data.compGroup==='Engine'?'Engine':'Power Train'))throw Error('Choose a valid component group.');
  const norm=(v:unknown)=>text(v).trim().toUpperCase().replace(/\s+/g,' ');
  const previous=links.products.find(p=>p.id===selectedId);
  const sameIdentity=previous?.active===true&&previous.group===data.group&&norm(previous.unitModel)===norm(data.unitModel)&&norm(previous.component)===norm(data.component);
  if(!sameIdentity&&data.active!==false&&links.products.some(p=>p.id!==selectedId&&p.active&&p.group===data.group&&norm(p.unitModel)===norm(data.unitModel)&&norm(p.component)===norm(data.component)))throw Error('An active product already has this receiving group, model and component.');
 }
 if(kind==='catalogTemplates'){
  required(data.name,'Checksheet name');if(!compGroups.includes(data.compGroup)||!['GLT','Performance'].includes(data.process))throw Error('Choose a group and process.');
  const items=arr(data.sections).flatMap(s=>{required(s.name,'Section name');return arr(s.items);});
  if(items.some(i=>i.active!==false&&!text(i.itemName).trim()))throw Error('Fill every active inspection item name.');
  const active=items.filter(i=>i.active!==false);if(active.length<1||active.length>8)throw Error('Use 1–8 active inspection items.');
  if(new Set(items.map(i=>i.id)).size!==items.length)throw Error('Duplicate inspection item IDs.');
  // Draft numeric limits can be completed by a model-specific profile before publication.
 }
 if(kind==='catalogStandards'){
  required(data.name,'Standard profile name');required(data.unitModel,'Unit model');required(data.templateId,'Linked checksheet');
  if(!links.templates.some(t=>t.id===data.templateId))throw Error('Select an existing checksheet.');
  const rules=arr(data.checkingPointStandards);if(new Set(rules.map(r=>r.itemId)).size!==rules.length)throw Error('Duplicate item overrides.');
  // Incomplete drafts are allowed; compileFields enforces all engineering limits at publish time.
 }
 if(kind==='catalogRelationships'){
  const p=links.products.find(p=>p.id===data.productId);const t=links.templates.find(t=>t.id===data.templateId);const s=links.profiles.find(s=>s.id===data.profileId);
  if(!p?.active||!t||!s||t.compGroup!==p.compGroup||t.process!==data.process||s.templateId!==t.id||s.unitModel!==p.unitModel)throw Error('Select matching product, process, checksheet and model-specific standard.');
  compileFields({sections:t.sections},s);
 }
}
