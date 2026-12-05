import type {JobOrder} from '../types';
// Queue positions are derived from actual waiting jobs, never the legacy 99 placeholder.
export function stationQueue(jobs:JobOrder[],code:string){
 if(!code)return [];
 return jobs.filter(j=>j.status==='In Performance'&&!j.activeTest&&j.assignedStationCode===code)
  .sort((a,b)=>(a.queueOrder||0)-(b.queueOrder||0)||(Date.parse(a.receiveDate)||0)-(Date.parse(b.receiveDate)||0)||a.id.localeCompare(b.id));
}
