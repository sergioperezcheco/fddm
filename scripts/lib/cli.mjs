// SPDX-License-Identifier: Apache-2.0
export function args(allowed) {
  const result={};const argv=process.argv.slice(2);
  for(let i=0;i<argv.length;i++) {
    const name=argv[i];if(!name.startsWith('--') || !allowed.includes(name.slice(2)) || i+1>=argv.length || argv[i+1].startsWith('--'))throw new Error(`Invalid argument ${name}`);
    if(Object.hasOwn(result,name.slice(2)))throw new Error(`Duplicate argument ${name}`);result[name.slice(2)]=argv[++i];
  }
  return result;
}
export async function main(fn) {try{await fn();}catch(error){console.error(error.message);process.exitCode=1;}}
