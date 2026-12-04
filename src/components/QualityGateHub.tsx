import { ShieldCheck, Gauge, ClipboardCheck, Wrench } from 'lucide-react';
import { workshopPreset } from '../services/bulkStaff';

const groups = [
  {name:'Command & Governance',icon:ShieldCheck,tone:'border-slate-200 bg-slate-50 text-slate-800',codes:['SPV','QM']},
  {name:'Engine Test Stations',icon:Gauge,tone:'border-blue-200 bg-blue-50 text-blue-900',codes:['D1','D2','D3','TB-CYL']},
  {name:'GLT Inspection Gates',icon:ClipboardCheck,tone:'border-emerald-200 bg-emerald-50 text-emerald-900',codes:['GLT-E','GLT-PT']},
  {name:'Power Train & Bench Stations',icon:Wrench,tone:'border-amber-200 bg-amber-50 text-amber-900',codes:['TB1','TB2','TB3','MB']},
] as const;

const labels: Record<string,string> = {
  SPV:'Supervisor', QM:'QA Master / Admin', D1:'DYNO 1', D2:'DYNO 2', D3:'DYNO 3',
  'TB-CYL':'TB Cylinder', 'GLT-E':'GLT Engine', 'GLT-PT':'GLT Power Train',
  TB1:'Test Bench 1', TB2:'Test Bench 2', TB3:'Test Bench 3', MB:'Motor Bench',
};

export function QualityGateHub({username, onChoose, disabled}:{
  username:string; onChoose:(username:string)=>void; disabled:boolean;
}) {
  return <section aria-label="Quality Gate Hub" className="space-y-4 min-w-0">
    <div><h2 className="text-2xl font-bold tracking-tight text-slate-900">Quality Gate Hub</h2>
      <p className="text-sm text-slate-600">12 operational terminals · Choose your workstation, then sign in.</p></div>
    <div className="grid gap-3 sm:grid-cols-2">
      {groups.map(group=><section key={group.name} aria-label={group.name} className="rounded-xl border border-slate-200 bg-white p-3 space-y-3">
        <h3 className="flex items-center gap-2 text-xs font-bold uppercase tracking-wide text-slate-700"><group.icon className="h-4 w-4 shrink-0"/>{group.name}</h3>
        <div className="grid grid-cols-2 gap-2">{group.codes.map(code=>{
          const account=workshopPreset.find(row=>code==='SPV'?row.role==='supervisor':code==='QM'?row.role==='qaMaster':row.stationCodes.includes(code));
          if(!account)return null;
          const selected=username.trim().toLowerCase()===account.username;
          return <button key={code} type="button" aria-label={'Select '+code} aria-pressed={selected} disabled={disabled}
            className={'rounded-lg border p-2 text-center min-w-0 transition-colors focus-visible:outline-2 focus-visible:outline-blue-600 disabled:opacity-50 '+group.tone+(selected?' ring-2 ring-blue-700':' hover:brightness-95')}
            onClick={()=>onChoose(account.username)}>
            <span className="block text-sm font-bold">{code}</span><span className="block text-xs">{labels[code]}</span>
          </button>;
        })}</div>
      </section>)}
    </div>
    <p className="text-xs text-slate-500">Terminal selection fills the username only. Your authenticated staff profile determines access. Monitoring is available within Supervisor and QA Master workspaces.</p>
  </section>;
}
