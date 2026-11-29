// SPDX-License-Identifier: Apache-2.0
import {verifyRelease} from './lib/release.mjs';
import {args,main} from './lib/cli.mjs';
await main(()=>{const a=args(['manifest','previous','channel','media-mode']);if(!a.manifest)throw new Error('--manifest is required');if(a['media-mode']&&!['full','metadata'].includes(a['media-mode']))throw new Error('--media-mode must be full or metadata');const {manifest}=verifyRelease(a.manifest,{previous:a.previous?a.previous.split(','):[],channel:a.channel,verifyMedia:a['media-mode']!=='metadata'});console.log(`Verified release ${manifest.releaseVersion}: ${manifest.recordCount} records; media ${a['media-mode']==='metadata'?'metadata only':'bytes verified'}`);});
