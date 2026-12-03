import type {ReactNode} from 'react';
import type {StaffRole} from '../types';
export function Navbar({role,stationOnly,view,select,hub,account,connection}:{role:StaffRole;stationOnly:boolean;view:string;select:(v:string)=>void;hub:()=>void;account:ReactNode;connection:string}){
  const tabs=role==='operator'?[['station',stationOnly?'Testing Workspace':'GLT Workspace'],['pipeline','JO Pipeline'],...(stationOnly?[]:[['dashboard','Dashboard']])]:
    [['dashboard','Dashboard'],['pipeline','JO Pipeline'],['glt','GLT queue'],['performance','Performance queue']];
  if(role==='admin'||role==='supervisor') tabs.push(['supervisor','Allocation'],['retest','Retest Review']);
  if(role==='admin'||role==='qaMaster') tabs.push(['qamaster','Admin Center']);
  tabs.push(['capacity','Capacity']);
  return <header className="bg-[#102b49] text-white border-b-4 border-amber-400 shadow-sm"><div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
    <b className="text-xl tracking-tight">DynoDyn <span className="text-amber-300 text-xs">V2.1</span></b><span role="status" className="text-xs rounded-full border border-slate-400 px-2 py-1">{connection}</span>
    <div className="ml-auto flex items-center gap-3 text-sm">{role!=='operator' && <button onClick={hub}>Stations</button>}{account}</div>
    <nav aria-label="Workspace" className="w-full flex flex-wrap gap-1">{tabs.map(([id,label])=><button key={id} onClick={()=>select(id)}
      className={'rounded-lg px-3 py-2 text-sm font-medium '+(view===id?'bg-amber-300 text-[#102b49]':'hover:bg-white/15')}>{label}</button>)}</nav>
  </div></header>
}
