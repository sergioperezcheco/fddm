// SPDX-License-Identifier: Apache-2.0
import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import { planImport } from '../scripts/lib/importer.mjs';
import { normalizeRows } from '../scripts/lib/tencent.mjs';
import { ids,now } from './fixtures/factory.mjs';
const config={sourceUrl:'https://docs.qq.com/sheet/DEMO',sheetId:'000001',sourceId:ids.source,artistId:ids.artist,artistName:'测试乐队',title:'测试来源',typeRules:[{pattern:'音乐节',value:'festival'}],locationMap:{'测试城':{city:'测试城'}}};
const row={key:'2026-01-01|测试城|测试音乐节',rowNumber:2,date:'2026-01-01',location:'测试城',title:'测试音乐节',songs:[{title:'测试歌',links:[]}],links:[]};
test('reimport and row reorder preserve identities and produce zero changes',()=>{
 const first=planImport([row],{config,now,current:[]});assert.equal(first.changes.length,3);
 const again=planImport([{...row,rowNumber:9}],{config,now:'2026-11-30T00:00:00Z',current:first.records,mapping:first.mapping});
 assert.equal(again.changes.length,0);assert.equal(again.conflicts.length,0);
});
test('three-way merge preserves manual edits and reports competing source edits',()=>{
 const first=planImport([row],{config,now,current:[]});const current=structuredClone(first.records);const e=current.find(x=>x.kind==='event');e.data.title='人工标题';e.revision++;
 const second=planImport([{...row,songs:[{title:'新增歌',links:[]}]}],{config,now,current,mapping:first.mapping});assert.equal(second.records.find(x=>x.kind==='event').data.title,'人工标题');
 const corrected={...row,title:'来源修正标题',key:'changed'};const third=planImport([corrected],{config,now,current,mapping:first.mapping,aliases:{changed:row.key}});assert.ok(third.conflicts.some(x=>x.path==='/data/title'));
});
test('missing source rows never delete current records',()=>{
 const first=planImport([row],{config,now,current:[]});const missing=planImport([],{config,now,current:first.records,mapping:first.mapping});assert.equal(missing.changes.length,0);assert.equal(missing.missing.length,1);assert.equal(missing.records.length,3);
});
test('normalizer rejects invalid calendar dates and unexpected columns',()=>{
 const cell=text=>({text,links:[]});const t={complete:true,rows:[['序号','时间','地点','演出类型','演唱歌曲1'].map(cell),['1','20260230','测试城','音乐节','歌曲'].map(cell)]};
 assert.throws(()=>normalizeRows(t),/date/i);t.rows[1][1].text='20260228';assert.equal(normalizeRows(t)[0].date,'2026-02-28');t.rows[0][1].text=' changed';assert.throws(()=>normalizeRows(t),/header/i);
});
test('explicit null alias confirms a new event sharing two identity fields',()=>{
 const first=planImport([row],{config,now,current:[]});const newRow={...row,key:'new-key',date:'2026-02-01'};
 const auto=planImport([row,newRow],{config,now,current:first.records,mapping:first.mapping});assert.equal(auto.conflicts.length,1);
 const confirmed=planImport([row,newRow],{config,now,current:first.records,mapping:first.mapping,aliases:{'new-key':null}});assert.equal(confirmed.conflicts.length,0);assert.equal(confirmed.changes.length,1);
});
test('configured classification follows PWA festivals, headline names and guest fallback',()=>{
 const actualConfig=JSON.parse(readFileSync(new URL('../config/tencent-source.json',import.meta.url),'utf8'));
 const cases=[
  ['测试音乐节','festival'],['音乐祭','festival'],['青春电音节','festival'],['摇滚美食节','festival'],
  ['182校园演唱会','concert'],['一专知寒预演','concert'],['十三周年生日会','concert'],['风花雪月音乐会','concert'],['演唱会','concert'],['VR演唱会','concert'],['“生活”巡演特别场','concert'],
  ['deca joins巡演嘉宾','commercial_gala'],['测试专场嘉宾','commercial_gala'],['群星演唱会','commercial_gala'],['文澜小剧场演出','commercial_gala'],['新名称','commercial_gala']
 ];
 for(const [title,expected] of cases) {
  const result=planImport([{...row,title,key:`2026-01-01|测试城|${title}`}],{config:actualConfig,now});
  assert.equal(result.records.find(r=>r.kind==='event').data.performanceType,expected,title);
  assert.equal(result.warnings.length,0,title);
 }
});
test('configured locations preserve PWA region and city labels and distinguish online events',()=>{
 const actualConfig=JSON.parse(readFileSync(new URL('../config/tencent-source.json',import.meta.url),'utf8'));
 for(const [location,region,city,mode] of [['中南财大','湖北','武汉','physical'],['悉尼','澳大利亚','悉尼','physical'],['线上','线上',null,'online']]) {
  const result=planImport([{...row,location,key:`2026-01-01|${location}|测试音乐节`}],{config:actualConfig,now});
  const actual=result.records.find(r=>r.kind==='event').data.location;
  assert.deepEqual([actual.region,actual.city,actual.mode,actual.address],[region,city,mode,location]);
 }
});
test('a known malformed link is repaired only for its exact source event and original text',()=>{
 const original='【测试视频】%20https:/b23.tv/test-example';
 const repairConfig={...config,linkRepairs:[{key:row.key,original,replacement:'https://b23.tv/test-example'}]};
 const repaired=planImport([{...row,links:[original]}],{config:repairConfig,now});
 assert.equal(repaired.records.find(r=>r.kind==='event').data.links[0]?.url,'https://b23.tv/test-example');
 assert.equal(repaired.warnings.length,0);
 const another=planImport([{...row,key:'another-event',links:[original]}],{config:repairConfig,now});
 assert.equal(another.records.find(r=>r.kind==='event').data.links.length,0);assert.equal(another.warnings.length,1);
 const changed=planImport([{...row,links:['https://example.com/new-link']}],{config:repairConfig,now});
 assert.equal(changed.records.find(r=>r.kind==='event').data.links[0].url,'https://example.com/new-link');
});
test('public note links omit sharing tokens from both records and source mappings',()=>{
 const url='https://www.xiaohongshu.com/explore/111111111111111111111111?xsec_token=synthetic-token&xsec_source=app_share';
 const result=planImport([{...row,links:[url]}],{config,now});
 const expected='https://www.xiaohongshu.com/explore/111111111111111111111111';
 assert.equal(result.records.find(r=>r.kind==='event').data.links[0].url,expected);
 assert.equal(result.mapping.entries[row.key].lastSource.data.links[0].url,expected);
 const unsupported=planImport([{...row,links:['https://example.com/?xsec_token=synthetic-token']}],{config,now});
 assert.equal(unsupported.records.find(r=>r.kind==='event').data.links.length,0);
});
test('the reviewed Huangshan link is restored from both workbook and online text forms',()=>{
 const actualConfig=JSON.parse(readFileSync(new URL('../config/tencent-source.json',import.meta.url),'utf8'));
 for(const original of ['【西递音乐节，房东的猫-哔哩哔哩】%20https:/b23.tv/nD9VBF8','【西递音乐节，房东的猫-哔哩哔哩】 https://b23.tv/nD9VBF8']) {
  const input={...row,key:'2019-07-13|黄山|音乐节',date:'2019-07-13',location:'黄山',title:'音乐节',links:[original]};
  const result=planImport([input],{config:actualConfig,now});
  assert.equal(result.records.find(r=>r.kind==='event').data.links[0]?.url,'https://b23.tv/nD9VBF8');
  assert.equal(result.warnings.length,0);
 }
});
