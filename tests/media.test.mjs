// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync,existsSync,symlinkSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join,dirname} from 'node:path';
import {fileURLToPath} from 'node:url';
import {validateRecords,validateSchema} from '../scripts/lib/catalog.mjs';
import {buildRelease,verifyRelease} from '../scripts/lib/release.mjs';
import {mediaPath,readMediaFile} from '../scripts/lib/media.mjs';
import {planImport} from '../scripts/lib/importer.mjs';
import {source,artist,event,now,ids} from './fixtures/factory.mjs';
import {gallery,media,png,mediaId} from './fixtures/media.mjs';
const setup=t=>{const root=mkdtempSync(join(tmpdir(),'fddm-media-'));t.after(()=>rmSync(root,{recursive:true,force:true}));return root;};
const put=(root,record,bytes)=>{const path=join(root,record.data.files[0].path);mkdirSync(dirname(path),{recursive:true});writeFileSync(path,bytes);};
const opts={version:1,publishedAt:now,sourceCommit:'a'.repeat(40)};

test('v2 media records coexist with unchanged v1 records and explicit cover references',()=>{
 assert.doesNotThrow(()=>validateRecords(gallery()));
 assert.throws(()=>validateSchema(gallery()[2],'urn:fddm:schema:v1:record'));
 for(const kind of ['artist','album']) {
  const records=gallery();const owner=kind==='artist'?records[1]:{...event(),id:'55555555-5555-4555-8555-555555555555',kind:'album',data:{title:'专辑',artistIds:[ids.artist],releaseType:'album',edition:null,releaseDate:null,tracks:[],links:[]}};
  owner.schemaVersion=2;owner.data.coverMediaId=mediaId;owner.data.media=[{mediaId,role:kind==='artist'?'artist_photo':'album_cover',caption:''}];
  if(kind==='album')records.push(owner);assert.doesNotThrow(()=>validateRecords(records));
 }
});
test('covers and galleries cannot reference missing, withdrawn or duplicate media',()=>{
 for(const change of [r=>r.pop(),r=>r[2].data.media=[],r=>r[2].data.media.push({...r[2].data.media[0]}),r=>{r[3].data.availability='withdrawn';r[3].data.files=[];}]) {
  const records=gallery();change(records);assert.throws(()=>validateRecords(records));
 }
 const records=gallery();records[3].data.availability='link_only';records[3].data.files=[];records[3].data.rights={status:'unknown',license:null,attribution:null,evidenceUrl:null,allowRedistribution:false,allowDerivatives:false};
 assert.throws(()=>validateRecords(records));records[2].data.coverMediaId=null;assert.doesNotThrow(()=>validateRecords(records));
});
test('hosted images require redistribution evidence, exact hash paths and coherent variants',()=>{
 for(const change of [d=>d.rights.allowRedistribution=false,d=>d.rights.license=null,d=>d.rights.evidenceUrl=null,d=>d.rights.attribution=' ',d=>d.files[0].path=d.files[0].path.replace(/\.png$/,'.jpg'),d=>d.files[0].path='media/sha256/00/'+ '0'.repeat(64)+'.png',d=>d.files.push({...d.files[0]}),d=>{d.files[0].width=16000;d.files[0].height=16000;},d=>d.files[0].bytes=30*1024*1024]) {
  const records=gallery();change(records[3].data);assert.throws(()=>validateRecords(records));
 }
 const records=gallery();records[3].data.files.push({...records[3].data.files[0],role:'thumbnail'});records[3].data.rights.allowDerivatives=false;assert.throws(()=>validateRecords(records));
});
test('withdrawn images can remain as records only after links and covers are removed',()=>{
 const before=gallery(),after=structuredClone(before);after[3].data.availability='withdrawn';after[3].data.files=[];after[3].revision++;
 after[2].data.media=[];after[2].data.coverMediaId=null;after[2].revision++;assert.doesNotThrow(()=>validateRecords(after,{previousRecords:before}));
 const downgrade=structuredClone(after);downgrade[2].schemaVersion=1;delete downgrade[2].data.media;delete downgrade[2].data.coverMediaId;downgrade[2].revision++;
 assert.throws(()=>validateRecords(downgrade,{previousRecords:after}),/downgrade/i);
});
test('image releases copy verified bytes, support v1-to-v2 deltas and preserve old files',t=>{
 const root=setup(t),out=join(root,'out'),staging=join(root,'staging');const before=[source(),artist(),event()];
 buildRelease({...opts,records:before,out});const previous=join(out,'releases/1/manifest.json');
 const records=gallery();records[2].revision=2;put(staging,records[3],png());
 const m=buildRelease({...opts,version:2,records,out,mediaRoot:staging,previous:[previous]});
 assert.equal(m.protocolVersion,2);assert.equal(m.recordSchemaVersion,2);assert.equal(m.media.fileCount,1);assert.equal(m.media.totalBytes,png().length);
 assert.equal(m.deltas[0].changedRecordCount,2);assert.deepEqual(readFileSync(join(out,records[3].data.files[0].path)),png());
 assert.equal(verifyRelease(join(out,'releases/2/manifest.json'),{previous:[previous],channel:join(out,'latest.json')}).records.length,4);
 const next=structuredClone(records);next[2].revision++;next[2].data.media[0].caption='修订说明';
 buildRelease({...opts,version:3,records:next,out,previous:[join(out,'releases/2/manifest.json')]});
 assert.equal(verifyRelease(join(out,'releases/3/manifest.json'),{previous:[join(out,'releases/2/manifest.json')]}).manifest.deltas[0].changedRecordCount,1);
});
test('missing, corrupt or mislabeled image bytes prevent publication and channel changes',t=>{
 const root=setup(t);const records=gallery(),staging=join(root,'staging'),out=join(root,'out');
 assert.throws(()=>buildRelease({...opts,records,out,mediaRoot:staging}),/media|ENOENT/i);assert.equal(existsSync(join(out,'latest.json')),false);
 put(staging,records[3],Buffer.alloc(png().length));assert.throws(()=>buildRelease({...opts,records,out,mediaRoot:staging}),/hash|integrity/i);
 put(staging,records[3],png());records[3].data.files[0].width=2;
 assert.throws(()=>buildRelease({...opts,records,out,mediaRoot:staging}),/dimension/i);
});
test('Tencent reimport preserves v2 media associations while updating source-owned text',()=>{
 const row={key:'r1',date:'2026-01-01',location:'测试城',title:'自创演出',songs:[],links:[]};
 const config={sourceUrl:'https://example.com',sheetId:'s1',sourceId:ids.source,artistId:ids.artist,artistName:'自创乐队',title:'测试表',typeRules:[{pattern:'.*',value:'concert'}]};
 const first=planImport([row],{config,now});const current=structuredClone(first.records);const e=current.find(r=>r.kind==='event');e.schemaVersion=2;e.revision++;e.data.media=[{mediaId,role:'poster',caption:'人工维护'}];e.data.coverMediaId=mediaId;current.push(media());
 const next=planImport([{...row,songs:[{title:'新歌',links:[]}]}],{config,now,current,mapping:first.mapping});const changed=next.records.find(r=>r.kind==='event');
 assert.equal(next.conflicts.length,0);assert.equal(changed.schemaVersion,2);assert.equal(changed.data.coverMediaId,mediaId);assert.equal(changed.data.media[0].caption,'人工维护');assert.equal(changed.data.setlist[0].parts[0].title,'新歌');
});
test('staging a prepared image emits a reusable descriptor without a device filename',async t=>{
 const {execFileSync}=await import('node:child_process');const root=setup(t),input=join(root,'my-local-image.png'),out=join(root,'staged');writeFileSync(input,png());
 const cli=new URL('../scripts/stage-media.mjs',import.meta.url);
 const run=()=>JSON.parse(execFileSync(process.execPath,[fileURLToPath(cli),'--file',input,'--out',out,'--role','display'],{encoding:'utf8',stdio:['ignore','pipe','pipe']}));
 const file=run();assert.equal(file.width,1);assert.equal(file.height,1);assert.equal(file.mimeType,'image/png');assert.deepEqual(readFileSync(join(out,file.path)),png());assert.equal(JSON.stringify(file).includes('my-local-image'),false);assert.deepEqual(run(),file);
 writeFileSync(input,'not an image');assert.throws(run);
});
test('image replacement downloads new bytes and withdrawal does not require old blobs',t=>{
 const root=setup(t),out=join(root,'out'),staging=join(root,'staging');const records=gallery();put(staging,records[3],png());
 buildRelease({...opts,records,out,mediaRoot:staging});const p1=join(out,'releases/1/manifest.json');
 const next=gallery(png(0));next[3].revision=2;put(staging,next[3],png(0));
 buildRelease({...opts,version:2,records:next,out,mediaRoot:staging,previous:[p1]});const p2=join(out,'releases/2/manifest.json');
 assert.equal(verifyRelease(p2,{previous:[p1]}).manifest.deltas[0].changedRecordCount,1);
 const retired=structuredClone(next);retired[3].revision++;retired[3].data.availability='withdrawn';retired[3].data.files=[];retired[2].revision++;retired[2].data.coverMediaId=null;retired[2].data.media=[];
 rmSync(join(out,next[3].data.files[0].path));
 buildRelease({...opts,version:3,records:retired,out,previous:[p1,p2]});const result=verifyRelease(join(out,'releases/3/manifest.json'),{previous:[p1,p2]});assert.equal(result.manifest.media.fileCount,0);
});
test('a failed image update preserves the existing release channel and permits retry',t=>{
 const root=setup(t),out=join(root,'out'),staging=join(root,'staging'),before=gallery();put(staging,before[3],png());
 buildRelease({...opts,records:before,out,mediaRoot:staging});const previous=join(out,'releases/1/manifest.json'),channel=readFileSync(join(out,'latest.json'));
 const next=gallery(png(0));next[3].revision=2;
 const build=()=>buildRelease({...opts,version:2,records:next,out,mediaRoot:staging,previous:[previous]});
 assert.throws(build,/media|ENOENT/i);assert.deepEqual(readFileSync(join(out,'latest.json')),channel);assert.equal(existsSync(join(out,'releases/2')),false);
 put(staging,next[3],Buffer.alloc(png(0).length));assert.throws(build,/hash|integrity/i);assert.deepEqual(readFileSync(join(out,'latest.json')),channel);
 put(staging,next[3],png(0));build();assert.equal(verifyRelease(join(out,'releases/2/manifest.json'),{previous:[previous],channel:join(out,'latest.json')}).manifest.releaseVersion,2);
});
test('image readers reject symlinks and MIME labels that disagree with the bytes',t=>{
 const root=setup(t),record=media(),file=record.data.files[0],input=join(root,'input.png');writeFileSync(input,png());
 const target=join(root,file.path);mkdirSync(dirname(target),{recursive:true});symlinkSync(input,target);assert.throws(()=>readMediaFile(root,file),/Unsafe|symlink/i);
 rmSync(target);const wrong={...file,mimeType:'image/jpeg',path:mediaPath(file.sha256,'image/jpeg')};put(root,{data:{files:[wrong]}},png());assert.throws(()=>readMediaFile(root,wrong),/MIME/i);
});
test('v2 contributions accept reviewed image metadata while v1 rejects the extension',()=>{
 const contribution={documentType:'contribution',protocolVersion:2,datasetId:'fddm',repository:'solar-42/fddm',submissionId:ids.event,baseRelease:1,baseManifestSha256:'a'.repeat(64),summary:'自创图片贡献',changes:[{action:'create',record:media()}]};
 assert.doesNotThrow(()=>validateSchema(contribution,'urn:fddm:schema:v2:protocol'));
 assert.throws(()=>validateSchema({...contribution,protocolVersion:1},'urn:fddm:schema:v1:protocol'));
});
