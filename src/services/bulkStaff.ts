import {testingStations} from './stationAccess';
export const bulkRoles=['operator','supervisor','qaMaster'] as const;
export type BulkRole=typeof bulkRoles[number];
export type BulkStaffRow={name:string;username:string;role:BulkRole;stationCodes:string[]};
export const usernameDomain='dynodyn.invalid';
export function normalizeUsername(raw:string){
  const username=raw.trim().toLowerCase();
  if(!/^[a-z0-9][a-z0-9._-]{2,39}$/.test(username))throw Error('Username must contain 3–40 letters, numbers, dots, underscores or hyphens.');
  return username;
}
export function authLogin(raw:string){
  const value=raw.trim();
  return value.includes('@')?value:normalizeUsername(value)+'@'+usernameDomain;
}
export const bulkHeader='Display label\tUsername\tRole\tWorkstations';
export const workshopPreset:BulkStaffRow[]=[
  ...([
    ['OPT GLT Eng','opt-glt-eng','GLT-E'],['OPT GLT PT','opt-glt-pt','GLT-PT'],
    ['OPT DYNO 1','opt-dyno-1','D1'],['OPT DYNO 2','opt-dyno-2','D2'],['OPT DYNO 3','opt-dyno-3','D3'],
    ['OPT TB CYL','opt-tb-cyl','TB-CYL'],['OPT TB 1','opt-tb-1','TB1'],['OPT TB 2','opt-tb-2','TB2'],['OPT TB 3','opt-tb-3','TB3'],['OPT MB','opt-mb','MB'],
  ] as const).map(([name,username,code]):BulkStaffRow=>({name,username,role:'operator',stationCodes:[code]})),
  {name:'Supervisor',username:'supervisor',role:'supervisor',stationCodes:[]},
  {name:'QA Master',username:'qa-master',role:'qaMaster',stationCodes:[]},
];
export function workshopRoster(){return [bulkHeader,...workshopPreset.map(r=>[r.name,r.username,r.role,r.stationCodes.join(';')].join('\t'))].join('\n');}
export function parseStaffRoster(raw:string):BulkStaffRow[]{
  const lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim());
  if(lines[0]?.trim().toLowerCase()===bulkHeader.toLowerCase())lines.shift();
  if(!lines.length)throw Error('Paste at least one account row.');
  if(lines.length>50)throw Error('Maximum 50 accounts per batch.');
  const seen=new Set<string>();
  return lines.map((line,i)=>{
    const [name,usernameRaw,roleRaw,stationRaw='',...extra]=line.split('\t').map(s=>s.trim());
    let username:string;
    try{username=normalizeUsername(usernameRaw??'');}catch{throw Error('Row '+(i+1)+': invalid username.');}
    const role=bulkRoles.find(r=>r.toLowerCase()===roleRaw?.toLowerCase());
    const stationCodes=[...new Set(stationRaw.toUpperCase().split(/[;,\s]+/).filter(Boolean))];
    if(extra.length||!name||name.length>120||!role)throw Error('Row '+(i+1)+': enter display label, username, supported role and workstations (operators only).');
    if(seen.has(username))throw Error('Row '+(i+1)+': duplicate username.');
    if(role==='operator'?(!stationCodes.length||stationCodes.some(code=>!testingStations.includes(code))):stationCodes.length>0)throw Error('Row '+(i+1)+': invalid workstation authorization for '+role+'.');
    seen.add(username);return {name,username,role,stationCodes};
  });
}
export function minimumStaffPasswordLength(privileged=false){return privileged?12:8;}
export function initialStaffPassword(privileged=false){
  // 32 unambiguous characters; uniform selection, no separators to type.
  const alphabet='23456789ABCDEFGHJKLMNPQRSTUVWXYZ';
  const random=crypto.getRandomValues(new Uint8Array(privileged?12:8));
  return 'Qa'+Array.from(random,value=>alphabet[value&31]).join('');
}
export function staffPasswordTable(rows:readonly {username:string;password?:string;status:string}[]){
  return ['Username\tInitial password',...rows.filter(r=>r.status==='Created'&&r.password).map(r=>r.username+'\t'+r.password)].join('\n');
}
