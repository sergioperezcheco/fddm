// SPDX-License-Identifier: Apache-2.0
import {join} from 'node:path';
import {mkdirSync,copyFileSync,constants} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {loadRecords} from './catalog.mjs';
import {collectMediaFiles} from './media.mjs';
import {fileIntegrity} from './file-integrity.mjs';

export function releaseTag(version) {
 if(!Number.isSafeInteger(version) || version<1)throw new Error('Invalid release version');
 return `catalog-r${version}`;
}
export function releaseVersion(tag) {
 if(!/^catalog-r[1-9][0-9]*$/.test(tag))throw new Error('Invalid catalog release tag');
 const version=Number(tag.slice(9));releaseTag(version);return version;
}
export function findRelease(releases,tag) {
 releaseVersion(tag);
 const matches=releases.filter(r=>r.tag_name===tag);
 if(matches.length>1)throw new Error('Duplicate release tag in release list');
 return matches[0]??null;
}
export function restoreDraftRecords(repository,commit,target) {
 if(!/^[0-9a-f]{40}$/.test(commit))throw new Error('Invalid reserved source commit');
 const options={cwd:repository,stdio:['pipe','pipe','pipe'],maxBuffer:64*1024*1024};
 execFileSync('git',['merge-base','--is-ancestor',commit,'HEAD'],options);
 const archive=execFileSync('git',['archive','--format=tar',commit,'data'],options);
 mkdirSync(target,{recursive:false});
 execFileSync('tar',['-xf','-','-C',target],{...options,input:archive});
 return loadRecords(join(target,'data'));
}
export function assetName(path,version) {
 releaseTag(version);
 if(path==='latest.json')return path;
 const prefix=`releases/${version}/`;
 if(path.startsWith(prefix)) {
  const name=path.slice(prefix.length);
  if(name==='fddm-public.nexttime')return `fddm-public-r${version}.nexttime`;
  if(/^(manifest\.json|snapshot\.ndjson\.gz|delta-from-[1-9][0-9]*\.ndjson\.gz)$/.test(name))return name;
 }
 const media=/^media\/sha256\/([a-f0-9]{2})\/([a-f0-9]{64})\.(png|jpg|webp)$/.exec(path);
 if(media && media[1]===media[2].slice(0,2))return `${media[2]}.${media[3]}`;
 throw new Error(`Invalid distribution path: ${path}`);
}
export function selectBases(releases,latestVersion) {
 const result=releases.filter(r=>!r.draft && !r.prerelease && /^catalog-r[1-9][0-9]*$/.test(r.tag_name))
  .filter(r=>releaseVersion(r.tag_name)<=latestVersion)
  .sort((a,b)=>releaseVersion(b.tag_name)-releaseVersion(a.tag_name)).slice(0,30);
 if(result[0]?.tag_name!==releaseTag(latestVersion))throw new Error('Latest release is not an eligible baseline');
 return result;
}
export function planAssets(root,manifest,records) {
 const version=manifest.releaseVersion;
 const paths=['latest.json',`releases/${version}/manifest.json`,manifest.snapshot.path,...manifest.deltas.map(d=>d.file.path),manifest.publicPackage.path,...collectMediaFiles(records).map(f=>f.path)];
 if(paths.length>1000)throw new Error('GitHub release exceeds 1000 assets; use an explicitly versioned alternative distribution');
 const assets=paths.map(path=>({path,name:assetName(path,version),file:join(root,path),...fileIntegrity(join(root,path))}));
 if(new Set(assets.map(a=>a.name)).size!==assets.length)throw new Error('Duplicate GitHub asset name');
 return assets;
}
// gh uses the upload file's basename; preserve logical paths for manifest verification.
export function stageUploadAssets(assets,dir) {
 mkdirSync(dir,{recursive:false});
 return assets.map(asset=>{
  const file=join(dir,asset.name);copyFileSync(asset.file,file,constants.COPYFILE_EXCL);
  const actual=fileIntegrity(file);
  if(actual.bytes!==asset.bytes || actual.sha256!==asset.sha256)throw new Error(`Upload asset changed after validation: ${asset.name}`);
  return {...asset,file};
 });
}
