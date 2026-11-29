// SPDX-License-Identifier: Apache-2.0
import {stageMediaFile} from './lib/media.mjs';
import {args,main} from './lib/cli.mjs';
await main(()=>{
  const a=args(['file','out','role']);if(!a.file)throw new Error('--file is required');
  console.log(JSON.stringify(stageMediaFile({file:a.file,out:a.out??'media-staging',role:a.role}),null,2));
});
