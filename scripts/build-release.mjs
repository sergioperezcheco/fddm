// SPDX-License-Identifier: Apache-2.0
import {execFileSync} from 'node:child_process';
import {loadRecords} from './lib/catalog.mjs';
import {buildPublicRelease} from './lib/distribution.mjs';
import {args,main} from './lib/cli.mjs';
await main(async()=>{const a=args(['data','out','version','previous','published-at','source-commit','summary','media-root','repackage-from']);if(!a.version)throw new Error('--version is required');const m=await buildPublicRelease({records:loadRecords(a.data??'data'),out:a.out??'dist',version:Number(a.version),previous:a.previous?a.previous.split(','):[],publishedAt:a['published-at']??new Date().toISOString(),sourceCommit:a['source-commit']??execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),summary:a.summary,mediaRoot:a['media-root'],repackageFrom:a['repackage-from']?Number(a['repackage-from']):undefined});console.log(`Built release ${m.releaseVersion}: ${m.recordCount} records, ${m.deltas.length} deltas, ${m.media?.fileCount??0} image files`);});
