import {jsPDF} from 'jspdf';
import {autoTable} from 'jspdf-autotable';
import {formatFirestoreTimestamp} from './db';
import type {JobOrder,TestingAttempt} from '../types';
export async function downloadInspectionRecord(job:JobOrder,attempt:TestingAttempt,session:()=>boolean){
 const pdf=new jsPDF({orientation:'portrait',unit:'mm',format:'a4',compress:true});
 pdf.setFontSize(16);pdf.setTextColor('#142e50');pdf.text('DY NODYN | INSPECTION RECORD'.replace('DY NO','DYNO'),14,17);
 pdf.setFontSize(9);pdf.setTextColor('#475569');pdf.text('Recorded attempt - not a testing certificate',14,24);
 autoTable(pdf,{startY:29,theme:'grid',head:[['Record','Value']],body:[['JO',job.joNumber],['Model / component',job.model+' / '+job.componentName],['Process / attempt',attempt.testType+' / '+attempt.attemptNumber],['Station / operator',attempt.stationCode+' / '+attempt.operator],['Started WITA',formatFirestoreTimestamp(attempt.startedAt)],['Finished WITA',formatFirestoreTimestamp(attempt.finishedAt)],['Judgment',attempt.overallResult],['Evidence type',attempt.inspectionMode==='manual'?'Manual paper judgment':attempt.sheetRevisionId??'Legacy checksheet']],headStyles:{fillColor:[20,46,80]},styles:{fontSize:9,overflow:'linebreak'}});
 const body=Object.entries(attempt.measurements??{}).map(([key,m])=>[key,String(m.value),m.unit??'',m.min===undefined?'':String(m.min),m.max===undefined?'':String(m.max),m.result]);
 if(body.length)autoTable(pdf,{head:[['Check point','Actual','Unit','Min','Max','Result']],body,theme:'grid',headStyles:{fillColor:[20,46,80]},styles:{fontSize:8,overflow:'linebreak'}});
 autoTable(pdf,{head:[['Observation / manual readings']],body:[[attempt.notes||'No observation recorded.']],theme:'grid',headStyles:{fillColor:[20,46,80]},styles:{fontSize:9,overflow:'linebreak'}});
 if(!session())throw Error('Sign-in session changed.');
 pdf.save('DynoDyn-Inspection-'+job.joNumber.replace(/[^A-Za-z0-9_-]/g,'-')+'-'+attempt.testType+'-'+attempt.attemptNumber+'.pdf');
}
