// SPDX-License-Identifier: Apache-2.0
import {createHash} from 'node:crypto';
import {jcs,recordHash,validateRecords} from './catalog.mjs';
const equal=(a,b)=>jcs(a??null)===jcs(b??null);
export function stableId(key) {
  const bytes=createHash('sha1').update(Buffer.from('53ba887c9dfe461596c14f3bf34bce30','hex')).update(key).digest().subarray(0,16);
  bytes[6]=(bytes[6]&15)|80;bytes[8]=(bytes[8]&63)|128;
  const s=bytes.toString('hex');return `${s.slice(0,8)}-${s.slice(8,12)}-${s.slice(12,16)}-${s.slice(16,20)}-${s.slice(20)}`;
}
function merge(base,local,remote,path,conflicts,id) {
  if(equal(remote,base))return local;
  if(equal(local,base)||equal(local,remote))return remote;
  if([base,local,remote].every(x=>x && typeof x==='object' && !Array.isArray(x))) {
    return Object.fromEntries([...new Set([...Object.keys(base),...Object.keys(local),...Object.keys(remote)])].map(key=>[key,merge(base[key],local[key],remote[key],`${path}/${key.replace(/~/g,'~0').replace(/\//g,'~1')}`,conflicts,id)]));
  }
  conflicts.push({id,path,base,local,remote});return local;
}
function links(values,warnings,key,repairs=[]) {
  const safe=[];
  for(const value of [...new Set(values)]) {
    try {
      const repair=repairs.find(r=>r.key===key && r.original===value);
      const u=new URL(repair?.replacement??value);
      if(u.hostname==='www.xiaohongshu.com' && /^\/explore\/[0-9a-f]{24}$/.test(u.pathname)) {
        u.searchParams.delete('xsec_token');u.searchParams.delete('xsec_source');
      }
      if(u.protocol!=='https:' || u.username || u.password || [...u.searchParams.keys()].some(k=>/^(token|access_token|xsec_token|signature|auth|secret|password)$/i.test(k)))throw new Error();
      if(!safe.some(link=>link.url===u.href))safe.push({label:'来源链接',url:u.href,kind:'other'});
    }catch{warnings.push({key,reason:'省略非 HTTPS、无效或含凭据参数的来源链接'});}
  }
  return safe;
}
export function planImport(rows,{config,now,current=[],mapping={version:1,entries:{}},aliases={}}) {
  if(mapping.version!==1 || !mapping.entries)throw new Error('Unsupported mapping version');
  if(mapping.sourceUrl && mapping.sourceUrl!==config.sourceUrl)throw new Error('Mapping source mismatch');
  if(!Number.isFinite(Date.parse(now)))throw new Error('Invalid import timestamp');
  validateRecords(current);
  const result=new Map(current.map(r=>[r.id,structuredClone(r)])),changes=[],conflicts=[],warnings=[],missing=[],seen=new Set(),next=structuredClone(mapping);
  next.sourceUrl=config.sourceUrl;
  const ref={sourceId:config.sourceId,locator:`sheet=${config.sheetId}`,fields:['/data']};
  const envelope=(id,kind,data,sources)=>({schemaVersion:1,id,kind,revision:1,updatedAt:now,sources,data});
  function upsert(record,base) {
    const local=result.get(record.id);
    if(local) {
      if(local.kind!==record.kind) {conflicts.push({id:record.id,path:'/kind',reason:'Record is tombstoned or has another kind'});return;}
      if(!base) { if(!equal(local.data,record.data))conflicts.push({id:record.id,path:'/data',reason:'Existing record lacks import baseline'});return; }
      const before=conflicts.length;
      const merged={...local,data:merge(base.data,local.data,record.data,'/data',conflicts,record.id),sources:merge(base.sources,local.sources,record.sources,'/sources',conflicts,record.id)};
      if(conflicts.length>before)return;
      if(equal(local.data,merged.data)&&equal(local.sources,merged.sources))return;
      merged.revision=local.revision+1;merged.updatedAt=now;result.set(merged.id,merged);changes.push({action:'update',id:merged.id,baseRecordSha256:recordHash(local),record:merged});
    }else { result.set(record.id,record);changes.push({action:'create',id:record.id,baseRecordSha256:null,record}); }
  }
  // The source points to the live document; individual fetch timestamps and hashes stay in the review report.
  // Updating these on every request would create meaningless public revisions.
  const source=result.get(config.sourceId)??envelope(config.sourceId,'source',{title:config.title,sourceType:'spreadsheet',url:config.sourceUrl,retrievedAt:now,contentAsOf:null,licenseNotice:'第三方在线资料；未取得对原始编排及内容的统一再许可，入库需逐项审核。',artifactSha256:null},[]);
  upsert(source,source);
  const artist=result.get(config.artistId)??envelope(config.artistId,'artist',{name:config.artistName,aliases:[],artistType:'group',links:[]},[ref]);upsert(artist,artist);
  for(const row of rows) {
    const key=aliases[row.key]??row.key;
    if(seen.has(key))throw new Error('Multiple rows map to the same source identity');seen.add(key);
    const old=mapping.entries[key];
    if(aliases[row.key] && !old)throw new Error('Alias must reference an existing source key');
    if(!old) {
      const possible=Object.entries(mapping.entries).filter(([,v])=>[v.identity?.date===row.date,v.identity?.location===row.location,v.identity?.title===row.title].filter(Boolean).length>=2);
      if(possible.length && !(Object.hasOwn(aliases,row.key) && aliases[row.key]===null)) {conflicts.push({key:row.key,reason:'Possible source correction; supply an explicit alias or confirm distinct identity',possibleKeys:possible.map(([k])=>k)});continue;}
    }
    const id=old?.id??stableId(`${config.sourceUrl}|${config.sheetId}|${key}`);
    const type=(config.typeRules??[]).find(rule=>new RegExp(rule.pattern,'u').test(row.title))?.value;
    if(!type)warnings.push({key,reason:'演出类型暂置 commercial_gala；审核时必须确认或在 typeRules 中补充映射'});
    const location={mode:'physical',countryCode:null,region:null,city:null,venue:null,address:row.location,coordinates:null,mapUrl:null,...(config.locationMap?.[row.location]??{})};
    const counts=new Map();
    const setlist=row.songs.map((song,i)=>{
      const count=(counts.get(song.title)??0)+1;counts.set(song.title,count);
      return {id:stableId(`${id}|setlist|${song.title}|${count}`),position:i+1,section:'main',performerIds:[config.artistId],parts:[{songId:null,title:song.title,recordingId:null}],note:null};
    });
    const record=envelope(id,'event',{title:row.title,artistIds:[config.artistId],performanceType:type??'commercial_gala',originalType:row.title,status:'unknown',time:{date:row.date,startsAt:null,timeZone:null},location,setlistStatus:setlist.length?'partial':'unknown',setlist,links:links([...row.links,...row.songs.flatMap(s=>s.links)],warnings,key,config.linkRepairs)},[{...ref,locator:`sheet=${config.sheetId}; key=${key}`}]);
    upsert(record,old?.lastSource);
    next.entries[key]={id,identity:{date:row.date,location:row.location,title:row.title},lastSource:{data:record.data,sources:record.sources}};
  }
  for(const [key,entry] of Object.entries(mapping.entries))if(!seen.has(key))missing.push({key,id:entry.id,action:'retain'});
  const records=[...result.values()];validateRecords(records,{previousRecords:current});
  return {records,changes,conflicts,warnings,missing,mapping:next};
}
