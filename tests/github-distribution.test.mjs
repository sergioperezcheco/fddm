// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,rmSync,writeFileSync,symlinkSync,mkdirSync,readFileSync,copyFileSync} from 'node:fs';
import {execFileSync} from 'node:child_process';
import {tmpdir} from 'node:os';
import {join,basename,dirname} from 'node:path';
import {assetName,releaseTag,releaseVersion,planAssets,stageUploadAssets,selectBases,findRelease,restoreDraftRecords} from '../scripts/lib/github-distribution.mjs';
import {fileIntegrity} from '../scripts/lib/file-integrity.mjs';
import {buildPublicRelease} from '../scripts/lib/distribution.mjs';
import {verifyRelease} from '../scripts/lib/release.mjs';
import {source,artist,now} from './fixtures/factory.mjs';

test('logical release/media paths map to constrained GitHub asset names',()=>{
 assert.equal(assetName('releases/42/fddm-public.nexttime',42),'fddm-public-r42.nexttime');
 assert.equal(assetName('releases/3/fddm-public.nexttime',3),'fddm-public-r3.nexttime');
 const h='a'.repeat(64);assert.equal(assetName(`media/sha256/aa/${h}.png`,42),`${h}.png`);
 for(const path of ['../private.json','releases/41/manifest.json','releases/42/secret.json','media/sha256/ab/'+h+'.png','latest.json/../x'])assert.throws(()=>assetName(path,42));
 assert.equal(releaseTag(42),'catalog-r42');assert.equal(releaseVersion('catalog-r42'),42);
 for(const v of [0,-1,1.1,Number.MAX_SAFE_INTEGER+1])assert.throws(()=>releaseTag(v));
 for(const tag of ['v42','catalog-r01','catalog-r0','catalog-r42/../1'])assert.throws(()=>releaseVersion(tag));
});
test('incremental bases contain only published stable catalog versions up to the pinned latest',()=>{
 const rows=[{tag_name:'catalog-r1',draft:false,prerelease:false},{tag_name:'catalog-r3',draft:false,prerelease:false},{tag_name:'catalog-r2',draft:true,prerelease:false},{tag_name:'catalog-r4',draft:false,prerelease:false},{tag_name:'catalog-r5',draft:false,prerelease:true},{tag_name:'other',draft:false,prerelease:false}];
 assert.deepEqual(selectBases(rows,3).map(r=>r.tag_name),['catalog-r3','catalog-r1']);
 assert.throws(()=>selectBases(rows,2),/latest/i);
});
test('draft recovery locates an exact draft from the authenticated release list',()=>{
 const draft={id:123,tag_name:'catalog-r1',draft:true};
 assert.equal(findRelease([draft,{id:124,tag_name:'catalog-r2',draft:false}],'catalog-r1'),draft);
 assert.equal(findRelease([draft],'catalog-r3'),null);
 assert.throws(()=>findRelease([draft,{...draft,id:125}],'catalog-r1'),/duplicate/i);
});
test('draft recovery rebuilds the reserved ancestor data, not newer main data',t=>{
 const root=mkdtempSync(join(tmpdir(),'fddm-draft-source-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const git=(...args)=>execFileSync('git',args,{cwd:root,encoding:'utf8',stdio:['ignore','pipe','pipe']}).trim();
 git('init');git('config','user.name','Fixture');git('config','user.email','fixture@example.com');
 mkdirSync(join(root,'data/sources'),{recursive:true});const file=join(root,`data/sources/${source().id}.json`);writeFileSync(file,JSON.stringify(source()));
 git('add','.');git('commit','-m','original');const old=git('rev-parse','HEAD');
 const changed=source();changed.data.title='new unreserved contents';changed.revision=2;writeFileSync(file,JSON.stringify(changed));git('add','.');git('commit','-m','new data');
 const rows=restoreDraftRecords(root,old,join(root,'recovery'));
 assert.equal(rows.length,1);assert.equal(rows[0].data.title,'自创测试来源');assert.equal(rows[0].revision,1);
 assert.throws(()=>restoreDraftRecords(root,'../HEAD',join(root,'unsafe')),/commit/i);
});
test('asset planning includes the public package and no arbitrary local files',async t=>{
 const out=mkdtempSync(join(tmpdir(),'fddm-assets-'));t.after(()=>rmSync(out,{recursive:true,force:true}));
 const records=[source(),artist()];const m=await buildPublicRelease({records,out,version:1,publishedAt:now,sourceCommit:'a'.repeat(40)});
 writeFileSync(join(out,'private.json'),'PRIVATE_SENTINEL');
 assert.deepEqual(planAssets(out,m,records).map(a=>a.name).sort(),['fddm-public-r1.nexttime','latest.json','manifest.json','snapshot.ndjson.gz']);
});
test('upload staging uses versioned filenames and readback restores verifiable logical paths',async t=>{
 const out=mkdtempSync(join(tmpdir(),'fddm-upload-'));t.after(()=>rmSync(out,{recursive:true,force:true}));
 const records=[source(),artist()];
 const m=await buildPublicRelease({records,out,version:1,publishedAt:now,sourceCommit:'a'.repeat(40)});
 const uploads=stageUploadAssets(planAssets(out,m,records),join(out,'upload'));
 assert.deepEqual(uploads.map(a=>basename(a.file)).sort(),['fddm-public-r1.nexttime','latest.json','manifest.json','snapshot.ndjson.gz']);
 const packageAsset=uploads.find(a=>a.name==='fddm-public-r1.nexttime');
 assert.equal(packageAsset.path,'releases/1/fddm-public.nexttime');
 assert.deepEqual(readFileSync(packageAsset.file),readFileSync(join(out,m.publicPackage.path)));
 const restored=join(out,'readback');
 for(const asset of uploads){const file=join(restored,asset.path);mkdirSync(dirname(file),{recursive:true});copyFileSync(asset.file,file);}
 assert.equal(verifyRelease(join(restored,'releases/1/manifest.json'),{channel:join(restored,'latest.json')}).manifest.stateSha256,m.stateSha256);
});
test('release file hashing refuses symlinks and byte limits before consuming content',t=>{
 const out=mkdtempSync(join(tmpdir(),'fddm-integrity-'));t.after(()=>rmSync(out,{recursive:true,force:true}));
 const file=join(out,'data');writeFileSync(file,'abc');
 assert.deepEqual(fileIntegrity(file),{bytes:3,sha256:'ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad'});
 assert.throws(()=>fileIntegrity(file,{maxBytes:2}),/limit/i);symlinkSync(file,join(out,'link'));assert.throws(()=>fileIntegrity(join(out,'link')),/regular/i);
});
