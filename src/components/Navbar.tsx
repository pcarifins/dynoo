import {ThemeToggle} from './Theme';
import type {ReactNode} from 'react';
import type {StaffRole} from '../types';
export function Navbar({role,stationOnly,view,select,hub,account,connection}:{role:StaffRole;stationOnly:boolean;view:string;select:(v:string)=>void;hub:()=>void;account:ReactNode;connection:string}){
  const tabs=role==='operator'?[['station',stationOnly?'My Workbench':'GLT Workspace'],['pipeline','JO Pipeline']]:
    role==='qaMaster'?[['qamaster','Master Data'],['pipeline','JO Pipeline'],['dashboard','Quality Metrics']]:
    role==='supervisor'?[['dashboard','Dashboard'],['supervisor','Allocation'],['pipeline','JO Pipeline'],['analytics','Analytics']]:
    role==='monitoring'?[['dashboard','Dashboard'],['pipeline','JO Pipeline']]:
    [['dashboard','Dashboard'],['pipeline','JO Pipeline'],['glt','GLT queue'],['performance','Performance queue']];
  if(role==='admin') tabs.push(['supervisor','Allocation'],['retest','Retest Review']);
  if(role==='admin') tabs.push(['qamaster','Admin Center']);
  if(role==='admin') tabs.push(['capacity','Capacity']);
  const activeView=role==='operator'&&(view==='glt'||view==='performance')?'station':role==='supervisor'&&view==='capacity'?'dashboard':role==='qaMaster'&&view==='capacity'?'dashboard':role==='qaMaster'&&view==='administration'?'qamaster':role==='supervisor'&&view==='retest'?'supervisor':view;
  return <header className="bg-[#142e50] text-white border-b border-slate-700 shadow-sm"><div className="max-w-7xl mx-auto px-4 py-3 flex flex-wrap items-center gap-x-4 gap-y-2">
    <b className="text-xl tracking-tight">DynoDyn <span className="text-slate-300 text-xs">V2.1</span></b><span role="status" className="text-xs rounded-full border border-slate-500 px-2 py-1">{connection}</span>
    <div className="ml-auto flex items-center gap-3 text-sm">{role!=='operator' && <button onClick={hub}>Stations</button>}{(role==='monitoring'||role==='qaMaster')&&<button onClick={()=>select('capacity')}>Capacity</button>}<ThemeToggle/>{account}</div>
    <nav aria-label="Workspace" className="w-full flex flex-wrap gap-1">{tabs.map(([id,label])=><button key={id} aria-current={activeView===id?'page':undefined} onClick={()=>select(id)}
      className={'rounded-lg px-3 py-2 text-sm font-medium '+(activeView===id?'bg-white text-slate-900':'text-slate-100 hover:bg-slate-700')}>{label}</button>)}</nav>
  </div></header>
}
