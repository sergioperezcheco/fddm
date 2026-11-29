// SPDX-License-Identifier: Apache-2.0
import {verifyRelease} from './lib/release.mjs';
import {args,main} from './lib/cli.mjs';
await main(()=>{const a=args(['manifest','previous','channel']);if(!a.manifest)throw new Error('--manifest is required');const {manifest}=verifyRelease(a.manifest,{previous:a.previous?a.previous.split(','):[],channel:a.channel});console.log(`Verified release ${manifest.releaseVersion}: ${manifest.recordCount} records`);});
