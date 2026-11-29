// SPDX-License-Identifier: Apache-2.0
import {loadRecords,validateRecords} from './lib/catalog.mjs';
import {args,main} from './lib/cli.mjs';
await main(()=>{const a=args(['data','previous']);const records=loadRecords(a.data??'data');validateRecords(records,{previousRecords:a.previous?loadRecords(a.previous):undefined});console.log(`Validated ${records.length} public records`);});
