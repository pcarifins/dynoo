import {testingStations} from './stationAccess';
export const bulkRoles=['operator','supervisor','qaMaster','monitoring'] as const;
export type BulkRole=typeof bulkRoles[number];
export type BulkStaffRow={name:string;email:string;role:BulkRole;stationCodes:string[]};
export const bulkHeader='Display name\tEmail\tRole\tWorkstations';
export function parseStaffRoster(raw:string):BulkStaffRow[]{
  const lines=raw.replace(/^\uFEFF/,'').split(/\r?\n/).filter(line=>line.trim());
  if(lines[0]?.trim().toLowerCase()===bulkHeader.toLowerCase())lines.shift();
  if(!lines.length)throw Error('Paste at least one staff row.');
  if(lines.length>50)throw Error('Maximum 50 staff per batch. Split larger rosters.');
  const seen=new Set<string>();
  return lines.map((line,i)=>{
    const [name,emailRaw,roleRaw,stationRaw='',...extra]=line.split('\t').map(s=>s.trim());
    const email=emailRaw?.toLowerCase();
    const role=bulkRoles.find(r=>r.toLowerCase()===roleRaw?.toLowerCase());
    const stationCodes=[...new Set(stationRaw.toUpperCase().split(/[;,\s]+/).filter(Boolean))];
    if(extra.length||!name||name.length>120||!email||email.length>254||!/^\S+@[^\s@]+\.[^\s@]+$/.test(email)||!role)throw Error('Row '+(i+1)+': enter name, valid unique email, supported role, and workstations (operators only).');
    if(seen.has(email))throw Error('Row '+(i+1)+': duplicate email in this batch.');
    if(role==='operator'?(!stationCodes.length||stationCodes.some(code=>!testingStations.includes(code))):stationCodes.length>0)throw Error('Row '+(i+1)+': invalid workstation authorization for '+role+'.');
    seen.add(email);return {name,email,role,stationCodes};
  });
}
export function initialStaffPassword(){
  // 24 random hex digits plus fixed character classes; never persist in Firestore.
  const random=crypto.getRandomValues(new Uint8Array(12));
  return 'Dd!7'+Array.from(random,x=>x.toString(16).padStart(2,'0')).join('');
}
