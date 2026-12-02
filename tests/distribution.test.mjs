// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,mkdirSync,existsSync,copyFileSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {artist,event,source,now} from './fixtures/factory.mjs';
import {gallery,png} from './fixtures/media.mjs';
import {privateFixture} from './fixtures/partitions.mjs';
import {buildPublicRelease} from '../scripts/lib/distribution.mjs';
import {buildRelease,verifyRelease} from '../scripts/lib/release.mjs';
import {verifyPackage,packPackage} from '../scripts/lib/nexttime-package.mjs';
import {hash,jcs} from '../scripts/lib/catalog.mjs';

const options={records:[source(),artist(),event()],version:1,publishedAt:now,sourceCommit:'a'.repeat(40)};
function dir(t){const p=mkdtempSync(join(tmpdir(),'fddm-distribution-'));t.after(()=>rmSync(p,{recursive:true,force:true}));return p;}
test('official distribution binds a public-only NextTime package to exactly the released records',async t=>{
 const out=dir(t);const m=await buildPublicRelease({...options,out});
 assert.equal(m.protocolVersion,3);assert.equal(m.recordSchemaVersion,1);
 assert.equal(m.publicPackage.path,'releases/1/fddm-public.nexttime');
 assert.equal(m.publicPackage.recordSetSha256,m.stateSha256);
 const result=await verifyPackage(join(out,m.publicPackage.path));
 assert.equal(result.manifest.content.private,null);assert.equal(result.manifest.scope,'public_catalog');
 assert.equal(result.manifest.createdAt,now);assert.equal(result.manifest.content.public.records.length,3);
 assert.equal(verifyRelease(join(out,'releases/1/manifest.json'),{channel:join(out,'latest.json')}).manifest.protocolVersion,3);
});
test('fixed release inputs produce identical packages and manifests',async t=>{
 const a=dir(t),b=dir(t);await buildPublicRelease({...options,out:a});await buildPublicRelease({...options,out:b});
 for(const name of ['fddm-public.nexttime','manifest.json'])assert.deepEqual(readFileSync(join(a,'releases/1',name)),readFileSync(join(b,'releases/1',name)));
 await assert.rejects(()=>buildPublicRelease({...options,out:a}),/exists|immutable/i);
});
test('package corruption is rejected even when the snapshot is intact',async t=>{
 const out=dir(t),m=await buildPublicRelease({...options,out});const file=join(out,m.publicPackage.path),b=readFileSync(file);b[30]^=1;writeFileSync(file,b);
 assert.throws(()=>verifyRelease(join(out,'releases/1/manifest.json')),/hash|integrity/i);
});
test('a valid different public package cannot substitute for the released snapshot',async t=>{
 const out=dir(t),m=await buildPublicRelease({...options,out});
 const different=structuredClone(options.records);different[2].data.title='另一份资料';
 const file=join(out,'other.nexttime');await packPackage({records:different,out:file});
 copyFileSync(file,join(out,m.publicPackage.path));const b=readFileSync(file);m.publicPackage.bytes=b.length;m.publicPackage.sha256=hash(b);
 writeFileSync(join(out,'releases/1/manifest.json'),jcs(m)+'\n');
 assert.throws(()=>verifyRelease(join(out,'releases/1/manifest.json')),/package.*state|package.*snapshot/i);
});
test('a combined package cannot enter an official release even when its public state matches',async t=>{
 const out=dir(t),file=join(out,'combined.nexttime');
 await packPackage({records:options.records,privatePartition:privateFixture({photo:false}).partition,out:file});
 assert.throws(()=>buildRelease({...options,out,packageFile:file}),/only.*public|public.*partition/i);
 assert.equal(existsSync(join(out,'latest.json')),false);assert.equal(existsSync(join(out,'releases/1')),false);
});
test('later public releases verify direct deltas and reject stale or unchanged baselines',async t=>{
 const out=dir(t);await buildPublicRelease({...options,out});const base=join(out,'releases/1/manifest.json');
 const records=structuredClone(options.records);records[2].revision++;records[2].data.title='更正演出';
 await buildPublicRelease({...options,records,out,version:2,previous:[base]});
 const p2=join(out,'releases/2/manifest.json');assert.equal(verifyRelease(p2,{previous:[base]}).records.find(r=>r.kind==='event').data.title,'更正演出');
 const latest=readFileSync(join(out,'latest.json'));
 await assert.rejects(()=>buildPublicRelease({...options,records,out,version:3,previous:[base]}),/current channel|latest/i);
 await assert.rejects(()=>buildPublicRelease({...options,records,out,version:3,previous:[p2]}),/unchanged/i);
 assert.deepEqual(readFileSync(join(out,'latest.json')),latest);assert.equal(existsSync(join(out,'releases/3')),false);
});
test('release v1 baselines can upgrade to v3 without rewriting records',async t=>{
 const out=dir(t);buildRelease({...options,out});const records=structuredClone(options.records);records[2].revision++;records[2].data.title='格式升级后的修正';
 await buildPublicRelease({...options,records,out,version:2,previous:[join(out,'releases/1/manifest.json')]});
 assert.equal(verifyRelease(join(out,'releases/2/manifest.json'),{previous:[join(out,'releases/1/manifest.json')]}).manifest.protocolVersion,3);
});
test('explicit repackaging preserves records and old releases without an empty delta',async t=>{
 const out=dir(t);await buildPublicRelease({...options,out});const p1=join(out,'releases/1/manifest.json');
 const records=structuredClone(options.records);records[2].revision++;records[2].data.title='更正演出';
 const prior=await buildPublicRelease({...options,records,out,version:2,previous:[p1]});
 const p2=join(out,'releases/2/manifest.json'),original=readFileSync(p2);
 const m=await buildPublicRelease({...options,records,out,version:3,previous:[p1,p2],repackageFrom:2,summary:'沿用 r2 数据，调整分发方式'});
 assert.equal(m.previousReleaseVersion,2);assert.equal(m.stateSha256,prior.stateSha256);
 assert.deepEqual(m.deltas.map(d=>d.fromVersion),[1]);
 assert.equal(existsSync(join(out,'releases/3/delta-from-2.ndjson.gz')),false);
 assert.deepEqual(readFileSync(p2),original);
 assert.deepEqual(readFileSync(join(out,m.snapshot.path)),readFileSync(join(out,prior.snapshot.path)));
 const verified=verifyRelease(join(out,'releases/3/manifest.json'),{previous:[p1,p2],channel:join(out,'latest.json')});
 assert.deepEqual(verified.records,verifyRelease(p2,{previous:[p1]}).records);
 const pkg=await verifyPackage(join(out,m.publicPackage.path));
 assert.equal(pkg.manifest.content.private,null);assert.equal(pkg.manifest.content.public.recordSetSha256,prior.stateSha256);
});
test('repackaging requires the exact latest baseline and unchanged public data',async t=>{
 const out=dir(t);
 await assert.rejects(()=>buildPublicRelease({...options,out,repackageFrom:1}),/repackage.*baseline/i);
 await buildPublicRelease({...options,out});const p1=join(out,'releases/1/manifest.json');
 const records=structuredClone(options.records);records[2].revision++;records[2].data.title='有数据变更';
 const latest=readFileSync(join(out,'latest.json'));
 for(const repackageFrom of [0,-1,1.5,NaN,'1']) {
  await assert.rejects(()=>buildPublicRelease({...options,out,version:2,previous:[p1],repackageFrom}),/invalid.*repackage/i);
 }
 await assert.rejects(()=>buildPublicRelease({...options,out,version:2,previous:[p1],repackageFrom:2}),/repackage.*latest baseline/i);
 await assert.rejects(()=>buildPublicRelease({...options,records,out,version:2,previous:[p1],repackageFrom:1}),/repackage.*unchanged/i);
 assert.deepEqual(readFileSync(join(out,'latest.json')),latest);assert.equal(existsSync(join(out,'releases/2')),false);
});
test('every hosted public image is included and missing bytes do not advance the channel',async t=>{
 const out=dir(t),staging=dir(t),records=gallery(),f=records.at(-1).data.files[0];
 await assert.rejects(()=>buildPublicRelease({...options,records,out}),/media|ENOENT|missing/i);
 assert.equal(existsSync(join(out,'latest.json')),false);
 mkdirSync(dirname(join(staging,f.path)),{recursive:true});writeFileSync(join(staging,f.path),png());
 const m=await buildPublicRelease({...options,records,out,mediaRoot:staging});
 assert.equal(m.media.fileCount,1);assert.equal(m.recordSchemaVersion,2);
 assert.equal((await verifyPackage(join(out,m.publicPackage.path))).entries.length,1);
 verifyRelease(join(out,'releases/1/manifest.json'));
});
