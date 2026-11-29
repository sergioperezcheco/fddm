// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {mkdtempSync,mkdirSync,writeFileSync,rmSync} from 'node:fs';
import {join} from 'node:path';
import {tmpdir} from 'node:os';
import {checkFiles} from '../scripts/lib/repository.mjs';
test('force-added private packages, captures and keys fail public repository validation',t=>{
 const root=mkdtempSync(join(tmpdir(),'fddm-private-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 writeFileSync(join(root,'README.md'),'Public documentation');assert.doesNotThrow(()=>checkFiles(root,['README.md']));
 writeFileSync(join(root,'README.md'),'Do not create data/private/ or save personal packages.');assert.doesNotThrow(()=>checkFiles(root,['README.md']));
 for(const name of ['mine.nexttime','raw.html','.env','personal.sqlite']) {writeFileSync(join(root,name),'private');assert.throws(()=>checkFiles(root,[name]),/forbidden/i);}
 writeFileSync(join(root,'README.md'),'-----BEGIN PRIVATE KEY-----\nprivate\n-----END PRIVATE KEY-----');assert.throws(()=>checkFiles(root,['README.md']),/credential/i);
});
test('the aggregate import mapping can exceed an individual record limit without bypassing content checks',t=>{
 const root=mkdtempSync(join(tmpdir(),'fddm-large-mapping-'));t.after(()=>rmSync(root,{recursive:true,force:true}));
 mkdirSync(join(root,'imports'));
 const bytes=JSON.stringify({entries:'x'.repeat(3*1024*1024)});
 writeFileSync(join(root,'imports','tencent-map.json'),bytes);
 assert.doesNotThrow(()=>checkFiles(root,['imports/tencent-map.json']));
 writeFileSync(join(root,'oversized.json'),bytes);
 assert.throws(()=>checkFiles(root,['oversized.json']),/oversized/i);
 writeFileSync(join(root,'imports','tencent-map.json'),'-----BEGIN PRIVATE KEY-----');
 assert.throws(()=>checkFiles(root,['imports/tencent-map.json']),/credential/i);
});
