// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,readFileSync,writeFileSync,rmSync,existsSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {artist,event,source,now} from './fixtures/factory.mjs';
import {buildRelease,verifyRelease} from '../scripts/lib/release.mjs';
import {stateHash} from '../scripts/lib/catalog.mjs';
test('full snapshot and cumulative delta reproduce the same reviewed state',t=>{
 const out=mkdtempSync(join(tmpdir(),'fddm-release-'));t.after(()=>rmSync(out,{recursive:true,force:true}));
 const records=[source(),artist(),event()];
 buildRelease({records,out,version:1,publishedAt:now,sourceCommit:'a'.repeat(40)});
 const previous=join(out,'releases/1/manifest.json');
 const next=structuredClone(records);next[2].revision++;next[2].data.title='更正标题';
 buildRelease({records:next,out,version:2,publishedAt:now,sourceCommit:'b'.repeat(40),previous:[previous]});
 const verified=verifyRelease(join(out,'releases/2/manifest.json'),{previous:[previous]});
 assert.equal(verified.manifest.deltas[0].changedRecordCount,1);assert.equal(stateHash(verified.records),stateHash(next));
 const bytes=readFileSync(join(out,'releases/2/snapshot.ndjson.gz'));bytes[20]^=1;writeFileSync(join(out,'releases/2/snapshot.ndjson.gz'),bytes);
 assert.throws(()=>verifyRelease(join(out,'releases/2/manifest.json')),/hash|integrity/i);
});
test('deterministic rebuilds, unchanged states and published version immutability',t=>{
 const a=mkdtempSync(join(tmpdir(),'fddm-a-')),b=mkdtempSync(join(tmpdir(),'fddm-b-'));t.after(()=>{rmSync(a,{recursive:true,force:true});rmSync(b,{recursive:true,force:true});});
 const options={records:[source(),artist()],version:1,publishedAt:now,sourceCommit:'c'.repeat(40)};
 buildRelease({...options,out:a});buildRelease({...options,out:b});
 assert.deepEqual(readFileSync(join(a,'releases/1/manifest.json')),readFileSync(join(b,'releases/1/manifest.json')));
 assert.throws(()=>buildRelease({...options,out:a}),/exists|immutable/i);
 assert.throws(()=>buildRelease({...options,out:a,version:2,previous:[join(a,'releases/1/manifest.json')]}),/unchanged/i);
});
test('cumulative deltas include a later-added record at its newest revision',t=>{
 const out=mkdtempSync(join(tmpdir(),'fddm-cumulative-'));t.after(()=>rmSync(out,{recursive:true,force:true}));
 const opts={out,publishedAt:now,sourceCommit:'d'.repeat(40)};
 buildRelease({...opts,records:[source(),artist()],version:1});
 const p1=join(out,'releases/1/manifest.json');
 buildRelease({...opts,records:[source(),artist(),event()],version:2,previous:[p1]});
 const e=event();e.revision=2;e.data.title='第二次修正';
 const p2=join(out,'releases/2/manifest.json');
 assert.doesNotThrow(()=>buildRelease({...opts,records:[source(),artist(),e],version:3,previous:[p1,p2]}));
 const verified=verifyRelease(join(out,'releases/3/manifest.json'),{previous:[p1,p2]});assert.equal(verified.manifest.deltas.length,2);
});
test('a stale base cannot silently remove records introduced by the current channel',t=>{
 const out=mkdtempSync(join(tmpdir(),'fddm-stale-base-'));t.after(()=>rmSync(out,{recursive:true,force:true}));
 const opts={out,publishedAt:now,sourceCommit:'e'.repeat(40)};
 buildRelease({...opts,records:[source(),artist()],version:1});
 const p1=join(out,'releases/1/manifest.json');
 buildRelease({...opts,records:[source(),artist(),event()],version:2,previous:[p1]});
 const latest=readFileSync(join(out,'latest.json'));
 const changedArtist=artist();changedArtist.revision=2;changedArtist.data.name='更正艺人名称';
 assert.throws(()=>buildRelease({...opts,records:[source(),changedArtist],version:3,previous:[p1]}),/current channel|latest/i);
 assert.deepEqual(readFileSync(join(out,'latest.json')),latest);
 assert.equal(existsSync(join(out,'releases/3')),false);
});
test('a different manifest with the same version cannot substitute for the current channel',t=>{
 const out=mkdtempSync(join(tmpdir(),'fddm-channel-')),fork=mkdtempSync(join(tmpdir(),'fddm-fork-'));
 t.after(()=>{rmSync(out,{recursive:true,force:true});rmSync(fork,{recursive:true,force:true});});
 const opts={publishedAt:now,sourceCommit:'f'.repeat(40)};
 for(const root of [out,fork])buildRelease({...opts,out:root,records:[source(),artist()],version:1});
 buildRelease({...opts,out,records:[source(),artist(),event()],version:2,previous:[join(out,'releases/1/manifest.json')]});
 const changedArtist=artist();changedArtist.revision=2;changedArtist.data.name='另一分支的名称';
 buildRelease({...opts,out:fork,records:[source(),changedArtist],version:2,previous:[join(fork,'releases/1/manifest.json')]});
 changedArtist.revision=3;changedArtist.data.name='继续修改名称';
 const latest=readFileSync(join(out,'latest.json'));
 assert.throws(()=>buildRelease({...opts,out,records:[source(),changedArtist],version:3,previous:[join(fork,'releases/2/manifest.json')]}),/current channel|latest/i);
 assert.deepEqual(readFileSync(join(out,'latest.json')),latest);
 assert.equal(existsSync(join(out,'releases/3')),false);
});
