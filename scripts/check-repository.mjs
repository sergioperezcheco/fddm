// SPDX-License-Identifier: Apache-2.0
import {execFileSync} from 'node:child_process';
import {checkFiles} from './lib/repository.mjs';
import {main} from './lib/cli.mjs';
await main(()=>{const files=execFileSync('git',['ls-files','-z','--cached','--others','--exclude-standard'],{encoding:'utf8'}).split('\0').filter(Boolean);const count=checkFiles(process.cwd(),[...new Set(files)]);console.log(`Checked ${count} public repository files`);});
