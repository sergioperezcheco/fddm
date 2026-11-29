// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,readFileSync,writeFileSync,existsSync,rmSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {execFileSync} from 'node:child_process';
import {fileURLToPath} from 'node:url';
import {loadRecords,stateHash,sorted} from '../scripts/lib/catalog.mjs';
import {gallery,png} from './fixtures/media.mjs';
import {privateFixture,rawPackage,digest} from './fixtures/partitions.mjs';
const module=()=>import('../scripts/lib/nexttime-package.mjs');
const setup=t=>{const root=mkdtempSync(join(tmpdir(),'fddm-package-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;};
const put=(root,path,bytes)=>{mkdirSync(dirname(join(root,path)),{recursive:true});writeFileSync(join(root,path),bytes);};
const privatePath=sha=>`media/sha256/${sha.slice(0,2)}/${sha}`;
function inputs(root) {
 const records=gallery(),priv=privateFixture();put(root,records[3].data.files[0].path,png());put(root,privatePath(priv.partition.content.assets[0].blobSha256),priv.bytes);
 return {records,privatePartition:priv.partition,publicMediaRoot:root,privateMediaRoot:root};
}
test('public catalog and every public image byte survive pack and unpack unchanged',async t=>{
 const {packPackage,verifyPackage,unpackPackage}=await module(),root=setup(t),i=inputs(root),file=join(root,'public.nexttime');
 await packPackage({...i,privatePartition:null,out:file});const result=await verifyPackage(file);assert.equal(result.manifest.contentSchemaVersion,3);assert.equal(result.manifest.scope,'public_catalog');assert.equal(result.manifest.content.private,null);
 await unpackPackage({file,out:join(root,'restored')});assert.deepEqual(sorted(loadRecords(join(root,'restored/public/data'))),sorted(i.records));assert.equal(stateHash(loadRecords(join(root,'restored/public/data'))),stateHash(i.records));assert.deepEqual(readFileSync(join(root,'restored/public',i.records[3].data.files[0].path)),png());assert.equal(existsSync(join(root,'restored/private')),false);
});
test('combined archives preserve private content and extracting public removes all private bytes and text',async t=>{
 const {packPackage,verifyPackage,unpackPackage,publicPackage}=await module(),root=setup(t),i=inputs(root),file=join(root,'combined.nexttime');
 await packPackage({...i,out:file});const verified=await verifyPackage(file);assert.equal(verified.manifest.scope,'combined');assert.deepEqual(verified.manifest.content.private,i.privatePartition);
 await unpackPackage({file,out:join(root,'both')});assert.deepEqual(JSON.parse(readFileSync(join(root,'both/private/content.json'))),i.privatePartition);assert.deepEqual(readFileSync(join(root,'both/private',privatePath(i.privatePartition.content.assets[0].blobSha256))),png(0));
 const publicFile=join(root,'public.nexttime');await publicPackage({file,out:publicFile});const pub=await verifyPackage(publicFile);assert.equal(pub.manifest.content.private,null);assert.equal(pub.entries.length,1);const bytes=readFileSync(publicFile);assert.equal(bytes.includes(Buffer.from('PRIVATE_SENTINEL')),false);assert.equal(bytes.includes(png(0)),false);
 await unpackPackage({file,out:join(root,'public-only'),partition:'public'});assert.equal(existsSync(join(root,'public-only/private')),false);
 await unpackPackage({file,out:join(root,'private-only'),partition:'private'});assert.equal(existsSync(join(root,'private-only/public')),false);assert.deepEqual(JSON.parse(readFileSync(join(root,'private-only/private/content.json'))),i.privatePartition);
});
test('private-only archives need no public catalog and cannot be promoted to a public package',async t=>{
 const {packPackage,verifyPackage,unpackPackage,publicPackage}=await module(),root=setup(t),i=inputs(root),file=join(root,'private.nexttime');await packPackage({...i,records:null,out:file});assert.equal((await verifyPackage(file)).manifest.scope,'private_content');
 await unpackPackage({file,out:join(root,'out')});assert.equal(existsSync(join(root,'out/public')),false);assert.deepEqual(JSON.parse(readFileSync(join(root,'out/private/content.json'))),i.privatePartition);
 await assert.rejects(()=>publicPackage({file,out:join(root,'no.nexttime')}),/public/i);assert.equal(existsSync(join(root,'no.nexttime')),false);
});
test('missing or corrupt media prevents any package from being published',async t=>{
 const {packPackage}=await module(),root=setup(t),i=inputs(root),out=join(root,'missing.nexttime'),path=join(root,i.records[3].data.files[0].path);rmSync(path);
 await assert.rejects(()=>packPackage({...i,out}));assert.equal(existsSync(out),false);writeFileSync(path,Buffer.alloc(png().length));await assert.rejects(()=>packPackage({...i,out}),/hash|integrity/i);assert.equal(existsSync(out),false);
});
test('verification rejects changed payloads, trailing bytes and malicious manifest lengths before extraction',async t=>{
 const {packPackage,verifyPackage,unpackPackage}=await module(),root=setup(t),i=inputs(root),good=join(root,'good.nexttime');await packPackage({...i,out:good});const original=readFileSync(good);
 const variants=[Buffer.from(original),Buffer.concat([original,Buffer.from([0])]),Buffer.from(original),Buffer.from(original)];variants[3][variants[3].length-1]^=1;variants[0][variants[0].length-33]^=1;variants[2].writeBigUInt64BE(999999999999n,8);
 for(let k=0;k<variants.length;k++){const file=join(root,`bad${k}.nexttime`);writeFileSync(file,variants[k]);await assert.rejects(()=>verifyPackage(file));const out=join(root,`out${k}`);await assert.rejects(()=>unpackPackage({file,out}));assert.equal(existsSync(out),false);}
});
test('rehashed manifests cannot hide orphan entries, incorrect partition hashes or public-private ownership changes',async t=>{
 const {packPackage,verifyPackage}=await module(),root=setup(t),i=inputs(root),good=join(root,'good.nexttime');await packPackage({...i,out:good});const {manifest}=await verifyPackage(good);
 const changes=[m=>m.partitionsSha256.private='0'.repeat(64),m=>m.entries[0].partition='public',m=>m.entries.pop(),m=>m.contentSchemaVersion=99,m=>m.content.public.records[0].revision++];
 for(let k=0;k<changes.length;k++){const m=structuredClone(manifest);changes[k](m);const bad=join(root,`rehashed${k}.nexttime`);writeFileSync(bad,rawPackage(m,[png(0),png()]));await assert.rejects(()=>verifyPackage(bad));}
});
test('pack and unpack refuse existing destinations and symbolic-link source blobs',async t=>{
 const {packPackage,unpackPackage}=await module(),root=setup(t),i=inputs(root),file=join(root,'good.nexttime');await packPackage({...i,out:file});const before=readFileSync(file);await assert.rejects(()=>packPackage({...i,out:file}),/exist/i);assert.deepEqual(readFileSync(file),before);
 const out=join(root,'existing');mkdirSync(out);writeFileSync(join(out,'keep'),'untouched');await assert.rejects(()=>unpackPackage({file,out}),/exist/i);assert.equal(readFileSync(join(out,'keep'),'utf8'),'untouched');
 const asset=i.privatePartition.content.assets[0],path=join(root,privatePath(asset.blobSha256));rmSync(path);writeFileSync(join(root,'source'),png(0));symlinkSync(join(root,'source'),path);await assert.rejects(()=>packPackage({...i,out:join(root,'symlink.nexttime')}),/symlink|regular/i);
});
test('valid legacy content 1 and 2 packages migrate without inventing canonical public records',async t=>{
 const {migratePackage,verifyPackage}=await module(),root=setup(t);
 const fixtures=[JSON.parse(readFileSync(new URL('./fixtures/packages.json',import.meta.url)))[0],JSON.parse(readFileSync(new URL('../docs/examples/nexttime-public-media.json',import.meta.url)))];
 for(let k=0;k<fixtures.length;k++){const legacy=fixtures[k],file=join(root,`legacy${k}.nexttime`),out=join(root,`new${k}.nexttime`);writeFileSync(file,rawPackage(legacy,k?[png()]:[]));await migratePackage({file,out});const {manifest}=await verifyPackage(out);assert.equal(manifest.content.public,null);const expected=structuredClone(legacy.content);expected.schemaVersion=2;expected.assets.forEach(a=>{a.publicSource??=null;});assert.deepEqual(manifest.content.private.content,expected);assert.equal(manifest.entries.length,legacy.entries.length);}
});
test('CLI packs a no-image catalog and verifies and extracts it using explicit paths',async t=>{
 const root=setup(t),cli=fileURLToPath(new URL('../scripts/nexttime.mjs',import.meta.url)),data=join(root,'data');mkdirSync(data);const records=gallery().slice(0,2);for(const r of records)put(data,`${r.kind==='artist'?'artists':'sources'}/${r.id}.json`,JSON.stringify(r));
 const run=(...args)=>execFileSync(process.execPath,[cli,...args],{encoding:'utf8',stdio:['ignore','pipe','pipe']});const file=join(root,'cli.nexttime');run('--action','pack','--data',data,'--out',file);assert.match(run('--action','verify','--file',file),/public_catalog/);run('--action','unpack','--file',file,'--out',join(root,'out'));assert.deepEqual(sorted(loadRecords(join(root,'out/public/data'))),sorted(records));
});
test('public and private copies with the same digest stay independently owned',async t=>{
 const {packPackage,verifyPackage,publicPackage}=await module(),root=setup(t),i=inputs(root),asset=i.privatePartition.content.assets[0];asset.blobSha256=digest(png());asset.bytes=png().length;put(root,privatePath(asset.blobSha256),png());
 const file=join(root,'shared.nexttime');await packPackage({...i,out:file});const both=await verifyPackage(file);assert.equal(both.entries.length,2);assert.equal(both.entries[0].sha256,both.entries[1].sha256);assert.notEqual(both.entries[0].offset,both.entries[1].offset);
 const out=join(root,'only-public.nexttime');await publicPackage({file,out});const pub=await verifyPackage(out);assert.equal(pub.entries.length,1);assert.equal(pub.entries[0].partition,'public');assert.equal(readFileSync(out).includes(Buffer.from('PRIVATE_')),false);
});
test('all public image variants survive instead of selecting only the display image',async t=>{
 const {packPackage,unpackPackage,verifyPackage}=await module(),root=setup(t),i=inputs(root),sha=digest(png(0)),variant={...i.records[3].data.files[0],role:'original',sha256:sha,path:`media/sha256/${sha.slice(0,2)}/${sha}.png`,bytes:png(0).length};i.records[3].data.files.push(variant);put(root,variant.path,png(0));
 const file=join(root,'variants.nexttime');await packPackage({...i,privatePartition:null,out:file});assert.equal((await verifyPackage(file)).entries.length,2);await unpackPackage({file,out:join(root,'out')});assert.deepEqual(readFileSync(join(root,'out/public',variant.path)),png(0));assert.deepEqual(sorted(loadRecords(join(root,'out/public/data'))),sorted(i.records));
});
test('all catalog entity kinds and tombstones survive a metadata-only archive',async t=>{
 const {packPackage,unpackPackage}=await module(),root=setup(t),records=JSON.parse(readFileSync(new URL('./fixtures/catalog.json',import.meta.url)));
 const file=join(root,'catalog.nexttime');await packPackage({records,out:file});await unpackPackage({file,out:join(root,'out')});assert.deepEqual(sorted(loadRecords(join(root,'out/public/data'))),sorted(records));assert.ok(records.some(r=>r.kind==='tombstone'));assert.ok(records.some(r=>r.kind==='lyrics'));assert.ok(records.some(r=>r.kind==='album'));
});
test('magic bytes must match exactly even when a modified header has a valid footer',async t=>{
 const {packPackage,verifyPackage}=await module(),root=setup(t),i=inputs(root),file=join(root,'good.nexttime');await packPackage({...i,out:file});const bytes=readFileSync(file);bytes[0]|=0x80;Buffer.from(digest(bytes.subarray(0,-32)),'hex').copy(bytes,bytes.length-32);const bad=join(root,'highbit.nexttime');writeFileSync(bad,bytes);await assert.rejects(()=>verifyPackage(bad),/magic/i);
});
test('a public image with matching hashes but an invalid header is not published',async t=>{
 const {packPackage}=await module(),root=setup(t),i=inputs(root),bytes=Buffer.alloc(69),sha=digest(bytes);Object.assign(i.records[3].data.files[0],{sha256:sha,path:`media/sha256/${sha.slice(0,2)}/${sha}.png`,bytes:bytes.length});put(root,i.records[3].data.files[0].path,bytes);
 const out=join(root,'bad-image.nexttime');await assert.rejects(()=>packPackage({...i,out}),/header|MIME/i);assert.equal(existsSync(out),false);
});
test('multi-chunk private bytes are copied exactly through a complete round trip',async t=>{
 const {packPackage,unpackPackage}=await module(),root=setup(t),i=inputs(root),bytes=Buffer.alloc(2*1024*1024+137,0x5a),asset=i.privatePartition.content.assets[0];asset.kind='video';asset.mimeType='video/mp4';asset.durationMs=1000;asset.blobSha256=digest(bytes);asset.bytes=bytes.length;put(root,privatePath(asset.blobSha256),bytes);
 const file=join(root,'large.nexttime');await packPackage({...i,records:null,out:file});await unpackPackage({file,out:join(root,'out')});assert.deepEqual(readFileSync(join(root,'out/private',privatePath(asset.blobSha256))),bytes);
});
test('public withdrawal leaves private memories and adopted baseline snapshots intact',async t=>{
 const {packPackage,verifyPackage}=await module(),root=setup(t),i=inputs(root),before=structuredClone(i.records);
 const {recordHash}=await import('../scripts/lib/catalog.mjs');const refs=before.map(record=>({reference:{datasetId:'fddm',recordId:record.id,revision:record.revision,releaseVersion:1,recordSha256:recordHash(record)},record}));
 i.privatePartition.content.publicSnapshots=refs;i.privatePartition.content.events[0].publicRef=refs[2].reference;
 i.records[2].revision++;i.records[2].data.coverMediaId=null;i.records[2].data.media=[];i.records[3]={...i.records[3],kind:'tombstone',revision:2,data:{originalKind:'media',reason:'rights',replacedBy:null}};
 const file=join(root,'withdrawn.nexttime');await packPackage({...i,out:file});const {manifest}=await verifyPackage(file);assert.deepEqual(manifest.content.private,i.privatePartition);assert.equal(manifest.content.private.content.memories.length,1);assert.equal(manifest.entries.filter(e=>e.partition==='public').length,0);
});
test('legacy v1 assets migrate with null publicSource and unchanged bytes',async t=>{
 const {migratePackage,unpackPackage,verifyPackage}=await module(),root=setup(t),p=privateFixture(),legacy=JSON.parse(readFileSync(new URL('./fixtures/packages.json',import.meta.url)))[0];
 const {jcs,hash}=await import('../scripts/lib/catalog.mjs');legacy.content=p.partition.content;legacy.content.schemaVersion=1;delete legacy.content.assets[0].publicSource;legacy.contentSha256=hash(jcs(legacy.content));legacy.entries=legacy.content.assets.map(a=>({sha256:a.blobSha256,bytes:a.bytes,mimeType:a.mimeType}));
 const file=join(root,'v1.nexttime'),out=join(root,'v3.nexttime');writeFileSync(file,rawPackage(legacy,[p.bytes]));await migratePackage({file,out});const {manifest}=await verifyPackage(out);assert.equal(manifest.content.private.content.assets[0].publicSource,null);await unpackPackage({file:out,out:join(root,'restored')});assert.deepEqual(readFileSync(join(root,'restored/private',privatePath(legacy.entries[0].sha256))),p.bytes);
});
test('non-regular package inputs are rejected without waiting for bytes',{skip:process.platform==='win32'},t=>{
 const root=setup(t),pipe=join(root,'pipe.nexttime'),cli=fileURLToPath(new URL('../scripts/nexttime.mjs',import.meta.url));execFileSync('mkfifo',[pipe]);
 assert.throws(()=>execFileSync(process.execPath,[cli,'--action','verify','--file',pipe],{encoding:'utf8',stdio:['ignore','pipe','pipe'],timeout:1500}),error=>error.code!=='ETIMEDOUT' && /regular file/i.test(String(error.stderr)));
});
