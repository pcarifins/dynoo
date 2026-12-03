import {doc,runTransaction,serverTimestamp,type Firestore} from 'firebase/firestore';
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
  {code:'TB-CYL',name:'Cylinder Bench',specialization:'Cylinder & Suspension — direct Performance route',receiving:'Cylinder & Suspension'},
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
  if(product.compGroup==='Cylinder' && issues.length===0)issues.push('Standard direct route: TB-CYL.');
  return {rooms,issues};
}
// Standard routing is based on the imported Performance relationship; explicit exceptions override it.
export function standardRoomCodes(product:Pick<Product,'unitModel'|'component'|'compGroup'|'active'>, relation?:{compatibleLineIds?:unknown}):string[]{
  if(!product.active || (product.unitModel==='WA600-3' && product.component==='TORQUE CONVERTER') ||
    (product.unitModel==='HD785-7' && /^AXLE ASSY FRONT (LEFT|RIGHT)$/.test(product.component)))return [];
  if(product.compGroup==='Cylinder')return /CYLINDER|SUSPENSION/.test(product.component)?['TB-CYL']:[];
  const allowed=product.compGroup==='Engine'?['D1','D2','D3']:product.compGroup==='PT-PPM'?['TB1','TB2','TB3','MB']:[];
  return Array.isArray(relation?.compatibleLineIds)?[...new Set(relation.compatibleLineIds.map(id=>lines[String(id)]).filter(code=>allowed.includes(code)))]:[];
}
export const compatibilityDraftKind='ROOM_COMPATIBILITY_DRAFT';
export const compatibilityDraftId=(id:string)=>'compat-'+id;
export async function approveRoomProposal(db:Firestore, productId:string, rev:number, uid:string){
  await runTransaction(db,async tx=>{
    const draft=(await tx.get(doc(db,'catalogRelationships',compatibilityDraftId(productId)))).data();
    const product=(await tx.get(doc(db,'catalogProducts',productId))).data();
    if(!product?.active || draft?.revision!==rev || draft.kind!==compatibilityDraftKind) throw new Error('Import the active product and reload its saved proposal.');
    const codes=draft.proposedStationCodes;
    if(!Array.isArray(codes)||!codes.length||codes.some(code=>!performanceRooms.includes(code)) ||
       (product.compGroup==='Cylinder' && (codes.length!==1||codes[0]!=='TB-CYL'))) throw new Error('Select valid performance stations for this product.');
    tx.set(doc(db,'roomApprovals',productId),{productId,stationCodes:codes,proposalRevision:rev,approvedBy:uid,approvedAt:serverTimestamp()});
  });
}
export type ReceivingProduct=Product & {source:'live'|'reference'};
export function receivingProducts(live:Product[],group:'Engine'|'Power Train',manual:boolean,direct=false):ReceivingProduct[]{
  // Live records, including disabled records, take precedence over bundled reference data.
  const rows=new Map<string,ReceivingProduct>();
  if(manual)for(const p of referenceProducts)rows.set(p.id,{...p,source:'reference'});
  for(const p of live)rows.set(p.id,{...p,source:'live'});
  return [...rows.values()].filter(p=>p.active===true&&p.group===group&&(direct?p.compGroup==='Cylinder':p.compGroup===(group==='Engine'?'Engine':'PT-PPM'))&&typeof p.unitModel==='string'&&typeof p.component==='string')
    .sort((a,b)=>a.unitModel.localeCompare(b.unitModel)||a.component.localeCompare(b.component)||a.id.localeCompare(b.id));
}
