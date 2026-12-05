import {jsPDF} from 'jspdf';
import {autoTable} from 'jspdf-autotable';
import {formatFirestoreTimestamp} from './db';
import type {JobOrder,TestingAttempt,InspectionApproval} from '../types';
import type {Field} from './checksheets';

const regular=new URL('../assets/certificate/NotoSans-Regular.ttf',import.meta.url);
const bold=new URL('../assets/certificate/NotoSans-Bold.ttf',import.meta.url);
async function fontData(url:URL){const r=await fetch(url);if(!r.ok)throw Error('PDF font unavailable.');const bytes=new Uint8Array(await r.arrayBuffer());let str='';for(let i=0;i<bytes.length;i+=8192)str+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(str);}
const navy='#142e50', green='#17663b', red='#a61b29';
function time(v:unknown){return formatFirestoreTimestamp(v as TestingAttempt['finishedAt'])+' WITA';}
export async function downloadInspectionRecord(job:JobOrder,attempt:TestingAttempt,session:()=>boolean,approval?:InspectionApproval,fields:Field[]=[]){
 const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 const [r,b]=await Promise.all([fontData(regular),fontData(bold)]);
 pdf.addFileToVFS('NotoSans-Regular.ttf',r);pdf.addFileToVFS('NotoSans-Bold.ttf',b);pdf.addFont('NotoSans-Regular.ttf','Noto','normal');pdf.addFont('NotoSans-Bold.ttf','Noto','bold');pdf.setFont('Noto','normal');
 pdf.setProperties({title:'Inspection Record | '+job.joNumber,subject:'Recorded testing attempt; supervisor review status'});
 const left=14,right=14,width=182;
 const text=(v:string,x:number,y:number,size=9,bold=false,color=navy)=>{pdf.setFont('Noto',bold?'bold':'normal');pdf.setFontSize(size);pdf.setTextColor(color);pdf.text(v,x,y);};
 const heading=(v:string,y:number)=>text(v,left,y,11,true);
 const common={margin:{left,right,top:21,bottom:18},theme:'grid' as const,styles:{font:'Noto',fontSize:8.5,cellPadding:2.2,overflow:'linebreak' as const,valign:'middle' as const,lineColor:[176,186,199] as [number,number,number]},headStyles:{fillColor:[20,46,80] as [number,number,number],textColor:255,fontStyle:'bold' as const},showHead:'everyPage' as const};
 const finalY=()=>((pdf as unknown as {lastAutoTable:{finalY:number}}).lastAutoTable.finalY);
 const need=(y:number,h:number)=>{if(y+h>277){pdf.addPage();return 24;}return y;};
 pdf.setFont('Noto','bold');pdf.setFontSize(12);pdf.setTextColor(navy);pdf.text('PT KOMATSU REMANUFACTURING ASIA',105,18,{align:'center'});
 pdf.setFontSize(14);pdf.text('HASIL UJI INSPEKSI PRODUK',105,28,{align:'center'});pdf.setFont('Noto','normal');pdf.setFontSize(10);pdf.text('PRODUCT QUALITY INSPECTION RECORD',105,34,{align:'center'});
 pdf.setDrawColor(navy);pdf.setLineWidth(.5);pdf.line(left,39,196,39);
 heading('PRODUCT INFORMATION',46);
 const data=[['Nama Produk / Product',job.componentName],['Job Order',job.joNumber],['Machine Model',job.model],['Serial Number',job.serialNumber||'Not recorded'],['Process / Attempt',attempt.testType+' / #'+attempt.attemptNumber],['Workstation',attempt.stationCode+' - '+attempt.stationName],['Tanggal Pengujian / Test finish',time(attempt.finishedAt)],['Template / Revision',attempt.sheetRevisionId??attempt.templateVersion??'Manual / legacy']];
 autoTable(pdf,{...common,startY:49,body:data,columnStyles:{0:{cellWidth:64,fontStyle:'bold'},1:{cellWidth:118}},showHead:'never'});
 let y=need(finalY()+8,25);heading('HASIL PENGUJIAN '+attempt.testType.toUpperCase(),y);
 const byId=new Map(fields.map(f=>[f.id,f]));
 const entries=Object.entries(attempt.measurements??{});
 const ordered=fields.length?[...fields.map(f=>[f.id,attempt.measurements?.[f.id]] as const),...entries.filter(([id])=>!byId.has(id))]:entries;
 function standard(f:Field|undefined,m:TestingAttempt['measurements'][string]|undefined){const min=f?f.min:m?.min,max=f?f.max:m?.max;const unit=f?.unit??m?.unit??'';if(min!=null&&max!=null)return min===max?'= '+min+' '+unit:min+' - '+max+' '+unit;if(min!=null)return 'Min. '+min+' '+unit;if(max!=null)return 'Max. '+max+' '+unit;if(f?.kind==='judgment')return 'GOOD / NG';if(f?.kind==='dropdown')return f.passing.length?'Accept: '+f.passing.join(', '):'Valid selection';return 'Not recorded';}
 const body=ordered.map(([key,m])=>{const f=byId.get(key);return [f?.label??key.replaceAll('_',' '),standard(f,m),m?String(m.value)+(m.unit?' '+m.unit:''):'Not recorded',m?.result??'N/A'];});
 if(body.length)autoTable(pdf,{...common,startY:y+3,head:[['Parameter Uji','Spesifikasi Standar','Hasil Uji Aktual','Status']],body,columnStyles:{0:{cellWidth:60},1:{cellWidth:52},2:{cellWidth:45},3:{cellWidth:25,halign:'center',fontStyle:'bold'}},didParseCell:ctx=>{if(ctx.section==='body'&&ctx.column.index===3){ctx.cell.styles.textColor=ctx.cell.raw==='GOOD'?green:ctx.cell.raw==='NG'?red:'#64748b';}}});
 else autoTable(pdf,{...common,startY:y+3,body:[['Manual inspection: structured measurements were not recorded. Refer to the observation and official paper checksheet.']]});
 y=need(finalY()+8,25);heading('KESIMPULAN / CONCLUSION',y);
 const conclusion=attempt.overallResult==='GOOD'?'Hasil inspeksi tercatat GOOD.':'Hasil inspeksi tercatat NOT GOOD (NG).';
 autoTable(pdf,{...common,startY:y+3,body:[[conclusion+(attempt.inspectionMode==='manual'?' Manual judgment; not a verified digital certificate.':' Recorded attempt result, not a final product release certificate.')],[attempt.notes||'No observation recorded.']],styles:{...common.styles,fontSize:8.5}});
 y=need(finalY()+8,48);heading('SYSTEM APPROVAL / PERSETUJUAN',y);
 const stamp=(x:number,caption:string,status:string,name:string,date:string,ok:boolean)=>{const c=ok?green:'#64748b';pdf.setDrawColor(c);pdf.setLineWidth(.55);pdf.roundedRect(x,y+5,87,36,2,2,'S');text(caption,x+4,y+11,8,true);text(status,x+4,y+18,11,true,c);pdf.setFont('Noto','normal');pdf.setFontSize(8);pdf.setTextColor(navy);const lines=pdf.splitTextToSize(name,79).slice(0,2);pdf.text(lines,x+4,y+24);text(date,x+4,y+34,7,false);};
 stamp(left,'DIBUAT OLEH / QC PRODUCT TEST',attempt.operatorUid&&attempt.finishedAt?'SYSTEM SUBMITTED':'UNVERIFIED RECORD',attempt.operator||'Not recorded',time(attempt.finishedAt),!!attempt.operatorUid&&!!attempt.finishedAt);
 stamp(left+95,'DISETUJUI OLEH / QC SUPERVISOR',approval?'SYSTEM APPROVED':'PENDING APPROVAL',approval?.approvedBy??'Not yet approved',approval?time(approval.approvedAt):'No recorded approval',!!approval);
 for(let p=1;p<=pdf.getNumberOfPages();p++){pdf.setPage(p);pdf.setDrawColor(navy);pdf.setLineWidth(.65);pdf.rect(8,8,194,281);pdf.setLineWidth(.2);pdf.rect(9.4,9.4,191.2,278.2);text('DynoDyn · Recorded inspection · '+job.joNumber,14,284,7);text(p+' / '+pdf.getNumberOfPages(),184,284,7);}
 if(!session())throw Error('Sign-in session changed.');pdf.save('DynoDyn-Inspection-'+job.joNumber.replace(/[^A-Za-z0-9_-]/g,'-')+'-'+attempt.testType+'-'+attempt.attemptNumber+'.pdf');
}
