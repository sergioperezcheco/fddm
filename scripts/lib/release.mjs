// SPDX-License-Identifier: Apache-2.0
import {parseJson} from './json.mjs';
import {readFileSync,writeFileSync,mkdirSync,existsSync,renameSync,rmSync,copyFileSync} from 'node:fs';
import {resolve,dirname,join} from 'node:path';
import {gzipSync,gunzipSync} from 'node:zlib';
import {randomUUID} from 'node:crypto';
import {validateRecords,validateSchema,recordHash,stateHash,sorted,hash,jcs} from './catalog.mjs';
import {collectMediaFiles,copyMediaFiles,verifyMediaFiles} from './media.mjs';
import {inspectPackage} from './nexttime-package.mjs';
import {fileIntegrity} from './file-integrity.mjs';
const protocol=value=>`urn:fddm:schema:v${value.protocolVersion}:protocol`;
const MAX=64*1024*1024;
const ndjson=records=>Buffer.from(sorted(records).map(r=>jcs(r)+'\n').join(''));
const descriptor=(path,bytes,uncompressed)=>({path,bytes:bytes.length,sha256:hash(bytes),...(uncompressed===undefined?{}:{uncompressedBytes:uncompressed})});
function readJson(file) {const bytes=readFileSync(file);if(bytes.length>MAX)throw new Error('Manifest too large');return parseJson(bytes);}
function packed(root,file) {
  if(!/^releases\/[1-9][0-9]*\/(snapshot|delta-from-[1-9][0-9]*)\.ndjson\.gz$/.test(file.path))throw new Error('Invalid release file path');
  const bytes=readFileSync(join(root,file.path));
  if(bytes.length!==file.bytes || hash(bytes)!==file.sha256)throw new Error('Release file integrity/hash mismatch');
  if(file.uncompressedBytes>MAX)throw new Error('Release exceeds local verifier size limit');
  const raw=gunzipSync(bytes,{maxOutputLength:MAX});
  if(raw.length!==file.uncompressedBytes || !raw.length || raw.at(-1)!==10)throw new Error('Invalid NDJSON byte count or terminator');
  const records=raw.toString('utf8').trimEnd().split('\n').map(line=>parseJson(line));
  if(!ndjson(records).equals(raw))throw new Error('Release must use sorted canonical NDJSON');
  return records;
}
export function verifyRelease(manifestPath,{previous=[],channel,requireBases=true,verifyMedia=true,verifyPublicPackage=true}={}) {
  const path=resolve(manifestPath),m=readJson(path);validateSchema(m,protocol(m));
  if(m.documentType!=='manifest')throw new Error('Expected manifest');
  const root=resolve(dirname(path),'../..');
  if(path!==join(root,'releases',String(m.releaseVersion),'manifest.json'))throw new Error('Manifest directory/version mismatch');
  if(m.snapshot.path!==`releases/${m.releaseVersion}/snapshot.ndjson.gz`)throw new Error('Snapshot version mismatch');
  const records=packed(root,m.snapshot);validateRecords(records);
  if(m.recordSchemaVersion!==Math.max(...records.map(r=>r.schemaVersion)))throw new Error('Release record schema version mismatch');
  const mediaFiles=collectMediaFiles(records);
  if(m.protocolVersion>=2 && (m.media.fileCount!==mediaFiles.length || m.media.totalBytes!==mediaFiles.reduce((sum,f)=>sum+f.bytes,0)))throw new Error('Media summary mismatch');
  if(verifyMedia)verifyMediaFiles(records,root);
  if(records.length!==m.recordCount || records.filter(r=>r.kind!=='tombstone').length!==m.activeRecordCount || stateHash(records)!==m.stateSha256)throw new Error('Snapshot state/count mismatch');
  if(m.protocolVersion===3) {
    if(m.publicPackage.path!==`releases/${m.releaseVersion}/fddm-public.nexttime` || m.publicPackage.recordSetSha256!==m.stateSha256)throw new Error('Public package path/state mismatch');
    if(verifyPublicPackage) {
      const file=join(root,m.publicPackage.path),integrity=fileIntegrity(file);
      if(integrity.bytes!==m.publicPackage.bytes || integrity.sha256!==m.publicPackage.sha256)throw new Error('Public package integrity/hash mismatch');
      const p=inspectPackage(file).manifest;
      if(p.scope!=='public_catalog' || p.contentSchemaVersion!==3 || p.content.private!==null)throw new Error('Release package must contain only the public partition');
      if(p.content.public.datasetId!==m.datasetId || p.content.public.recordSetSha256!==m.stateSha256)throw new Error('Public package state differs from snapshot');
    }
  }
  if(channel) {
    const ch=readJson(channel);validateSchema(ch,protocol(ch));const raw=readFileSync(path);
    if(ch.documentType!=='channel' || ch.protocolVersion!==m.protocolVersion || ch.releaseVersion!==m.releaseVersion || ch.manifest.path!==`releases/${m.releaseVersion}/manifest.json` || ch.manifest.bytes!==raw.length || ch.manifest.sha256!==hash(raw))throw new Error('Channel/manifest hash mismatch');
  }
  const bases=previous.map(p=>verifyRelease(p,{requireBases:false,verifyMedia:false,verifyPublicPackage:false}));
  if(new Set(m.deltas.map(d=>d.fromVersion)).size!==m.deltas.length)throw new Error('Duplicate delta base');
  if(m.previousReleaseVersion!==null && m.previousReleaseVersion>=m.releaseVersion)throw new Error('Invalid previous release version');
  for(const delta of m.deltas) {
    if(delta.fromVersion>=m.releaseVersion || delta.file.path!==`releases/${m.releaseVersion}/delta-from-${delta.fromVersion}.ndjson.gz`)throw new Error('Invalid delta version/path');
    const changes=packed(root,delta.file);if(changes.length!==delta.changedRecordCount)throw new Error('Delta count mismatch');
    const ids=new Set();for(const r of changes){validateSchema(r);if(ids.has(r.id))throw new Error('Duplicate delta ID');ids.add(r.id);}
    const base=bases.find(b=>b.manifest.releaseVersion===delta.fromVersion);
    if(!base) {if(requireBases)throw new Error(`Missing delta base ${delta.fromVersion}; supply --previous`);continue;}
    if(base.manifest.stateSha256!==delta.fromStateSha256)throw new Error('Delta base hash mismatch');
    const merged=new Map(base.records.map(r=>[r.id,r]));changes.forEach(r=>merged.set(r.id,r));
    validateRecords([...merged.values()],{previousRecords:base.records,allowLaterNewRevision:true});
    if(stateHash([...merged.values()])!==m.stateSha256)throw new Error('Delta result differs from snapshot');
  }
  return {manifest:m,records};
}
export function buildRelease({records,out,version,publishedAt,sourceCommit,previous=[],summary='公共资料更新',mediaRoot,packageFile,omitLargeDeltas=false,repackageFrom}) {
  validateRecords(records);
  if(!records.length)throw new Error('No reviewed records; an empty public release is not created');
  if(!Number.isSafeInteger(version) || version<1)throw new Error('Invalid release version');
  if(repackageFrom!==undefined && (!Number.isSafeInteger(repackageFrom) || repackageFrom<1))throw new Error('Invalid repackage source version');
  const root=resolve(out),dest=join(root,'releases',String(version));if(existsSync(dest))throw new Error('Release exists and is immutable');
  const bases=previous.map(p=>verifyRelease(p,{requireBases:false,verifyMedia:false,verifyPublicPackage:false}));
  if(new Set(bases.map(b=>b.manifest.releaseVersion)).size!==bases.length || bases.length>30)throw new Error('Duplicate or too many delta bases');
  if(!bases.length && version!==1)throw new Error('Later releases require --previous');
  const latestPath=join(root,'latest.json');
  if(existsSync(latestPath)) {
    const current=readJson(latestPath);validateSchema(current,protocol(current));
    if(current.documentType!=='channel')throw new Error('Expected current channel');
    if(current.releaseVersion>=version)throw new Error('Channel version cannot move backwards');
    verifyRelease(join(root,'releases',String(current.releaseVersion),'manifest.json'),{channel:latestPath,requireBases:false,verifyMedia:false,verifyPublicPackage:false});
    const index=bases.findIndex(b=>b.manifest.releaseVersion===current.releaseVersion);
    if(index<0 || hash(readFileSync(previous[index]))!==current.manifest.sha256)throw new Error('Delta bases must include the exact current channel manifest; supply it with --previous');
  }
  for(const base of bases) {
    if(version<=base.manifest.releaseVersion)throw new Error('Release version must increase');
    validateRecords(records,{previousRecords:base.records,allowLaterNewRevision:true});
  }
  const prior=bases.sort((a,b)=>b.manifest.releaseVersion-a.manifest.releaseVersion)[0];
  const unchanged=prior?.manifest.stateSha256===stateHash(records);
  if(repackageFrom!==undefined) {
    if(!prior || repackageFrom!==prior.manifest.releaseVersion)throw new Error('Repackage source must be the latest baseline version');
    if(!unchanged)throw new Error('Repackage requires unchanged public data');
  } else if(unchanged)throw new Error('Catalog unchanged; no release needed');
  const prefix=`releases/${version}`,raw=ndjson(records),snapshot=gzipSync(raw,{level:9});
  const files=new Map([['snapshot.ndjson.gz',snapshot]]),deltas=[];
  for(const base of bases) {
    const old=new Map(base.records.map(r=>[r.id,recordHash(r)]));const changed=records.filter(r=>old.get(r.id)!==recordHash(r));
    if(!changed.length)continue;
    const name=`delta-from-${base.manifest.releaseVersion}.ndjson.gz`,body=ndjson(changed),gzip=gzipSync(body,{level:9});
    if(omitLargeDeltas && gzip.length>=snapshot.length)continue;
    files.set(name,gzip);
    deltas.push({fromVersion:base.manifest.releaseVersion,fromStateSha256:base.manifest.stateSha256,changedRecordCount:changed.length,file:descriptor(`${prefix}/${name}`,gzip,body.length)});
  }
  const schemaVersion=Math.max(...records.map(r=>r.schemaVersion)),mediaFiles=collectMediaFiles(records);
  const manifest={documentType:'manifest',protocolVersion:schemaVersion,recordSchemaVersion:schemaVersion,datasetId:'fddm',releaseVersion:version,previousReleaseVersion:prior?.manifest.releaseVersion??null,sourceCommit,publishedAt,summary,stateSha256:stateHash(records),recordCount:records.length,activeRecordCount:records.filter(r=>r.kind!=='tombstone').length,snapshot:descriptor(`${prefix}/snapshot.ndjson.gz`,snapshot,raw.length),deltas,...(schemaVersion===2?{media:{fileCount:mediaFiles.length,totalBytes:mediaFiles.reduce((sum,f)=>sum+f.bytes,0)}}:{})};
  if(packageFile) {
    manifest.protocolVersion=3;
    manifest.media={fileCount:mediaFiles.length,totalBytes:mediaFiles.reduce((sum,f)=>sum+f.bytes,0)};
    manifest.publicPackage={path:`${prefix}/fddm-public.nexttime`,...fileIntegrity(packageFile),containerVersion:2,contentSchemaVersion:3,scope:'public_catalog',recordSetSha256:manifest.stateSha256};
  }
  validateSchema(manifest,protocol(manifest));
  const manifestBytes=Buffer.from(jcs(manifest)+'\n');files.set('manifest.json',manifestBytes);
  const latest={documentType:'channel',protocolVersion:manifest.protocolVersion,datasetId:'fddm',releaseVersion:version,manifest:descriptor(`${prefix}/manifest.json`,manifestBytes)};validateSchema(latest,protocol(latest));
  const stage=join(root,`.build-${randomUUID()}`);mkdirSync(stage,{recursive:true});
  try {
    copyMediaFiles(mediaFiles,[mediaRoot,root],stage);
    const stageRelease=join(stage,prefix);mkdirSync(stageRelease,{recursive:true});for(const [name,bytes] of files)writeFileSync(join(stageRelease,name),bytes);
    if(packageFile)copyFileSync(packageFile,join(stageRelease,'fddm-public.nexttime'));
    writeFileSync(join(stage,'latest.json'),jcs(latest)+'\n');
    verifyRelease(join(stageRelease,'manifest.json'),{previous,channel:join(stage,'latest.json')});
    copyMediaFiles(mediaFiles,[stage],root);
    mkdirSync(dirname(dest),{recursive:true});renameSync(stageRelease,dest);
    renameSync(join(stage,'latest.json'),latestPath);
  } finally {rmSync(stage,{recursive:true,force:true});}
  return manifest;
}
