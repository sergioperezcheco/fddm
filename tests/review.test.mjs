// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,readFileSync,rmSync} from 'node:fs';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {applyReview} from '../scripts/lib/review.mjs';
import {hash,stateHash,jcs} from '../scripts/lib/catalog.mjs';
import {source,artist} from './fixtures/factory.mjs';
test('review requires affirmative rights decision and rejects stale/tampered plans',t=>{
 const root=mkdtempSync(join(tmpdir(),'fddm-review-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 const review=join(root,'review');mkdirSync(review);const data=join(root,'data');mkdirSync(data);writeFileSync(join(data,'README.md'),'Public data instructions');
 const mapBytes=JSON.stringify({version:1,entries:{}});
 const report={mappingSha256:hash(mapBytes),format:'fddm-review',version:1,baseStateSha256:stateHash([]),changes:[source(),artist()].map(record=>({action:'create',id:record.id,baseRecordSha256:null,record})),conflicts:[],warnings:[],missing:[]};
 const bytes=JSON.stringify(report);writeFileSync(join(review,'report.json'),bytes);writeFileSync(join(review,'mapping.next.json'),JSON.stringify({version:1,entries:{}}));
 const decision={approved:false,reportSha256:hash(bytes),reviewer:'测试审核者',rightsBasis:'自创测试数据'};
 assert.throws(()=>applyReview({review,data,mapping:join(root,'mapping.json'),decision}),/approval/i);
 decision.approved=true;applyReview({review,data,mapping:join(root,'mapping.json'),decision});
 assert.equal(JSON.parse(readFileSync(join(data,'artists',`${artist().id}.json`))).data.name,'自创测试乐队');
 assert.equal(readFileSync(join(data,'README.md'),'utf8'),'Public data instructions');
 assert.throws(()=>applyReview({review,data,mapping:join(root,'mapping.json'),decision}),/stale/i);
});
