// SPDX-License-Identifier: Apache-2.0
import {parseJson} from './lib/json.mjs';
import {readFileSync,writeFileSync,mkdirSync} from 'node:fs';
import {join} from 'node:path';
import {applyReview} from './lib/review.mjs';
import {args,main} from './lib/cli.mjs';
await main(()=>{const a=args(['review','decision','data','mapping']);if(!a.review||!a.decision)throw new Error('--review and --decision are required');const decision=parseJson(readFileSync(a.decision,'utf8'));const result=applyReview({review:a.review,data:a.data??'data',mapping:a.mapping??'imports/tencent-map.json',decision});mkdirSync('imports/reviews',{recursive:true});writeFileSync(join('imports/reviews',`${decision.reportSha256}.json`),JSON.stringify(decision,null,2)+'\n');console.log(`Applied ${result.changes} reviewed changes locally; submit a PR for maintainer review`);});
