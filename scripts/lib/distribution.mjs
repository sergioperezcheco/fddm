// SPDX-License-Identifier: Apache-2.0
import {mkdtempSync,mkdirSync,rmSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {createHash} from 'node:crypto';
import {buildRelease} from './release.mjs';
import {packPackage} from './nexttime-package.mjs';
import {collectMediaFiles,copyMediaFiles} from './media.mjs';
import {stateHash,validateRecords} from './catalog.mjs';

export async function buildPublicRelease(options) {
 validateRecords(options.records);
 const root=resolve(options.out);mkdirSync(root,{recursive:true});
 const temporary=mkdtempSync(join(root,'.distribution-'));
 try {
  copyMediaFiles(collectMediaFiles(options.records),[options.mediaRoot,root],temporary);
  // Version-5 UUID using the URL namespace and release identity as name.
  const name=`https://github.com/solar-42/fddm/releases/catalog-r${options.version}/${options.sourceCommit}/${stateHash(options.records)}`;
  const bytes=createHash('sha1').update(Buffer.from('6ba7b8119dad11d180b400c04fd430c8','hex')).update(name).digest().subarray(0,16);
  bytes[6]=(bytes[6]&15)|0x50;bytes[8]=(bytes[8]&63)|0x80;
  const h=bytes.toString('hex'),packageId=`${h.slice(0,8)}-${h.slice(8,12)}-${h.slice(12,16)}-${h.slice(16,20)}-${h.slice(20)}`;
  const packageFile=join(temporary,'fddm-public.nexttime');
  await packPackage({records:options.records,publicMediaRoot:temporary,out:packageFile,packageId,createdAt:options.publishedAt});
  return buildRelease({...options,mediaRoot:temporary,packageFile,omitLargeDeltas:true});
 }finally{rmSync(temporary,{recursive:true,force:true});}
}
