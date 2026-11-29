// SPDX-License-Identifier: Apache-2.0
import {args,main} from './lib/cli.mjs';
import {loadRecords} from './lib/catalog.mjs';
import {readBoundedJson,packPackage,verifyPackage,unpackPackage,publicPackage,migratePackage} from './lib/nexttime-package.mjs';
await main(async()=>{
 const a=args(['action','data','private','public-media-root','private-media-root','file','out','partition']);
 const options={pack:['data','private','public-media-root','private-media-root','out'],verify:['file'],unpack:['file','out','partition'],public:['file','out'],migrate:['file','out']};
 if(!Object.hasOwn(options,a.action))throw new Error('--action must be pack, verify, unpack, public or migrate');
 for(const key of Object.keys(a))if(key!=='action'&&!options[a.action].includes(key))throw new Error(`--${key} is not valid for this action`);
 if(a.action==='pack') {
  if(!a.out || (!a.data&&!a.private))throw new Error('pack requires --out and --data and/or --private');
  const m=await packPackage({records:a.data?loadRecords(a.data):null,privatePartition:a.private?readBoundedJson(a.private):null,publicMediaRoot:a['public-media-root'],privateMediaRoot:a['private-media-root'],out:a.out});
  console.log(`Packed ${m.scope}: ${m.content.public?.records.length??0} public records, ${m.entries.length} media entries`);
 }else {
  if(!a.file || (a.action!=='verify'&&!a.out))throw new Error('This action requires --file and, when writing, --out');
  if(a.action==='verify'){const r=await verifyPackage(a.file);console.log(`Verified ${r.manifest.scope}: content v${r.manifest.contentSchemaVersion}, ${r.entries.length} media entries`);}
  if(a.action==='unpack'){const r=await unpackPackage({file:a.file,out:a.out,partition:a.partition});console.log(`Extracted ${r.partition}: ${r.publicRecordCount} public records; review before adopting`);}
  if(a.action==='public'){await publicPackage({file:a.file,out:a.out});console.log('Created public_catalog package; private partition and bytes excluded');}
  if(a.action==='migrate'){await migratePackage({file:a.file,out:a.out});console.log('Migrated to content v3 private partition; no canonical public records inferred');}
 }
});
