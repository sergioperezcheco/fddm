// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync,mkdtempSync,writeFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import { artist,event,source,now } from './fixtures/factory.mjs';
import { validateRecords,recordHash,stateHash,loadRecords,writeRecords } from '../scripts/lib/catalog.mjs';
test('accepts a coherent catalog and rejects duplicate IDs and broken artist references',()=>{
 assert.doesNotThrow(()=>validateRecords([source(),artist(),event()]));assert.throws(()=>validateRecords([source(),event()]),/reference/i);assert.throws(()=>validateRecords([artist(),artist()]),/duplicate/i);
});
test('all public record kinds from the design validate with cross references',()=>{
 const records=JSON.parse(readFileSync(new URL('./fixtures/catalog.json',import.meta.url)));
 assert.doesNotThrow(()=>validateRecords(records));
});
test('hashes all record content independently of JSON key order',()=>{
 const a=artist(); assert.equal(recordHash(a),recordHash(Object.fromEntries(Object.entries(a).reverse())));
 assert.equal(stateHash([a,event()]),stateHash([event(),a]));a.data.name+=' changed';assert.notEqual(recordHash(a),recordHash(artist()));
});
test('requires revision increments and durable tombstones for removals',()=>{
 const a=artist(),e=event(),old=[source(),a,e];const changed=structuredClone(e);changed.data.title='修改';
 assert.throws(()=>validateRecords([source(),a,changed],{previousRecords:old}),/revision/i);
 assert.throws(()=>validateRecords([source(),a],{previousRecords:old}),/missing|tombstone/i);
 const tomb={schemaVersion:1,id:e.id,kind:'tombstone',revision:2,updatedAt:now,sources:[],data:{originalKind:'event',reason:'incorrect',replacedBy:null}};
 assert.doesNotThrow(()=>validateRecords([source(),a,tomb],{previousRecords:old}));
});
test('rejects blank titles, full-empty setlists, invalid country codes and non-UTC revision time',()=>{
 for(const change of [e=>e.data.title=' ',e=>e.data.setlistStatus='complete',e=>e.data.location.countryCode='ZZ',e=>e.updatedAt='2026-11-29T08:00:00+08:00']) {
   const e=event();change(e);assert.throws(()=>validateRecords([source(),artist(),e]));
 }
});
test('Finder metadata does not block catalog loading while private packages are rejected',t=>{
 const root=mkdtempSync(join(tmpdir(),'fddm-metadata-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 writeRecords(root,[source(),artist(),event()]);
 writeFileSync(join(root,'.DS_Store'),Buffer.from([0,1,2]));
 writeFileSync(join(root,'events','.DS_Store'),Buffer.from([3,4,5]));
 assert.equal(loadRecords(root).length,3);
 writeFileSync(join(root,'events','private.nexttime'),'synthetic private package');
 assert.throws(()=>loadRecords(root),/Unexpected data file/);
});
test('public records cannot retain a platform sharing token',()=>{
 const e=event();e.data.links=[{label:'测试链接',kind:'other',url:'https://example.com/?xsec_token=synthetic-token'}];
 assert.throws(()=>validateRecords([source(),artist(),e]),/Unsafe public URL/);
});
