// SPDX-License-Identifier: Apache-2.0
import {parseJson} from './json.mjs';
import { inflateSync } from 'node:zlib';
import { parse } from 'parse5';

const MAX_BYTES = 16 * 1024 * 1024;
const fail = message => { throw new Error(message); };
export function parseResponse(text) {
  if (Buffer.byteLength(text) > MAX_BYTES) fail('Tencent response too large');
  const match = /^\s*clientVarsCallback\((\{[\s\S]*\})\);?\s*$/.exec(text);
  return parseJson(match ? match[1] : text);
}
export function discoverEndpoint(html) {
  let found;
  function walk(node) {
    for (const attr of node.attrs ?? []) {
      if (!['src', 'href'].includes(attr.name)) continue;
      let url; try { url = new URL(attr.value, 'https://docs.qq.com'); } catch { continue; }
      if (url.protocol === 'https:' && url.hostname === 'docs.qq.com' && url.pathname === '/dop-api/opendoc' && !url.username && !url.password && !url.port) found ??= url;
    }
    for (const child of node.childNodes ?? []) walk(child);
  }
  walk(parse(html));
  return found ?? fail('Public opendoc endpoint not found; page format changed or access denied');
}

// Narrow, bounded protobuf reader. No remote JavaScript or downloaded code is executed.
function fields(buffer) {
  if (!Buffer.isBuffer(buffer)) fail('Invalid protobuf message');
  let pos = 0;
  const variable = () => {
    let value = 0n, shift = 0n;
    for (let i = 0; i < 10; i++) {
      if (pos >= buffer.length) fail('Truncated protobuf');
      const b = buffer[pos++]; value |= BigInt(b & 127) << shift;
      if (!(b & 128)) return value;
      shift += 7n;
    }
    fail('Oversize protobuf integer');
  };
  const result = [];
  while (pos < buffer.length) {
    const tag = Number(variable()), number = tag >>> 3, wire = tag & 7;
    if (!number) fail('Invalid protobuf field');
    let value;
    if (wire === 0) { const n = variable(); value = n <= BigInt(Number.MAX_SAFE_INTEGER) ? Number(n) : n; }
    else {
      const length = wire === 2 ? Number(variable()) : wire === 1 ? 8 : wire === 5 ? 4 : fail('Unsupported protobuf wire');
      if (!Number.isSafeInteger(length) || length < 0 || pos + length > buffer.length) fail('Truncated protobuf field');
      value = buffer.subarray(pos, pos + length); pos += length;
    }
    result.push([number, value]);
  }
  return result;
}
const all = (b, key) => fields(b).filter(([k]) => k === key).map(([, v]) => v);
const one = (b, key) => b ? fields(b).find(([k]) => k === key)?.[1] : undefined;
const number = (b, key) => one(b, key) ?? 0;
const text = b => new TextDecoder('utf-8', { fatal: true }).decode(b ?? Buffer.alloc(0));
const wrappedText = b => text(one(b, 1));

function decodeBlock(encoded, sheetId) {
  if (typeof encoded !== 'string' || !/^[A-Za-z0-9+/]*={0,2}$/.test(encoded)) fail('Invalid block encoding');
  const bytes = inflateSync(Buffer.from(encoded, 'base64'), { maxOutputLength: MAX_BYTES * 4 });
  const root = one(bytes, 1);
  if (number(root, 1) !== 1) fail('Unsupported workbook protocol version');
  const blocks = all(root, 5).filter(b => number(b, 1) === 18).map(b => one(b, 19));
  if (blocks.length !== 1) fail('Unsupported cell block layout');
  const block = blocks[0], range = one(block, 3), table = one(block, 5);
  if (wrappedText(range) !== sheetId) fail('Unexpected worksheet');
  const strings = all(table, 1), rich = all(table, 2), doubles = all(table, 3), formulas = all(table, 4);
  function value(type, index, depth = 0) {
    if (!Number.isSafeInteger(index) || index < 0 || depth > 2) fail('Invalid cell value index');
    if (type === 0) return { text: '', links: [] };
    if (type === 2) {
      // Tencent v3 encodes nonnegative small integers inline; larger numbers use a double pool.
      const n = index < 129 ? index : one(doubles[index - 129] ?? fail('Number pool index out of bounds'), 1)?.readDoubleLE();
      if (!Number.isFinite(n)) fail('Invalid numeric cell');
      return { text: String(n), links: [] };
    }
    if (type === 4) return { text: wrappedText(strings[index] ?? fail('String index out of bounds')), links: [] };
    if (type === 6) {
      const runs = all(rich[index] ?? fail('Rich text index out of bounds'), 3);
      return { text: runs.map(run => wrappedText(one(run, 3))).join(''), links: runs.flatMap(run => {
        const url = wrappedText(one(one(run, 7), 11)); return url ? [url] : [];
      }) };
    }
    if (type === 5) {
      const cached = one(formulas[index] ?? fail('Formula index out of bounds'), 1);
      if (!cached) fail('Formula without cached value');
      return value(number(cached, 1), number(one(cached, 3), 1), depth + 1);
    }
    fail(`Unsupported cell type ${type}`);
  }
  return { startRow: number(range, 2), startCol: number(range, 3), endRow: number(range, 4), endCol: number(range, 5), cells: all(block, 6).map(cell => {
    const content = one(cell, 3);
    return { row: number(cell, 1), col: number(cell, 2), ...value(number(content, 1), number(one(content, 2), 1)) };
  }) };
}
export function decodeSheet(json, { sheetId = '000001', sheetName = '演出现场记录' } = {}) {
  const vars = json?.clientVars;
  if (vars?.privilegeAttribute?.can_read !== 1 || vars.isDeleted) fail('Public read permission denied');
  const c = vars.collab_client_vars;
  if (c?.padSubId !== sheetId || c.isChunked) fail('Unsupported or unexpected worksheet');
  if (!c.header?.some(h => h.d?.some(s => s.id === sheetId && s.name === sheetName))) fail('Worksheet header changed');
  const data = c.initialAttributedText?.text;
  if (!Array.isArray(data) || data.length !== 1) fail('Unsupported workbook data');
  const { max_row: height, max_col: width, block_datas: blocks } = data[0];
  if (!Number.isSafeInteger(height) || height < 2 || height > 10000 || !Number.isSafeInteger(width) || width < 5 || width > 100) fail('Sheet dimensions out of bounds');
  // Require a single full rectangle. A preview/slice is never accepted as a full source.
  if (!Array.isArray(blocks) || blocks.length !== 1 || (blocks[0].start_row_index ?? 0) !== 0 || (blocks[0].start_col_index ?? 0) !== 0 || blocks[0].end_row_index !== height - 1 || blocks[0].end_col_index !== width - 1) fail('Incomplete sheet block coverage');
  const block = decodeBlock(blocks[0].related_sheet, sheetId);
  if (block.startRow || block.startCol || block.endRow !== height - 1 || block.endCol !== width - 1) fail('Incomplete protobuf range');
  const rows = Array.from({ length: height }, () => Array.from({ length: width }, () => ({ text: '', links: [] })));
  const seen = new Set();
  for (const cell of block.cells) {
    if (cell.row < 0 || cell.row >= height || cell.col < 0 || cell.col >= width || seen.has(`${cell.row}:${cell.col}`)) fail('Invalid or duplicate cell position');
    seen.add(`${cell.row}:${cell.col}`); rows[cell.row][cell.col] = { text: cell.text, links: cell.links };
  }
  return { complete: true, sheetId, sheetName, revision: c.rev, height, width, rows };
}

export async function readOnline(sourceUrl, options = {}) {
  const url = new URL(sourceUrl);
  if (url.protocol !== 'https:' || url.hostname !== 'docs.qq.com' || !/^\/sheet\/[A-Za-z0-9]+$/.test(url.pathname) || url.username || url.password || url.port || url.search || url.hash) fail('Expected a canonical public docs.qq.com sheet URL');
  const cookies = new Map();
  async function get(target) {
    let response;
    try { response = await fetch(target, { redirect: 'error', signal: AbortSignal.timeout(30000), headers: { Referer: sourceUrl, Cookie: [...cookies].map(([k,v]) => `${k}=${v}`).join('; ') } }); }
    catch { fail('Tencent public request failed (network or redirect); no credentials were sent'); }
    if (!response.ok) fail(`Tencent public request failed: HTTP ${response.status}`);
    for (const value of response.headers.getSetCookie()) { const pair=value.split(';')[0], i=pair.indexOf('='); if(i>0) cookies.set(pair.slice(0,i),pair.slice(i+1)); }
    const chunks=[];let size=0;
    for await (const chunk of response.body) { size+=chunk.byteLength; if(size>MAX_BYTES) fail('Tencent response too large'); chunks.push(chunk); }
    return Buffer.concat(chunks).toString('utf8');
  }
  const endpoint = discoverEndpoint(await get(url));
  const first = parseResponse(await get(endpoint));
  if (first?.clientVars?.privilegeAttribute?.can_read !== 1) fail('Public read permission denied');
  const c = first.clientVars.collab_client_vars, d = c?.initialAttributedText?.text?.[0];
  if (!d || d.max_row > 10000 || d.max_col > 100 || d.max_row < 2 || d.max_col < 5) fail('Invalid public sheet dimensions');
  for (const [key,v] of Object.entries({startrow:0,endrow:d.max_row-1,block_start_row:0,block_end_row:d.max_row-1,block_start_col:0,block_end_col:d.max_col-1})) endpoint.searchParams.set(key,String(v));
  const full = parseResponse(await get(endpoint));
  if (full.clientVars?.collab_client_vars?.rev !== c.rev) fail('Source changed while reading; retry to obtain a consistent snapshot');
  return decodeSheet(full, options);
}

export function normalizeRows(table) {
  if (!table.complete) fail('Incomplete source table');
  const rows=table.rows, headers=rows[0]?.map(c=>c.text.trim());
  if (!['序号','时间','地点','演出类型','演唱歌曲1'].every((h,i)=>headers?.[i]===h)) fail('Unexpected sheet header');
  let lastSong=4;
  for(let c=5;c<headers.length;c++) {
    if(headers[c]==='') { if(rows.slice(1).some(r=>r[c]?.text.trim())) fail('Data in an unnamed column'); continue; }
    if(headers[c]!==String(c-3) && headers[c]!==`演唱歌曲${c-3}`) fail('Unexpected setlist header'); lastSong=c;
  }
  const output=[],keys=new Set();
  for(let r=1;r<rows.length;r++) {
    const cells=rows[r], values=cells.map(c=>c.text.trim());
    if(values.every(v=>!v)) continue;
    const raw=values[1], compact=raw.replace(/[.\-/]/g,'');
    if(!/^\d{8}$/.test(compact)) fail(`Invalid date at row ${r+1}`);
    const date=`${compact.slice(0,4)}-${compact.slice(4,6)}-${compact.slice(6,8)}`;
    if(Number.isNaN(Date.parse(date)) || new Date(date).toISOString().slice(0,10)!==date) fail(`Invalid calendar date at row ${r+1}`);
    if(!values[2] || !values[3]) fail(`Missing location/title at row ${r+1}`);
    const key=[date,values[2],values[3]].join('|');if(keys.has(key)) fail(`Ambiguous duplicate source key at row ${r+1}; explicit disambiguation required`);keys.add(key);
    output.push({key,rowNumber:r+1,date,location:values[2],title:values[3],links:cells.slice(0,4).flatMap(c=>c.links),songs:cells.slice(4,lastSong+1).filter(c=>c.text.trim()).map(c=>({title:c.text.trim(),links:c.links}))});
  }
  return output;
}
