// SPDX-License-Identifier: Apache-2.0
import {parseJson} from './json.mjs';
import {readFileSync,writeFileSync,mkdirSync,renameSync,rmSync,existsSync,lstatSync,readdirSync,copyFileSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {randomUUID} from 'node:crypto';
import {hash,stateHash,recordHash,loadRecords,writeRecords,validateRecords,directories} from './catalog.mjs';
export function applyReview({review,data,mapping,decision}) {
  const bytes=readFileSync(join(review,'report.json')),report=parseJson(bytes);
  if(decision.approved!==true || !decision.reviewer?.trim() || !decision.rightsBasis?.trim())throw new Error('Explicit review approval, reviewer and rightsBasis are required');
  if(hash(bytes)!==decision.reportSha256)throw new Error('Review report hash changed');
  if(report.format!=='fddm-review' || report.version!==1 || report.conflicts.length)throw new Error('Unsupported review or unresolved conflicts');
  const mapBytes=readFileSync(join(review,'mapping.next.json'));
  if(!report.mappingSha256 || hash(mapBytes)!==report.mappingSha256)throw new Error('Mapping hash mismatch');
  const current=loadRecords(data);if(stateHash(current)!==report.baseStateSha256)throw new Error('Review is stale; regenerate against current data');
  const all=new Map(current.map(r=>[r.id,r])),seen=new Set();
  for(const change of report.changes) {
    if(seen.has(change.id) || change.id!==change.record.id)throw new Error('Duplicate or inconsistent change ID');seen.add(change.id);
    const old=all.get(change.id);
    if((change.action==='create' && old) || (change.action==='update' && !old) || !['create','update'].includes(change.action))throw new Error('Invalid change action');
    if((old?recordHash(old):null)!==change.baseRecordSha256)throw new Error('Review base record hash mismatch');
    all.set(change.id,change.record);
  }
  const records=[...all.values()];validateRecords(records,{previousRecords:current});
  const map=parseJson(mapBytes);
  if(map.version!==1 || !map.entries)throw new Error('Invalid mapping');
  for(const entry of Object.values(map.entries))if(!all.has(entry.id))throw new Error('Mapping references absent record');
  const target=resolve(data),mapPath=resolve(mapping),stamp=randomUUID();
  if(lstatSync(target).isSymbolicLink() || (existsSync(mapPath)&&lstatSync(mapPath).isSymbolicLink()))throw new Error('Symlink target is not allowed');
  const staged=`${target}.review-${stamp}`,backup=`${target}.backup-${stamp}`,mapTemp=`${mapPath}.${stamp}.tmp`;
  const oldMap=existsSync(mapPath)?readFileSync(mapPath):null;let swapped=false;
  try {
    for(const dir of Object.values(directories))mkdirSync(join(staged,dir),{recursive:true});writeRecords(staged,records);
    function keepNotes(from,to) {
      for(const name of readdirSync(from)) {
        const file=join(from,name),dest=join(to,name);
        if(lstatSync(file).isDirectory()) {mkdirSync(dest,{recursive:true});keepNotes(file,dest);}
        else if(name==='README.md'||name==='.gitkeep')copyFileSync(file,dest);
      }
    }
    keepNotes(target,staged);
    mkdirSync(dirname(mapPath),{recursive:true});writeFileSync(mapTemp,mapBytes);
    renameSync(target,backup);swapped=true;renameSync(staged,target);renameSync(mapTemp,mapPath);
  }catch(error) {
    if(swapped){rmSync(target,{recursive:true,force:true});renameSync(backup,target);}
    if(oldMap)writeFileSync(mapPath,oldMap);else rmSync(mapPath,{force:true});throw error;
  }finally {rmSync(staged,{recursive:true,force:true});rmSync(mapTemp,{force:true});}
  rmSync(backup,{recursive:true,force:true});
  return {records:records.length,changes:report.changes.length};
}
