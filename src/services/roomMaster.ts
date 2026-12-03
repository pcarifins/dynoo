import source from '../data/reference/aquality-catalog.json';
import type { Product } from './checksheets';

export const roomMaster = [
  {code:'GLT-E',name:'GLT Engine',specialization:'Engine Assy — GLT',receiving:'Engine'},
  {code:'GLT-PT',name:'GLT Power Train',specialization:'PT-PPM — GLT',receiving:'PT-PPM'},
  {code:'D1',name:'Dyno 1',specialization:'Engine Assy — model capability pending',receiving:null},
  {code:'D2',name:'Dyno 2',specialization:'Engine Assy — model capability pending',receiving:null},
  {code:'D3',name:'Dyno 3',specialization:'Engine Assy — model capability pending',receiving:null},
  {code:'TB1',name:'Test Bench 1',specialization:'Pump, Motor, Swing Machinery, Brake',receiving:null},
  {code:'TB2',name:'Test Bench 2',specialization:'Transmission, Torqflow, Power Module, PTO',receiving:null},
  {code:'TB3',name:'Test Bench 3',specialization:'Final Drive, Axle, Differential, Brake',receiving:null},
  {code:'TB-CYL',name:'Cylinder Bench',specialization:'Cylinder & Suspension — direct route pending',receiving:'Cylinder (pending Package C)'},
  {code:'MB',name:'Mobile Bench',specialization:'Final Drive, Axle, Differential, Brake, PTO',receiving:null},
] as const;
export const performanceRooms=roomMaster.filter(r=>!r.code.startsWith('GLT')).map(r=>r.code);
const lines:Record<string,string>={'dyno-1':'D1','dyno-2':'D2','dyno-3':'D3','tb-1':'TB1','tb-2':'TB2','tb-3':'TB3','tb-4-cyl':'TB-CYL','mobile-tb':'MB'};
export const referenceProducts=source.products as Product[];
export const unitModelMaster=[...new Set(referenceProducts.map(p=>p.unitModel))].sort();
export const referenceCommit=source.referenceCommit;
export function compatibilityReference(product:Product){
  const relation=source.relationships.find(r=>r.productId===product.id);
  const rooms=[...new Set((relation?.compatibleLineIds??[]).map(id=>lines[id]).filter(Boolean))];
  const issues:string[]=[];
  if(product.compGroup==='Engine')issues.push('Individual Dyno model capability requires confirmation.');
  if(product.unitModel==='WA600-3'&&product.component==='TORQUE CONVERTER')issues.push('WA600-3 torque converter room exception.');
  if(product.unitModel==='HD785-7'&&/^AXLE ASSY FRONT (LEFT|RIGHT)$/.test(product.component))issues.push('Front axle appears in both PT-PPM and Cylinder references.');
  if(product.compGroup==='Cylinder')issues.push('Direct Cylinder routing is not enabled in Package B.');
  return {rooms,issues};
}
export const compatibilityDraftKind='ROOM_COMPATIBILITY_DRAFT';
export const compatibilityDraftId=(id:string)=>'compat-'+id;
export type ReceivingProduct=Product & {source:'live'|'reference'};
export function receivingProducts(live:Product[],group:'Engine'|'Power Train',manual:boolean):ReceivingProduct[]{
  // Live records, including disabled records, take precedence over bundled reference data.
  const rows=new Map<string,ReceivingProduct>();
  if(manual)for(const p of referenceProducts)rows.set(p.id,{...p,source:'reference'});
  for(const p of live)rows.set(p.id,{...p,source:'live'});
  const cylinders=new Set(referenceProducts.filter(p=>p.compGroup==='Cylinder').map(p=>p.id));
  return [...rows.values()].filter(p=>p.active===true&&p.group===group&&p.compGroup!=='Cylinder'&&!cylinders.has(p.id)&&typeof p.unitModel==='string'&&typeof p.component==='string')
    .sort((a,b)=>a.unitModel.localeCompare(b.unitModel)||a.component.localeCompare(b.component)||a.id.localeCompare(b.id));
}
