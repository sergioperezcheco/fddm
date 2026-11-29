// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {validateSchema,hash,jcs} from '../scripts/lib/catalog.mjs';
test('published synthetic NextTime manifest matches schema and content digest',()=>{
 const example=JSON.parse(readFileSync(new URL('./fixtures/packages.json',import.meta.url)))[0];
 assert.doesNotThrow(()=>validateSchema(example,'urn:nexttime:schema:package:v2'));
 assert.equal(hash(jcs(example.content)),example.contentSha256);
 const future=structuredClone(example);future.containerVersion=3;assert.throws(()=>validateSchema(future,'urn:nexttime:schema:package:v2'));
 const privateField=structuredClone(example);privateField.content.accessToken='must-not-export';assert.throws(()=>validateSchema(privateField,'urn:nexttime:schema:package:v2'));
});
