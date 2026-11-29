// SPDX-License-Identifier: Apache-2.0
import {readFileSync} from 'node:fs';
import {createHash} from 'node:crypto';
import {png} from './media.mjs';
export const digest=b=>createHash('sha256').update(b).digest('hex');
export function privateFixture({photo=true}={}) {
 const legacy=JSON.parse(readFileSync(new URL('./packages.json',import.meta.url)))[0];
 const content=structuredClone(legacy.content);content.schemaVersion=2;content.memories[0].note='PRIVATE_SENTINEL_DO_NOT_PUBLISH';
 const bytes=png(0);
 if(photo) {
  const a=JSON.parse(readFileSync(new URL('../../docs/examples/nexttime-public-media.json',import.meta.url))).content.assets[0];
  a.publicSource=null;a.attribution=[];a.authorId=content.authors[0].id;a.name='PRIVATE_PHOTO_SENTINEL';a.blobSha256=digest(bytes);a.bytes=bytes.length;
  content.assets=[a];content.memories[0].pendingMedia=[{id:'99999999-9999-4999-8999-999999999999',assetId:a.id,caption:'私人图片'}];
 }
 return {partition:{format:'nexttime.private-partition',schemaVersion:1,scope:'full_event',rootEventIds:legacy.rootEventIds,content},bytes};
}
export function rawPackage(manifest,blobs=[]) {
 // Tests that need a valid canonical manifest provide a recursively sorted object below.
 const canonical=value=>Array.isArray(value)?value.map(canonical):value&&typeof value==='object'?Object.fromEntries(Object.keys(value).sort().map(k=>[k,canonical(value[k])])):value;
 const json=Buffer.from(JSON.stringify(canonical(manifest))),header=Buffer.alloc(16);header.write('NTIME002');header.writeBigUInt64BE(BigInt(json.length),8);
 const prefix=Buffer.concat([header,json,...blobs]);return Buffer.concat([prefix,createHash('sha256').update(prefix).digest()]);
}
