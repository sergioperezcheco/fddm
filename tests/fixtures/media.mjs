// SPDX-License-Identifier: Apache-2.0
import {deflateSync} from 'node:zlib';
import {createHash} from 'node:crypto';
import {source,artist,event,ids,now} from './factory.mjs';
export const mediaId='44444444-4444-4444-8444-444444444444';
// Self-created one-pixel PNG; no third-party image is copied into fixtures.
export function png(red=255) {
 const crc=bytes=>{let c=0xffffffff;for(const b of bytes){c^=b;for(let i=0;i<8;i++)c=(c>>>1)^((c&1)?0xedb88320:0);}return (c^0xffffffff)>>>0;};
 const chunk=(type,data)=>{const tag=Buffer.from(type),n=Buffer.alloc(4),sum=Buffer.alloc(4);n.writeUInt32BE(data.length);sum.writeUInt32BE(crc(Buffer.concat([tag,data])));return Buffer.concat([n,tag,data,sum]);};
 const ihdr=Buffer.alloc(13);ihdr.writeUInt32BE(1,0);ihdr.writeUInt32BE(1,4);ihdr[8]=8;ihdr[9]=2;
 return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',ihdr),chunk('IDAT',deflateSync(Buffer.from([0,red,0,0]))),chunk('IEND',Buffer.alloc(0))]);
}
export function media(bytes=png()) {
 const sha=createHash('sha256').update(bytes).digest('hex');
 return {schemaVersion:2,id:mediaId,kind:'media',revision:1,updatedAt:now,sources:[{sourceId:ids.source,locator:'自创测试图片',fields:['/data']}],data:{title:'自创测试封面',description:null,availability:'hosted',sourceUrl:'https://example.com/synthetic-image',rights:{status:'licensed',license:'CC-BY-4.0',attribution:'自创测试作者',evidenceUrl:'https://example.com/synthetic-license',allowRedistribution:true,allowDerivatives:true},files:[{role:'display',path:`media/sha256/${sha.slice(0,2)}/${sha}.png`,mimeType:'image/png',sha256:sha,bytes:bytes.length,width:1,height:1}]}};
}
export function gallery(bytes=png()) {
 const e=event();e.schemaVersion=2;e.data.coverMediaId=mediaId;e.data.media=[{mediaId,role:'poster',caption:'自创封面'}];return [source(),artist(),e,media(bytes)];
}
