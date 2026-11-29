// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import { publicResponse } from './fixtures/factory.mjs';
import { parseResponse, decodeSheet, discoverEndpoint } from '../scripts/lib/tencent.mjs';
test('reads public protobuf dates, strings, and complete row bounds without executing JSONP',()=>{
 const table=decodeSheet(parseResponse(`clientVarsCallback(${JSON.stringify(publicResponse())});`));
 assert.equal(table.rows[1][1].text,'20260101'); assert.equal(table.rows[1][4].text,'测试歌曲'); assert.equal(table.complete,true);
 assert.throws(()=>parseResponse('clientVarsCallback({});process.exit()'));
});
test('rejects denied, truncated and incomplete blocks',()=>{
 assert.throws(()=>decodeSheet(publicResponse({canRead:0})),/read|permission/i);
 assert.throws(()=>decodeSheet(publicResponse({maxRow:3})),/incomplete/i);
 const bad=publicResponse();bad.clientVars.collab_client_vars.initialAttributedText.text[0].block_datas[0].related_sheet='AAAA';assert.throws(()=>decodeSheet(bad));
});
test('endpoint discovery restricts host and never accepts arbitrary script URLs',()=>{
 assert.equal(discoverEndpoint('<script src="//docs.qq.com/dop-api/opendoc?id=abc&amp;wb=1"></script>').hostname,'docs.qq.com');
 assert.throws(()=>discoverEndpoint('<script src="https://evil.example/dop-api/opendoc"></script>'));
});
