// SPDX-License-Identifier: Apache-2.0
import { deflateSync } from 'node:zlib';
export const ids = { artist: '11111111-1111-4111-8111-111111111111', source: '22222222-2222-4222-8222-222222222222', event: '33333333-3333-4333-8333-333333333333' };
export const now = '2026-11-29T00:00:00Z';
export function source() { return {schemaVersion:1,id:ids.source,kind:'source',revision:1,updatedAt:now,sources:[],data:{title:'自创测试来源',sourceType:'web',url:'https://example.com',retrievedAt:now,contentAsOf:null,licenseNotice:'CC BY 4.0 — synthetic fixture',artifactSha256:null}}; }
export function artist() { return { schemaVersion: 1, id: ids.artist, kind: 'artist', revision: 1, updatedAt: now, sources: [{sourceId:ids.source,locator:'自创测试',fields:['/data']}], data: { name: '自创测试乐队', aliases: [], artistType: 'group', links: [] } }; }
export function event() { return { schemaVersion: 1, id: ids.event, kind: 'event', revision: 1, updatedAt: now, sources: [{sourceId:ids.source,locator:'自创测试',fields:['/data']}], data: { title: '自创测试演出', artistIds: [ids.artist], performanceType: 'concert', originalType: null, status: 'unknown', time: { date: '2026-01-01', startsAt: null, timeZone: null }, location: { mode: 'physical', countryCode: null, region: null, city: null, venue: '测试场地', address: null, coordinates: null, mapUrl: null }, setlistStatus: 'unknown', setlist: [], links: [] } }; }
function vi(n) { const b=[]; do { b.push((n & 127) | (n > 127 ? 128 : 0)); n = Math.floor(n / 128); } while(n); return Buffer.from(b); }
const uint=(n,v)=>Buffer.concat([vi(n*8),vi(v)]);
const msg=(n,...b)=>{const x=Buffer.concat(b.map(v=>Buffer.isBuffer(v)?v:Buffer.from(v)));return Buffer.concat([vi(n*8+2),vi(x.length),x]);};
const str=(v)=>msg(1,v);
export function publicResponse({endRow=1,maxRow=2,canRead=1,rev=1}={}) {
  const strings=['序号','时间','地点','演出类型','演唱歌曲1','测试城','测试音乐节','测试歌曲'];
  const num=Buffer.alloc(8);num.writeDoubleLE(20260101);
  const table=Buffer.concat([...strings.map(v=>msg(1,str(v))),msg(3,Buffer.concat([Buffer.from([9]),num]))]);
  const cell=(r,c,type,index)=>msg(6,uint(1,r),uint(2,c),msg(3,uint(1,type),msg(2,uint(1,index))));
  const cells=[...Array.from({length:5},(_,c)=>cell(0,c,4,c)),cell(1,0,2,1),cell(1,1,2,129),cell(1,2,4,5),cell(1,3,4,6),cell(1,4,4,7)];
  const block=msg(1,uint(1,1),msg(5,uint(1,18),msg(19,msg(3,str('000001'),uint(4,endRow),uint(5,4)),msg(5,table),...cells)));
  return {clientVars:{privilegeAttribute:{can_read:canRead},collab_client_vars:{padSubId:'000001',rev,maxRow,maxCol:5,isChunked:false,header:[{type:'ms',d:[{id:'000001',name:'演出现场记录'}]}],initialAttributedText:{text:[{max_row:maxRow,max_col:5,block_datas:[{end_row_index:endRow,end_col_index:4,related_sheet:deflateSync(block).toString('base64')}]}]}}}};
}
