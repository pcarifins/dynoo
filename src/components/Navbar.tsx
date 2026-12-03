import type {ReactNode} from 'react';
import type {StaffRole} from '../types';
export function Navbar({role,stationOnly,view,select,hub,account,connection}:{role:StaffRole;stationOnly:boolean;view:string;select:(v:string)=>void;hub:()=>void;account:ReactNode;connection:string}){
  const tabs=role==='operator'?[['station',stationOnly?'Testing Workspace':'GLT Workspace'],['pipeline','JO Pipeline'],...(stationOnly?[]:[['dashboard','Dashboard']])]:
    [['dashboard','Dashboard'],['pipeline','JO Pipeline'],['glt','GLT queue'],['performance','Performance queue']];
  if(role==='admin'||role==='supervisor') tabs.push(['supervisor','Allocation'],['retest','Retest Review']);
  if(role==='admin'||role==='qaMaster') tabs.push(['qamaster','Admin Center']);
  tabs.push(['capacity','Capacity']);
  return <header className="bg-white border-b border-slate-200"><div className="max-w-7xl mx-auto px-3 py-2 flex flex-wrap items-center gap-x-4 gap-y-2">
    <b className="text-lg">DynoDyn</b><span role="status" className="text-xs">{connection}</span>
    <div className="ml-auto flex items-center gap-3 text-sm">{role!=='operator' && <button onClick={hub}>Stations</button>}{account}</div>
    <nav aria-label="Workspace" className="w-full flex flex-wrap gap-1">{tabs.map(([id,label])=><button key={id} onClick={()=>select(id)}
      className={'rounded px-2 py-1 text-sm '+(view===id?'bg-slate-900 text-white':'hover:bg-slate-100')}>{label}</button>)}</nav>
  </div></header>
}
