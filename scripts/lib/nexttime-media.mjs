// SPDX-License-Identifier: Apache-2.0
import {validateRecords,validateSchema,recordHash,jcs} from './catalog.mjs';
import {stableId} from './importer.mjs';
import {collectMediaFiles,validateMediaMetadata} from './media.mjs';

const reference=(record,releaseVersion)=>({datasetId:'fddm',recordId:record.id,revision:record.revision,releaseVersion,recordSha256:recordHash(record)});

// Image projection only. The caller still builds the event fields and verifies the actual entry bytes.
export function projectPublicMedia(records,ownerId,{releaseVersion,variant='display'}={}) {
  validateRecords(records);
  if(!Number.isSafeInteger(releaseVersion) || releaseVersion<1)throw new Error('A verified public release version is required');
  if(!['display','thumbnail','original'].includes(variant))throw new Error('Unsupported image variant');
  const byId=new Map(records.map(r=>[r.id,r])),owner=byId.get(ownerId);
  if(!owner || !['event','album','artist'].includes(owner.kind))throw new Error('Expected a public media owner');
  const assets=[],publicMedia=[],snapshots=new Map(),links=[];let coverAssetId=null;
  const keep=record=>snapshots.set(record.id,{reference:reference(record,releaseVersion),record:structuredClone(record)});
  for(const usage of owner.data.media??[]) {
    const record=byId.get(usage.mediaId),d=record.data;
    if(d.availability==='link_only') {links.push({title:d.title,url:d.sourceUrl});continue;}
    if(d.availability!=='hosted')throw new Error('Withdrawn media cannot be exported');
    const file=d.files.find(f=>f.role===variant);if(!file)throw new Error(`Requested image variant unavailable: ${variant}`);
    const id=stableId(`fddm|media|${record.id}|${file.role}|${file.sha256}`);
    assets.push({id,authorId:null,revisionId:stableId(`fddm|media-revision|${recordHash(record)}|${file.role}`),createdAt:null,updatedAt:null,name:d.title,kind:'photo',mimeType:file.mimeType,blobSha256:file.sha256,bytes:file.bytes,width:file.width,height:file.height,durationMs:null,occurredAt:{precision:'unknown',value:null,timeZone:null},attribution:[{authorId:null,objectId:record.id,revisionId:null,description:d.rights.attribution,url:d.sourceUrl}],publicSource:{reference:reference(record,releaseVersion),variant:file.role}});
    publicMedia.push({id:stableId(`fddm|media-use|${owner.id}|${record.id}`),assetId:id,caption:usage.caption});
    if(owner.data.coverMediaId===record.id)coverAssetId=id;
    keep(record);for(const source of record.sources)keep(byId.get(source.sourceId));
  }
  assets.sort((a,b)=>a.id.localeCompare(b.id));
  return {assets,publicMedia,coverAssetId,publicSnapshots:[...snapshots.values()].sort((a,b)=>a.record.id.localeCompare(b.record.id)),links};
}

export function validatePublicMediaContent(content) {
  validateSchema(content,'urn:nexttime:schema:content:v2');
  const snapshots=new Map(),assets=new Map();
  for(const snapshot of content.publicSnapshots) {
    const {reference:ref,record}=snapshot,key=jcs(ref);
    if(ref.recordId!==record.id || ref.revision!==record.revision || ref.recordSha256!==recordHash(record))throw new Error('Public snapshot reference/hash mismatch');
    if(snapshots.has(key))throw new Error('Duplicate public snapshot');snapshots.set(key,record);
    if(record.kind==='media')validateMediaMetadata([record]);
  }
  for(const asset of content.assets) {
    if(assets.has(asset.id))throw new Error('Duplicate asset ID');assets.set(asset.id,asset);
    if(!asset.publicSource)continue;
    const record=snapshots.get(jcs(asset.publicSource.reference));
    if(!record || record.kind!=='media' || record.data.availability!=='hosted')throw new Error('Public asset requires its hosted media snapshot');
    const file=record.data.files.find(f=>f.role===asset.publicSource.variant);
    if(!file || file.sha256!==asset.blobSha256 || ['bytes','mimeType','width','height'].some(k=>file[k]!==asset[k]) || asset.kind!=='photo' || asset.durationMs!==null)throw new Error('Public asset/file metadata mismatch');
    if(!asset.attribution.some(a=>a.objectId===record.id && a.description===record.data.rights.attribution && a.url===record.data.sourceUrl))throw new Error('Public image attribution is missing or changed');
  }
  const used=new Set();
  function checkUses(media,cover) {
    const local=new Set();
    for(const usage of media) {if(!assets.has(usage.assetId))throw new Error('Missing media asset');local.add(usage.assetId);used.add(usage.assetId);}
    if(cover && (!local.has(cover) || assets.get(cover).kind!=='photo'))throw new Error('Cover must use an image in its own media scope');
  }
  for(const event of content.events)checkUses(event.publicMedia,event.coverAssetId);
  for(const memory of content.memories) {
    const all=[...memory.pendingMedia,...memory.fragments.flatMap(f=>f.media)];checkUses(all,memory.coverAssetId);
    for(const fragment of memory.fragments)checkUses(fragment.media,fragment.coverAssetId);
  }
  for(const id of assets.keys())if(!used.has(id))throw new Error('Unreferenced asset must not be exported');
  return content;
}

// Runtime-only cache metadata; no device path or download state is added to content-v2.
export function validatePublicMediaCache(cache) {
  validateSchema(cache,'urn:nexttime:schema:public-media-cache:v1');
  collectMediaFiles([{kind:'media',data:{files:[cache.file]}}]);
  if(cache.receivedBytes>cache.file.bytes)throw new Error('Cache received bytes exceed file size');
  if(cache.state==='ready' && (cache.receivedBytes!==cache.file.bytes || cache.blobKey!==`public/fddm/sha256/${cache.file.sha256}`))throw new Error('Ready cache requires the complete verified blob');
  if(cache.state==='absent' && (cache.receivedBytes!==0 || cache.lastError!==null))throw new Error('Absent cache must have no bytes/error');
  if(cache.state==='failed' && cache.lastError===null)throw new Error('Failed cache requires an error code');
  return cache;
}
