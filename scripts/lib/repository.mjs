// SPDX-License-Identifier: Apache-2.0
import {lstatSync,readFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
export function checkFiles(root,files) {
  for(const name of files) {
    if(name.split('/').includes('..') || /(^|\/)(review|media-staging|private|private-export|node_modules|dist|testdata|artifacts|\.env(?:\..*)?|\.DS_Store)(\/|$)/i.test(name) || /\.(nexttime|xlsx?|sqlite(?:3)?|db|html?|har|pem|p12|key|mp4|mov|mp3|jpg|jpeg|png|webp|avif|heic|heif|gif|svg|zip)$/i.test(name))throw new Error(`Forbidden public file: ${name}`);
    const file=join(resolve(root),name),stat=lstatSync(file);if(stat.isSymbolicLink())throw new Error(`Forbidden symlink: ${name}`);
    const limit=name==='imports/tencent-map.json'?16*1024*1024:2*1024*1024;
    if(!stat.isFile() || stat.size>limit)throw new Error(`Forbidden oversized/non-file: ${name}`);
    const value=readFileSync(file,'utf8');
    // Tests deliberately contain negative examples; documentation/data must not contain them.
    if(!/\.(?:mjs|js|ts)$/.test(name) && /-----BEGIN [A-Z ]*PRIVATE KEY-----|gh[pousr]_[A-Za-z0-9]{20,}|Bearer\s+[A-Za-z0-9._-]{24,}|file:\/\/|(?:^|[\s"'`(])\/(?:Users|private)\//m.test(value))throw new Error(`Potential credential/private path: ${name}`);
  }
  return files.length;
}
