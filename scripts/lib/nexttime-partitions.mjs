// SPDX-License-Identifier: Apache-2.0
import {validateSchema,validateRecords,stateHash,sorted,hash,jcs} from './catalog.mjs';
import {collectMediaFiles} from './media.mjs';
import {validatePublicMediaContent} from './nexttime-media.mjs';

export const LIMITS=Object.freeze({manifest:16*1024*1024,package:4*1024**3,blob:2*1024**3,entries:20000,events:2000,memories:5000,fragments:100000});
export const privateMediaPath=sha=>{if(!/^[0-9a-f]{64}$/.test(sha))throw new Error('Invalid blob hash');return `media/sha256/${sha.slice(0,2)}/${sha}`;};
export const partitionScope=content=>content.public?(content.private?'combined':'public_catalog'):'private_content';
export const partitionHashes=content=>Object.fromEntries(['public','private'].map(k=>[k,content[k]===null?null:hash(jcs(content[k]))]));
export function makePublicPartition(records) {
 validateRecords(records);
 return {format:'nexttime.public-partition',schemaVersion:1,datasetId:'fddm',coverage:'full',recordSetSha256:stateHash(records),records:sorted(structuredClone(records))};
}
function unique(items,label) {
 const map=new Map();for(const item of items){if(map.has(item.id))throw new Error(`Duplicate ${label} ID`);map.set(item.id,item);}return map;
}
function privateFiles(content) {
 const files=new Map();
 for(const asset of content.assets) {
  const next={sha256:asset.blobSha256,bytes:asset.bytes,mimeType:asset.mimeType},old=files.get(next.sha256);
  if(asset.bytes>LIMITS.blob)throw new Error('Private blob exceeds byte limit');
  if(old && ['bytes','mimeType','width','height','durationMs'].some(k=>old.asset[k]!==asset[k]))throw new Error('Conflicting metadata for shared private blob');
  files.set(next.sha256,{entry:next,asset});
 }
 return [...files.values()].map(x=>x.entry).sort((a,b)=>a.sha256.localeCompare(b.sha256));
}
export function validatePrivatePartition(partition) {
 validateSchema(partition,'urn:nexttime:schema:private-partition:v1');
 const c=partition.content;
 if(c.events.length>LIMITS.events || c.memories.length>LIMITS.memories || c.assets.length>LIMITS.entries || c.memories.reduce((n,m)=>n+m.fragments.length,0)>LIMITS.fragments)throw new Error('Private content exceeds object limit');
 const entries=privateFiles(c);
 // Reuse existing scope restrictions, preserving legacy scope semantics.
 validateSchema({format:'nexttime.package',containerVersion:2,contentSchemaVersion:2,packageId:'00000000-0000-4000-8000-000000000000',createdAt:'2026-11-30T00:00:00Z',generator:{name:'validator',version:'1'},scope:partition.scope,rootEventIds:partition.rootEventIds,content:c,contentSha256:hash(jcs(c)),entries},'urn:nexttime:schema:package:v2:content:v2');
 validatePublicMediaContent(c);
 const authors=unique(c.authors,'author'),events=unique(c.events,'event'),memories=unique(c.memories,'memory');unique(c.overrides,'override');
 const roots=new Set(partition.rootEventIds);
 if(roots.size!==events.size || [...events.keys()].some(id=>!roots.has(id)))throw new Error('Root event IDs must match exported events');
 const author=id=>{if(id!==null && !authors.has(id))throw new Error('Missing author reference');};
 const attribution=list=>list.forEach(a=>author(a.authorId));
 const snapshots=new Map(c.publicSnapshots.map(s=>[jcs(s.reference),s.record]));
 // Adopted legacy snapshots are exact baselines, not a complete public catalog.
 // Their envelopes/hashes are checked above; unresolved catalog dependencies are
 // retained as IDs and must never be used to reconstruct canonical data.
 const baseline=(ref,kind)=>{if(!ref)return null;const r=snapshots.get(jcs(ref));if(!r || (kind && r.kind!==kind))throw new Error('Missing exact public baseline snapshot');return r;};
 for(const e of c.events) {author(e.authorId);baseline(e.publicRef,'event');unique(e.publicMedia,'event media usage');unique(e.fields.setlist,'setlist entry');}
 const fragmentIds=new Set();
 for(const m of c.memories) {
  author(m.authorId);attribution(m.attribution);if(!events.has(m.eventId))throw new Error('Memory references a missing event');unique(m.pendingMedia,'pending media usage');
  for(const f of m.fragments) {if(fragmentIds.has(f.id))throw new Error('Duplicate fragment ID');fragmentIds.add(f.id);attribution(f.attribution);unique(f.media,'fragment media usage');}
 }
 for(const a of c.assets){author(a.authorId);attribution(a.attribution);baseline(a.publicSource?.reference,'media');}
 for(const override of c.overrides) {
  author(override.authorId);const record=baseline(override.target);
  const pointers=new Set();for(const change of override.changes) {
   if(pointers.has(change.pointer))throw new Error('Duplicate override pointer');pointers.add(change.pointer);
   let current=record;for(const key of change.pointer.slice(1).split('/').map(x=>x.replace(/~1/g,'/').replace(/~0/g,'~'))) {if(current===null || typeof current!=='object' || !Object.hasOwn(current,key))throw new Error('Override pointer does not resolve in baseline');current=current[key];}
  }
 }
 const bindings=new Set();for(const b of c.eventBindings){author(b.authorId);if(!memories.has(b.memoryId)||!events.has(b.eventId))throw new Error('Missing event binding target');const key=`${b.authorId}/${b.memoryId}`;if(bindings.has(key))throw new Error('Duplicate event binding');bindings.add(key);}
 return partition;
}
export function expectedEntries(content) {
 const entries=[];
 if(content.public)for(const f of collectMediaFiles(content.public.records))entries.push({partition:'public',sha256:f.sha256,bytes:f.bytes,mimeType:f.mimeType});
 if(content.private)for(const f of privateFiles(content.private.content))entries.push({partition:'private',...f});
 entries.sort((a,b)=>a.partition.localeCompare(b.partition)||a.sha256.localeCompare(b.sha256));
 if(entries.length>LIMITS.entries)throw new Error('Too many package entries');return entries;
}
export function validatePartitionedContent(content) {
 validateSchema(content,'urn:nexttime:schema:content:v3');
 if(content.public) {
  const p=content.public;validateRecords(p.records);
  if(p.recordSetSha256!==stateHash(p.records))throw new Error('Public record set hash mismatch');
  if(jcs(p.records)!==jcs(sorted(p.records)))throw new Error('Public records must be sorted by ID');
 }
 if(content.private)validatePrivatePartition(content.private);
 expectedEntries(content);return content;
}
