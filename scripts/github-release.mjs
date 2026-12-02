// SPDX-License-Identifier: Apache-2.0
import {execFileSync} from 'node:child_process';
import {mkdirSync,mkdtempSync,writeFileSync,copyFileSync,existsSync} from 'node:fs';
import {join,dirname,resolve} from 'node:path';
import {args,main} from './lib/cli.mjs';
import {loadRecords,validateSchema} from './lib/catalog.mjs';
import {readBoundedJson} from './lib/nexttime-package.mjs';
import {collectMediaFiles} from './lib/media.mjs';
import {buildPublicRelease} from './lib/distribution.mjs';
import {verifyRelease} from './lib/release.mjs';
import {fileIntegrity} from './lib/file-integrity.mjs';
import {releaseTag,releaseVersion,selectBases,assetName,planAssets,stageUploadAssets,findRelease,restoreDraftRecords} from './lib/github-distribution.mjs';

const repo='solar-42/fddm';
const command=(name,argv)=>execFileSync(name,argv,{encoding:'utf8',maxBuffer:16*1024*1024,stdio:['ignore','pipe','pipe']}).trim();
const gh=(...argv)=>command('gh',argv);
const api=(path,...args)=>JSON.parse(gh('api',`repos/${repo}/${path}`,...args));
function optional(path) {
 try{return api(path);}catch(error){if(/\(HTTP 404\)/.test(String(error.stderr)))return null;throw error;}
}
const paged=path=>JSON.parse(gh('api',`repos/${repo}/${path}`,'--paginate','--slurp')).flat();
// The tag endpoint does not expose draft releases; the authenticated list does.
const releaseByTag=tag=>findRelease(paged('releases?per_page=100'),tag);
function download(tag,names,dir) {
 mkdirSync(dir,{recursive:true});
 gh('release','download',tag,'--repo',repo,'--dir',dir,...names.flatMap(name=>['--pattern',name]));
}
function readManifest(root,version) {
 const file=join(root,`releases/${version}/manifest.json`),m=readBoundedJson(file);
 validateSchema(m,`urn:fddm:schema:v${m.protocolVersion}:protocol`);
 if(m.documentType!=='manifest' || m.releaseVersion!==version)throw new Error('Baseline manifest version mismatch');
 return {file,manifest:m};
}
function verifyRemoteAssets(tag,assets,root) {
 const remote=releaseByTag(tag);if(!remote)throw new Error('Missing remote release');
 const rows=paged(`releases/${remote.id}/assets?per_page=100`);
 if(rows.length!==assets.length || rows.some(a=>!assets.some(x=>x.name===a.name && x.bytes===a.size)))throw new Error('Remote asset set/size differs from the validated release');
 const flat=join(root,'download');download(tag,assets.map(a=>a.name),flat);
 for(const a of assets) {
  const file=join(flat,a.name),actual=fileIntegrity(file);
  if(actual.bytes!==a.bytes || actual.sha256!==a.sha256)throw new Error(`Remote asset integrity mismatch: ${a.name}`);
  const target=join(root,a.path);mkdirSync(dirname(target),{recursive:true});copyFileSync(file,target);
 }
 return remote;
}

await main(async()=>{
 const a=args(['version','summary','out','media-root','mode','repackage-from']);
 if(!a.version || !a.summary)throw new Error('--version and --summary are required');
 const version=Number(a.version),tag=releaseTag(version),mode=a.mode??'prepare';
 const repackageFrom=a['repackage-from']?Number(a['repackage-from']):undefined;
 if(repackageFrom!==undefined && (!Number.isSafeInteger(repackageFrom) || repackageFrom<1))throw new Error('Invalid repackage source version');
 if(!['prepare','publish'].includes(mode))throw new Error('--mode must be prepare or publish');
 if(command('git',['status','--porcelain']))throw new Error('Commit all reviewed changes before building an official release');
 const toolCommit=command('git',['rev-parse','HEAD']);
 let sourceCommit=toolCommit;
 if(api('git/ref/heads/main').object.sha!==toolCommit)throw new Error('Release must run at the current pushed main commit');
 if(process.env.GITHUB_ACTIONS==='true' && (process.env.GITHUB_REPOSITORY!==repo || process.env.GITHUB_REF!=='refs/heads/main'))throw new Error('Release workflow must run on the upstream main branch');
 const latest=optional('releases/latest');
 const currentVersion=latest?releaseVersion(latest.tag_name):null;
 if(repackageFrom!==undefined && repackageFrom!==currentVersion)throw new Error('Repackage source must be the latest published version');
 if(currentVersion!==null && version<=currentVersion)throw new Error('Published versions cannot be reused or downgraded');
 if(currentVersion===null && version!==1)throw new Error('First public release must use version 1');
 const existing=releaseByTag(tag);
 if(existing && !existing.draft)throw new Error('Published release is immutable; create a higher version');
 const ref=optional(`git/ref/tags/${tag}`);
 if(ref && ref.object.type!=='commit')throw new Error('Reserved release tag must directly identify its source commit');
 if(ref && !existing)throw new Error('Release tag is already reserved without a draft; inspect prior publication before recovery');
 if(existing && !ref)throw new Error('Draft source tag is missing; inspect prior publication before recovery');
 if(existing) {
  sourceCommit=ref.object.sha;
  command('git',['merge-base','--is-ancestor',sourceCommit,toolCommit]);
  console.log(`Resuming draft from reserved source ${sourceCommit}; tools at ${toolCommit}`);
 }
 // The commit timestamp fixes all artifact bytes across reruns. GitHub records actual publication time separately.
 const publishedAt=new Date(command('git',['show','-s','--format=%cI',sourceCommit])).toISOString();
 mkdirSync('dist',{recursive:true});
 const out=a.out?resolve(a.out):mkdtempSync(resolve('dist/github-release-'));
 if(a.out){if(existsSync(out))throw new Error('--out must name a new directory');mkdirSync(out,{recursive:true});}
 console.log(`Preparing ${tag}; artifacts: ${out}`);
 const previous=[],baseRecords=new Map();
 if(latest) {
  const releases=selectBases(paged('releases?per_page=100'),currentVersion);
  for(const release of releases) {
   const n=releaseVersion(release.tag_name),dir=join(out,`releases/${n}`);
   const available=paged(`releases/${release.id}/assets?per_page=100`).map(a=>a.name);
   if(!available.includes('manifest.json') || !available.includes('snapshot.ndjson.gz')) {
    if(n===currentVersion)throw new Error('Current baseline metadata was withdrawn; restore reviewed metadata before publishing');
    console.log(`Skipping withdrawn historical baseline ${n}`);continue;
   }
   download(release.tag_name,['manifest.json'],dir);
   const {file,manifest:m}=readManifest(out,n);
   const names=[m.snapshot.path,...m.deltas.map(d=>d.file.path)].map(path=>assetName(path,n));
   if(names.some(name=>!available.includes(name))) {
    if(n===currentVersion)throw new Error('Current baseline delta is missing; restore reviewed metadata before publishing');
    console.log(`Skipping incomplete historical baseline ${n}`);continue;
   }
   download(release.tag_name,names,dir);
   const verified=verifyRelease(file,{requireBases:false,verifyMedia:false,verifyPublicPackage:false});
   previous.push(file);if(n===currentVersion)for(const f of collectMediaFiles(verified.records))baseRecords.set(f.path,f);
  }
  download(latest.tag_name,['latest.json'],out);
  verifyRelease(previous[0],{channel:join(out,'latest.json'),requireBases:false,verifyMedia:false,verifyPublicPackage:false});
 }
 const records=existing?restoreDraftRecords(process.cwd(),sourceCommit,join(out,'reserved-source')):loadRecords('data');
 for(const f of collectMediaFiles(records)) {
  if(a['media-root'] && existsSync(join(a['media-root'],f.path)))continue;
  if(!baseRecords.has(f.path))throw new Error(`New image requires a local --media-root: ${f.path}`);
  const temporary=join(out,'media-download');download(latest.tag_name,[assetName(f.path,version)],temporary);
  mkdirSync(dirname(join(out,f.path)),{recursive:true});copyFileSync(join(temporary,assetName(f.path,version)),join(out,f.path));
 }
 const manifest=await buildPublicRelease({records,out,version,previous,sourceCommit,publishedAt,summary:a.summary,mediaRoot:a['media-root'],repackageFrom});
 const manifestPath=join(out,`releases/${version}/manifest.json`);
 verifyRelease(manifestPath,{previous,channel:join(out,'latest.json')});
 const assets=planAssets(out,manifest,records);
 const staged=stageUploadAssets(assets,join(out,'github-upload'));
 const counts={};for(const r of records)counts[r.kind]=(counts[r.kind]??0)+1;
 const body=[`公共资料版本 ${version}`,a.summary,`记录：${Object.entries(counts).map(([kind,count])=>`${kind} ${count}`).join('；')}。`,`公共状态 SHA-256：\`${manifest.stateSha256}\``,`完整包 SHA-256：\`${manifest.publicPackage.sha256}\``,`来源提交：\`${sourceCommit}\``,`格式：发布协议 v3；NTIME002 / content v3；私人分区为 null。`,`下载 ${assetName(manifest.publicPackage.path,version)} 可离线导入。snapshot 和 delta 用于客户端同步，latest.json 为版本入口。`,`第三方资料的来源与权利声明保留；详见仓库 LICENSE 和 DATA_POLICY.md。`,`PWA/原生客户端自动订阅与 Cloudflare 镜像尚未接入。`].join('\n\n')+'\n';
 const notes=join(out,'release-notes.md');writeFileSync(notes,body);
 if(mode==='prepare'){console.log(`Validated ${assets.length} assets; no GitHub mutation performed`);return;}
 if(!ref)api('git/refs','--method','POST','-f',`ref=refs/tags/${tag}`,'-f',`sha=${sourceCommit}`);
 if(!existing)gh('release','create',tag,'--repo',repo,'--verify-tag','--draft','--title',`公共资料 r${version}`,'--notes-file',notes);
 else if(existing.body!==body.trim() && existing.body!==body)throw new Error('Draft notes differ; rerun with the original summary and source commit');
 const draft=releaseByTag(tag);if(!draft)throw new Error('Created draft is not visible in the authenticated release list');
 const uploaded=paged(`releases/${draft.id}/assets?per_page=100`);
 if(uploaded.some(a=>!assets.some(x=>x.name===a.name)))throw new Error('Draft has unexpected assets; refusing to publish');
 const resume=join(out,'resume-download');
 for(const asset of uploaded) {
  const expected=assets.find(x=>x.name===asset.name);
  if(asset.size!==expected.bytes)throw new Error(`Draft asset differs: ${asset.name}`);
  download(tag,[asset.name],resume);const actual=fileIntegrity(join(resume,asset.name));
  if(actual.sha256!==expected.sha256)throw new Error(`Draft asset differs: ${asset.name}; never overwrite it`);
 }
 const missing=staged.filter(a=>!uploaded.some(x=>x.name===a.name));
 for(let i=0;i<missing.length;i+=20)gh('release','upload',tag,'--repo',repo,...missing.slice(i,i+20).map(a=>a.file));
 const check=join(out,'remote-check');verifyRemoteAssets(tag,assets,check);
 verifyRelease(join(check,`releases/${version}/manifest.json`),{previous,channel:join(check,'latest.json')});
 const latestBeforePublish=optional('releases/latest');
 if((latestBeforePublish?.id??null)!==(latest?.id??null))throw new Error('Latest changed during publication; leave draft for review');
 gh('release','edit',tag,'--repo',repo,'--draft=false','--latest');
 const published=api('releases/latest');
 if(published.tag_name!==tag || published.draft || published.prerelease)throw new Error('Latest release did not advance as expected');
 console.log(`Published ${published.html_url}; ${manifest.recordCount} records; public package ${manifest.publicPackage.bytes} bytes`);
});
