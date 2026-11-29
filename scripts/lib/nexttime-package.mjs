// SPDX-License-Identifier: Apache-2.0
import {openSync,closeSync,readSync,writeSync,fstatSync,lstatSync,constants,mkdirSync,mkdtempSync,writeFileSync,renameSync,linkSync,rmSync,fsyncSync,readdirSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {randomUUID,createHash} from 'node:crypto';
import {parseJson} from './json.mjs';
import {validateSchema,hash,jcs,writeRecords} from './catalog.mjs';
import {collectMediaFiles,verifyMediaBytes} from './media.mjs';
import {LIMITS,makePublicPartition,validatePartitionedContent,validatePrivatePartition,expectedEntries,partitionScope,partitionHashes,privateMediaPath} from './nexttime-partitions.mjs';

const CHUNK=1024*1024;
const entryKey=e=>`${e.partition}/${e.sha256}`;
const present=path=>{try{lstatSync(path);return true;}catch(e){if(e.code==='ENOENT')return false;throw e;}};
function openRegular(path) {
 const stat=lstatSync(path);
 if(stat.isSymbolicLink())throw new Error('Symlink input is not allowed');
 if(!stat.isFile())throw new Error('Expected a regular file');
 const fd=openSync(path,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 if(!fstatSync(fd).isFile()){closeSync(fd);throw new Error('Expected a regular file');}return fd;
}
export function readBoundedJson(path) {
 const fd=openRegular(path);try{const size=fstatSync(fd).size;if(size>LIMITS.manifest)throw new Error('JSON exceeds manifest limit');return parseJson(readExact(fd,size,0));}finally{closeSync(fd);}
}
function readExact(fd,length,position) {
 const buffer=Buffer.alloc(length);let n=0;while(n<length){const got=readSync(fd,buffer,n,length-n,position+n);if(!got)throw new Error('Truncated package or blob');n+=got;}return buffer;
}
function writeAll(fd,bytes) {let n=0;while(n<bytes.length){const count=writeSync(fd,bytes,n,bytes.length-n);if(!count)throw new Error('Unable to write package');n+=count;}}
function visitBytes(fd,start,length,consume) {
 let done=0;while(done<length){const chunk=readExact(fd,Math.min(CHUNK,length-done),start+done);consume(chunk);done+=chunk.length;}
}
function legacyPrivate(manifest) {
 const content=structuredClone(manifest.content);
 if(manifest.contentSchemaVersion===1){content.schemaVersion=2;content.assets.forEach(a=>{a.publicSource=null;});}
 return {format:'nexttime.private-partition',schemaVersion:1,scope:manifest.scope,rootEventIds:structuredClone(manifest.rootEventIds),content};
}
function validateManifest(m) {
 if(m?.containerVersion!==2 || ![1,2,3].includes(m.contentSchemaVersion))throw new Error('Unsupported NextTime container/content version');
 const schema=m.contentSchemaVersion===1?'urn:nexttime:schema:package:v2':`urn:nexttime:schema:package:v2:content:v${m.contentSchemaVersion}`;
 validateSchema(m,schema);
 if(m.contentSha256!==hash(jcs(m.content)))throw new Error('Content hash mismatch');
 if(m.contentSchemaVersion===3) {
  validatePartitionedContent(m.content);
  if(m.scope!==partitionScope(m.content))throw new Error('Package scope/partitions mismatch');
  if(jcs(m.partitionsSha256)!==jcs(partitionHashes(m.content)))throw new Error('Partition hash mismatch');
  if(jcs(m.entries)!==jcs(expectedEntries(m.content)))throw new Error('Package entries differ from partition-owned files');
 }else {
  const p=legacyPrivate(m);validatePrivatePartition(p);
  const expected=expectedEntries({public:null,private:p}).map(({partition,...e})=>e);
  if(jcs(m.entries)!==jcs(expected))throw new Error('Legacy entries differ from assets');
 }
 if(m.entries.length>LIMITS.entries || m.entries.some(e=>e.bytes>LIMITS.blob))throw new Error('Package entry limit exceeded');
}
export function inspectPackage(file) {
 const fd=openRegular(file);
 try {
  const size=fstatSync(fd).size;if(size<48 || size>LIMITS.package)throw new Error('Invalid package length');
  const header=readExact(fd,16,0);
  if(!header.subarray(0,8).equals(Buffer.from('NTIME002')))throw new Error('Unsupported NextTime magic; NTIME002 required');
  const big=header.readBigUInt64BE(8);if(big<2n || big>BigInt(LIMITS.manifest))throw new Error('Manifest length exceeds limit');
  const length=Number(big);if(16+length+32>size)throw new Error('Truncated manifest');
  const raw=readExact(fd,length,16),manifest=parseJson(raw);
  if(!Buffer.from(jcs(manifest)).equals(raw))throw new Error('Manifest must be canonical JCS');validateManifest(manifest);
  const total=16+length+manifest.entries.reduce((n,e)=>n+e.bytes,0)+32;
  if(total!==size || total>LIMITS.package)throw new Error('Package length mismatch or trailing bytes');
  const all=createHash('sha256');all.update(header);all.update(raw);let offset=16+length;
  const images=new Map((manifest.contentSchemaVersion===3 && manifest.content.public?collectMediaFiles(manifest.content.public.records):[]).map(f=>[f.sha256,f]));
  const entries=[];
  for(const e of manifest.entries) {
   const digest=createHash('sha256'),image=e.partition==='public'?images.get(e.sha256):null,parts=[];
   visitBytes(fd,offset,e.bytes,chunk=>{digest.update(chunk);all.update(chunk);if(image)parts.push(chunk);});
   if(digest.digest('hex')!==e.sha256)throw new Error('Entry integrity/hash mismatch');
   if(image)verifyMediaBytes(image,Buffer.concat(parts));
   entries.push({...e,offset});offset+=e.bytes;
  }
  if(!all.digest().equals(readExact(fd,32,offset)))throw new Error('Package footer hash mismatch');
  return {manifest,entries,legacy:manifest.contentSchemaVersion!==3};
 }finally{closeSync(fd);}
}
export async function verifyPackage(file) {return inspectPackage(file);}
function blobSource(root,path) {
 if(!root)throw new Error('A media root is required for referenced files');
 let current=resolve(root);if(lstatSync(current).isSymbolicLink())throw new Error('Symlink media root');
 for(const part of path.split('/')){if(!part || part==='.' || part==='..')throw new Error('Unsafe blob path');current=join(current,part);if(lstatSync(current).isSymbolicLink())throw new Error('Symlink media component');}
 return {path:current};
}
function copyBlob(entry,source,out,consume=()=>{}) {
 if(!source)throw new Error('Missing package blob source');
 const fd=openRegular(source.path);
 try {
  const size=fstatSync(fd).size,start=source.offset??0;
  if((source.offset===undefined && size!==entry.bytes) || start+entry.bytes>size)throw new Error('Blob byte size mismatch');
  const digest=createHash('sha256');visitBytes(fd,start,entry.bytes,chunk=>{digest.update(chunk);writeAll(out,chunk);consume(chunk);});
  if(digest.digest('hex')!==entry.sha256)throw new Error('Blob integrity/hash mismatch');
 }finally{closeSync(fd);}
}
function publish(content,out,sources,{packageId=randomUUID(),createdAt=new Date().toISOString()}={}) {
 validatePartitionedContent(content);
 const manifest={format:'nexttime.package',containerVersion:2,contentSchemaVersion:3,packageId,createdAt,generator:{name:'fddm-nexttime',version:'1.0.0'},scope:partitionScope(content),partitionsSha256:partitionHashes(content),contentSha256:hash(jcs(content)),content,entries:expectedEntries(content)};
 validateManifest(manifest);const json=Buffer.from(jcs(manifest));
 if(json.length>LIMITS.manifest || 16+json.length+manifest.entries.reduce((n,e)=>n+e.bytes,0)+32>LIMITS.package)throw new Error('Package or manifest exceeds byte limit');
 const target=resolve(out);if(!target.endsWith('.nexttime'))throw new Error('Output must use .nexttime extension');if(present(target))throw new Error('Output already exists');
 mkdirSync(dirname(target),{recursive:true});const temporary=join(dirname(target),`.nexttime-${randomUUID()}.partial`);
 let fd;
 try {
  fd=openSync(temporary,'wx',0o600);const header=Buffer.alloc(16);header.write('NTIME002');header.writeBigUInt64BE(BigInt(json.length),8);
  const digest=createHash('sha256');for(const bytes of [header,json]){writeAll(fd,bytes);digest.update(bytes);}
  for(const entry of manifest.entries)copyBlob(entry,sources.get(entryKey(entry)),fd,bytes=>digest.update(bytes));
  writeAll(fd,digest.digest());fsyncSync(fd);closeSync(fd);fd=undefined;
  inspectPackage(temporary);linkSync(temporary,target);return manifest;
 }finally {if(fd!==undefined)closeSync(fd);rmSync(temporary,{force:true});}
}
export async function packPackage({records=null,privatePartition=null,publicMediaRoot,privateMediaRoot,out,packageId,createdAt}) {
 const content={format:'nexttime.content',schemaVersion:3,public:records===null?null:makePublicPartition(records),private:privatePartition===null?null:structuredClone(privatePartition)};
 validatePartitionedContent(content);const sources=new Map();
 if(content.public)for(const f of collectMediaFiles(content.public.records))sources.set(`public/${f.sha256}`,blobSource(publicMediaRoot,f.path));
 if(content.private)for(const e of expectedEntries({public:null,private:content.private}))sources.set(entryKey(e),blobSource(privateMediaRoot,privateMediaPath(e.sha256)));
 return publish(content,out,sources,{packageId,createdAt});
}
function copyFromPackage(file,entry,path) {
 mkdirSync(dirname(path),{recursive:true});const fd=openSync(path,'wx',0o600);try{copyBlob(entry,{path:file,offset:entry.offset},fd);}finally{closeSync(fd);}
}
export async function unpackPackage({file,out,partition='all'}) {
 if(!['all','public','private'].includes(partition))throw new Error('Unknown extraction partition');
 const result=inspectPackage(file);if(result.legacy)throw new Error('Migrate legacy content before extracting partitions');
 const c=result.manifest.content;if(partition!=='all' && !c[partition])throw new Error('Requested partition is absent');
 const target=resolve(out);if(present(target))throw new Error('Output directory already exists');mkdirSync(dirname(target),{recursive:true});
 const stage=mkdtempSync(join(dirname(target),'.nexttime-unpack-'));let owned=false;
 try {
  if(c.public && partition!=='private') {
   const dir=join(stage,'public');mkdirSync(join(dir,'data'),{recursive:true});writeRecords(join(dir,'data'),c.public.records);
   const {records,...metadata}=c.public;writeFileSync(join(dir,'catalog.json'),JSON.stringify({...metadata,recordCount:records.length},null,2)+'\n',{mode:0o600});
   const files=new Map(collectMediaFiles(records).map(f=>[f.sha256,f]));
   for(const e of result.entries.filter(e=>e.partition==='public'))copyFromPackage(file,e,join(dir,files.get(e.sha256).path));
  }
  if(c.private && partition!=='public') {
   const dir=join(stage,'private');mkdirSync(dir);writeFileSync(join(dir,'content.json'),JSON.stringify(c.private,null,2)+'\n',{mode:0o600});
   for(const e of result.entries.filter(e=>e.partition==='private'))copyFromPackage(file,e,join(dir,privateMediaPath(e.sha256)));
  }
  // mkdir reserves a new destination and never replaces an existing directory.
  mkdirSync(target,{mode:0o700});owned=true;for(const name of readdirSync(stage))renameSync(join(stage,name),join(target,name));
  return {scope:result.manifest.scope,partition,publicRecordCount:partition!=='private'?(c.public?.records.length??0):0};
 }catch(error){if(owned)rmSync(target,{recursive:true,force:true});throw error;}
 finally{rmSync(stage,{recursive:true,force:true});}
}
export async function publicPackage({file,out}) {
 const result=inspectPackage(file);if(result.legacy || !result.manifest.content.public)throw new Error('A v3 public partition is required');
 const content={format:'nexttime.content',schemaVersion:3,public:result.manifest.content.public,private:null},sources=new Map();
 for(const e of result.entries.filter(e=>e.partition==='public'))sources.set(entryKey(e),{path:file,offset:e.offset});return publish(content,out,sources);
}
export async function migratePackage({file,out}) {
 const result=inspectPackage(file);if(!result.legacy)throw new Error('Package already uses content version 3');
 const content={format:'nexttime.content',schemaVersion:3,public:null,private:legacyPrivate(result.manifest)},sources=new Map();
 for(const e of result.entries)sources.set(`private/${e.sha256}`,{path:file,offset:e.offset});return publish(content,out,sources);
}
