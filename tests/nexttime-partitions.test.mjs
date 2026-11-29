// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateSchema,stateHash} from '../scripts/lib/catalog.mjs';
import {gallery} from './fixtures/media.mjs';
import {privateFixture} from './fixtures/partitions.mjs';
const module=()=>import('../scripts/lib/nexttime-partitions.mjs');
const content=(pub,priv=null)=>({format:'nexttime.content',schemaVersion:3,public:pub,private:priv});

test('public partitions preserve all raw records including tombstones and catalogs without events',async()=>{
 const {makePublicPartition,validatePartitionedContent}=await module();
 const records=gallery().filter(r=>r.kind!=='event');records.push({schemaVersion:2,id:'55555555-5555-4555-8555-555555555555',kind:'tombstone',revision:2,updatedAt:'2026-11-30T00:00:00Z',sources:[],data:{originalKind:'event',reason:'incorrect',replacedBy:null}});
 const pub=makePublicPartition(records);assert.doesNotThrow(()=>validatePartitionedContent(content(pub)));assert.equal(pub.records.length,4);assert.equal(pub.records.find(r=>r.kind==='tombstone').id,records[3].id);assert.equal(pub.recordSetSha256,stateHash(records));
 const bad=structuredClone(pub);bad.records[0].revision++;assert.throws(()=>validatePartitionedContent(content(bad)),/hash|digest/i);
});
test('combined content keeps personal edits separate and requires a nonempty partition selection',async()=>{
 const {makePublicPartition,validatePartitionedContent}=await module();const pub=makePublicPartition(gallery()),priv=privateFixture().partition;
 assert.doesNotThrow(()=>validatePartitionedContent(content(pub,priv)));assert.doesNotThrow(()=>validatePartitionedContent(content(null,priv)));
 assert.throws(()=>validatePartitionedContent(content(null,null)));assert.throws(()=>validatePartitionedContent({...content(pub),privateNotes:'leak'}));
 assert.throws(()=>validateSchema(content(pub),'urn:nexttime:schema:content:v2'));
});
test('private references cannot point to absent authors, memories, assets or public baselines',async()=>{
 const {validatePrivatePartition}=await module();
 for(const change of [p=>p.content.authors=[],p=>p.content.assets=[],p=>p.content.memories[0].eventId='00000000-0000-4000-8000-000000000000',p=>p.rootEventIds=[],p=>p.content.events.push(structuredClone(p.content.events[0]))]) {
  const p=privateFixture().partition;change(p);assert.throws(()=>validatePrivatePartition(p));
 }
 const m=JSON.parse(readFileSync(new URL('../docs/examples/nexttime-public-media.json',import.meta.url)));
 const p={format:'nexttime.private-partition',schemaVersion:1,scope:m.scope,rootEventIds:m.rootEventIds,content:m.content};
 assert.doesNotThrow(()=>validatePrivatePartition(p));p.content.publicSnapshots=p.content.publicSnapshots.filter(s=>s.record.kind!=='event');assert.throws(()=>validatePrivatePartition(p),/snapshot|baseline/i);
});
test('entry ownership is derived separately from public records and private assets',async()=>{
 const {makePublicPartition,expectedEntries}=await module();const pub=makePublicPartition(gallery()),priv=privateFixture().partition;
 const entries=expectedEntries(content(pub,priv));assert.equal(entries.length,2);assert.deepEqual(entries.map(e=>e.partition),['private','public']);
 assert.equal(entries[0].sha256,priv.content.assets[0].blobSha256);assert.equal(entries[1].sha256,pub.records.find(r=>r.kind==='media').data.files[0].sha256);
});
test('the published dual-partition example has valid separate hashes and content',async()=>{
 const {validatePartitionedContent,partitionHashes,expectedEntries}=await module();const {hash,jcs}=await import('../scripts/lib/catalog.mjs');
 const m=JSON.parse(readFileSync(new URL('../docs/examples/nexttime-partitions.json',import.meta.url)));
 assert.doesNotThrow(()=>validateSchema(m,'urn:nexttime:schema:package:v2:content:v3'));assert.doesNotThrow(()=>validatePartitionedContent(m.content));assert.equal(m.contentSha256,hash(jcs(m.content)));assert.deepEqual(m.partitionsSha256,partitionHashes(m.content));assert.deepEqual(m.entries,expectedEntries(m.content));
});
