// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {gallery,mediaId} from './fixtures/media.mjs';
import {ids} from './fixtures/factory.mjs';
import {validateRecords,validateSchema,hash,jcs} from '../scripts/lib/catalog.mjs';
import {projectPublicMedia,validatePublicMediaContent,validatePublicMediaCache} from '../scripts/lib/nexttime-media.mjs';
function projected() {
 const content=JSON.parse(readFileSync(new URL('./fixtures/packages.json',import.meta.url)))[0].content;
 content.schemaVersion=2;content.authors=[];content.memories=[];const e=content.events[0];e.authorId=null;e.createdAt=null;e.updatedAt=null;
 const projection=projectPublicMedia(gallery(),ids.event,{releaseVersion:1});
 content.assets=projection.assets;content.publicSnapshots=projection.publicSnapshots;e.publicMedia=projection.publicMedia;e.coverAssetId=projection.coverAssetId;return content;
}
test('public photo projection carries exact bytes metadata, cover linkage and source rights',()=>{
 const c=projected();assert.doesNotThrow(()=>validatePublicMediaContent(c));assert.equal(c.assets.length,1);assert.equal(c.assets[0].kind,'photo');assert.equal(c.assets[0].width,1);assert.equal(c.assets[0].publicSource.reference.recordId,mediaId);
 assert.equal(c.events[0].coverAssetId,c.assets[0].id);assert.equal(c.events[0].publicMedia[0].assetId,c.assets[0].id);
 assert.equal(c.publicSnapshots.find(s=>s.record.id===mediaId).record.data.rights.license,'CC-BY-4.0');
 const again=projectPublicMedia(gallery(),ids.event,{releaseVersion:1});assert.equal(again.assets[0].id,c.assets[0].id);assert.equal(again.assets[0].revisionId,c.assets[0].revisionId);
 const manifest={format:'nexttime.package',containerVersion:2,contentSchemaVersion:2,packageId:ids.event,createdAt:'2026-11-30T00:00:00Z',generator:{name:'test',version:'2'},scope:'public_event',rootEventIds:[c.events[0].id],content:c,contentSha256:hash(jcs(c)),entries:c.assets.map(a=>({sha256:a.blobSha256,bytes:a.bytes,mimeType:a.mimeType}))};
 assert.doesNotThrow(()=>validateSchema(manifest,'urn:nexttime:schema:package:v2:content:v2'));assert.throws(()=>validateSchema(manifest,'urn:nexttime:schema:package:v2'));
});
test('public image assets cannot lose or falsify their snapshot, hash, dimensions or attribution',()=>{
 for(const change of [c=>c.publicSnapshots=[],c=>c.assets[0].blobSha256='0'.repeat(64),c=>c.assets[0].width=2,c=>c.assets[0].attribution=[],c=>c.events[0].publicMedia=[],c=>c.assets[0].publicSource.reference.revision=99,c=>c.publicSnapshots[0].record.data.title='篡改来源']) {
  const c=projected();change(c);assert.throws(()=>validatePublicMediaContent(c));
 }
});
test('link-only media yields an ordinary link without creating an offline asset',()=>{
 const r=gallery();r[2].data.coverMediaId=null;r[3].data.availability='link_only';r[3].data.files=[];
 const p=projectPublicMedia(r,ids.event,{releaseVersion:1});assert.equal(p.assets.length,0);assert.equal(p.publicMedia.length,0);assert.equal(p.coverAssetId,null);assert.equal(p.links[0].url,'https://example.com/synthetic-image');
 assert.throws(()=>projectPublicMedia(gallery(),ids.event,{releaseVersion:0}));
 assert.throws(()=>projectPublicMedia(gallery(),ids.event,{releaseVersion:1,variant:'original'}),/variant/i);
});
test('a local image cache cannot claim readiness before its exact bytes have been verified',()=>{
 const file=gallery()[3].data.files[0];const c={format:'nexttime.public-media-cache',schemaVersion:1,datasetId:'fddm',mediaRecordId:mediaId,mediaRevision:1,releaseVersion:1,file,state:'ready',receivedBytes:file.bytes,blobKey:`public/fddm/sha256/${file.sha256}`,updatedAt:'2026-11-30T00:00:00Z',verifiedAt:'2026-11-30T00:00:00Z',lastError:null};
 assert.doesNotThrow(()=>validatePublicMediaCache(c));
 for(const change of [x=>x.receivedBytes=0,x=>x.blobKey='public/fddm/sha256/'+ '0'.repeat(64),x=>x.verifiedAt=null,x=>x.lastError='integrity']) {const bad=structuredClone(c);change(bad);assert.throws(()=>validatePublicMediaCache(bad));}
 const pending={...c,state:'downloading',receivedBytes:0,blobKey:null,verifiedAt:null};assert.doesNotThrow(()=>validatePublicMediaCache(pending));
});
test('published synthetic media examples retain valid records, snapshots and content hashes',()=>{
 const records=JSON.parse(readFileSync(new URL('../docs/examples/public-media.json',import.meta.url)));
 assert.doesNotThrow(()=>validateRecords(records));
 const manifest=JSON.parse(readFileSync(new URL('../docs/examples/nexttime-public-media.json',import.meta.url)));
 assert.doesNotThrow(()=>validateSchema(manifest,'urn:nexttime:schema:package:v2:content:v2'));
 assert.doesNotThrow(()=>validatePublicMediaContent(manifest.content));assert.equal(manifest.contentSha256,hash(jcs(manifest.content)));
});
