// SPDX-License-Identifier: Apache-2.0
import {createHash,randomUUID} from 'node:crypto';
import {readFileSync,writeFileSync,lstatSync,mkdirSync,existsSync,linkSync,rmSync} from 'node:fs';
import {resolve,join,dirname} from 'node:path';
import {imageSize} from 'image-size';

const extensions={'image/jpeg':'jpg','image/png':'png','image/webp':'webp'};
const types={jpg:'image/jpeg',png:'image/png',webp:'image/webp'};
const digest=bytes=>createHash('sha256').update(bytes).digest('hex');
export function mediaPath(sha256,mimeType) {
  if(!/^[0-9a-f]{64}$/.test(sha256) || !extensions[mimeType])throw new Error('Invalid public image hash/type');
  return `media/sha256/${sha256.slice(0,2)}/${sha256}.${extensions[mimeType]}`;
}
export function collectMediaFiles(records) {
  const files=new Map();
  for(const r of records.filter(r=>r.kind==='media'))for(const file of r.data.files) {
    const {role,...blob}=file;
    if(file.path!==mediaPath(file.sha256,file.mimeType))throw new Error('Media path/hash/type mismatch');
    if(file.width*file.height>40_000_000)throw new Error('Image exceeds pixel limit');
    const prior=files.get(file.sha256);
    if(prior && ['path','mimeType','bytes','width','height'].some(k=>prior[k]!==blob[k]))throw new Error('Conflicting metadata for shared media hash');
    files.set(file.sha256,blob);
  }
  return [...files.values()].sort((a,b)=>a.sha256.localeCompare(b.sha256));
}
export function validateMediaMetadata(records,byId=new Map(records.map(r=>[r.id,r]))) {
  collectMediaFiles(records);
  for(const r of records) {
    const d=r.data;
    if(r.kind==='media') {
      if(new Set(d.files.map(f=>f.role)).size!==d.files.length)throw new Error('Duplicate media variant role');
      if(!d.rights.allowDerivatives && d.files.some(f=>f.role==='thumbnail'))throw new Error('Thumbnail requires derivative permission');
    }
    if(!['event','album','artist'].includes(r.kind))continue;
    const used=new Set(),roles={event:['poster','live_photo','other'],album:['album_cover','other'],artist:['artist_photo','other']}[r.kind];
    for(const usage of d.media??[]) {
      const media=byId.get(usage.mediaId);
      if(!media || media.kind!=='media' || media.data.availability==='withdrawn')throw new Error('Invalid/withdrawn media reference');
      if(used.has(usage.mediaId))throw new Error('Duplicate media reference');used.add(usage.mediaId);
      if(!roles.includes(usage.role))throw new Error('Media usage role does not match its owner');
    }
    if(d.coverMediaId && (!used.has(d.coverMediaId) || byId.get(d.coverMediaId)?.data.availability!=='hosted'))throw new Error('Cover must reference hosted media in its own gallery');
  }
}

// Paths are generated from verified hashes, and no component beneath the selected root may be a symlink.
function filePath(root,file,create=false) {
  if(file.path!==mediaPath(file.sha256,file.mimeType))throw new Error('Unsafe media path');
  let current=resolve(root);
  if(create)mkdirSync(current,{recursive:true});
  if(lstatSync(current).isSymbolicLink())throw new Error('Symlink media root');
  const parts=file.path.split('/');
  for(let i=0;i<parts.length;i++) {
    current=join(current,parts[i]);
    if(i<parts.length-1 && create && !existsSync(current))mkdirSync(current);
    if(existsSync(current)) {
      const stat=lstatSync(current);
      if(stat.isSymbolicLink() || (i<parts.length-1 && !stat.isDirectory()))throw new Error('Unsafe media file component');
    }
  }
  return current;
}
export function readMediaFile(root,file) {
  const path=filePath(root,file),stat=lstatSync(path);
  if(!stat.isFile() || stat.size!==file.bytes || stat.size>20*1024*1024)throw new Error('Media byte size mismatch');
  const bytes=readFileSync(path);
  return verifyMediaBytes(file,bytes);
}
export function verifyMediaBytes(file,bytes) {
  if(bytes.length!==file.bytes || digest(bytes)!==file.sha256)throw new Error('Media integrity/hash mismatch');
  let image;try{image=imageSize(bytes);}catch{throw new Error('Invalid image header');}
  if(types[image.type]!==file.mimeType)throw new Error('Media MIME type mismatch');
  if(image.width!==file.width || image.height!==file.height)throw new Error('Media image dimensions mismatch');
  return bytes;
}
function writeBlob(root,file,bytes) {
  const destination=filePath(root,file,true);
  if(existsSync(destination)) {readMediaFile(root,file);return;}
  const temporary=join(dirname(destination),`.${randomUUID()}.partial`);
  try {
    writeFileSync(temporary,bytes,{flag:'wx'});
    try{linkSync(temporary,destination);}catch(error){if(error.code!=='EEXIST')throw error;readMediaFile(root,file);}
  }finally {rmSync(temporary,{force:true});}
}
export function stageMediaFile({file,out,role='display'}) {
  if(!['display','thumbnail','original'].includes(role))throw new Error('Invalid image role');
  const stat=lstatSync(file);
  if(!stat.isFile() || stat.size===0 || stat.size>20*1024*1024)throw new Error('Expected a regular image file up to 20 MiB');
  const bytes=readFileSync(file);let dimensions;
  try{dimensions=imageSize(bytes);}catch{throw new Error('Invalid image header');}
  const mimeType=types[dimensions.type];if(!mimeType)throw new Error('Only JPEG, PNG and WebP public images are supported');
  const {width,height}=dimensions;
  if(!width || !height || width>16384 || height>16384 || width*height>40_000_000)throw new Error('Image dimensions exceed public media limits');
  const sha256=digest(bytes),descriptor={role,path:mediaPath(sha256,mimeType),mimeType,sha256,bytes:bytes.length,width,height};
  writeBlob(out,descriptor,bytes);return descriptor;
}
export function verifyMediaFiles(records,root) {
  const files=collectMediaFiles(records);for(const file of files)readMediaFile(root,file);
  return {fileCount:files.length,totalBytes:files.reduce((sum,f)=>sum+f.bytes,0)};
}
export function copyMediaFiles(files,sourceRoots,destinationRoot) {
  for(const file of files) {
    const root=sourceRoots.find(root=>root && existsSync(join(root,file.path)));
    if(!root)throw new Error(`Missing reviewed media file: ${file.sha256}`);
    const bytes=readMediaFile(root,file);writeBlob(destinationRoot,file,bytes);
  }
}
