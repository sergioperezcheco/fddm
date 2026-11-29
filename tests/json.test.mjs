// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {parseJson} from '../scripts/lib/json.mjs';
test('duplicate and escaped duplicate keys cannot hide a different record meaning',()=>{
 assert.throws(()=>parseJson('{"id":1,"id":2}'),/duplicate/i);
 assert.throws(()=>parseJson('{"id":1,"\\u0069d":2}'),/duplicate/i);
 assert.deepEqual(parseJson('{"a":{"id":1},"b":{"id":2},"text":"[}\\\""}'),{a:{id:1},b:{id:2},text:'[}"'});
});
test('invalid UTF8, deep nesting and non-finite numbers are rejected',()=>{
 assert.throws(()=>parseJson(Buffer.from([0xff])));
 assert.throws(()=>parseJson('['.repeat(70)+'0'+']'.repeat(70)),/depth/i);
 assert.throws(()=>parseJson('{"number":1e999}'),/finite/i);
});
