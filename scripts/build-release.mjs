// SPDX-License-Identifier: Apache-2.0
import {execFileSync} from 'node:child_process';
import {loadRecords} from './lib/catalog.mjs';
import {buildRelease} from './lib/release.mjs';
import {args,main} from './lib/cli.mjs';
await main(()=>{const a=args(['data','out','version','previous','published-at','source-commit','summary']);if(!a.version)throw new Error('--version is required');const m=buildRelease({records:loadRecords(a.data??'data'),out:a.out??'dist',version:Number(a.version),previous:a.previous?a.previous.split(','):[],publishedAt:a['published-at']??new Date().toISOString(),sourceCommit:a['source-commit']??execFileSync('git',['rev-parse','HEAD'],{encoding:'utf8'}).trim(),summary:a.summary});console.log(`Built release ${m.releaseVersion}: ${m.recordCount} records, ${m.deltas.length} deltas`);});
