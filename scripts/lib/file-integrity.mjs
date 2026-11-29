// SPDX-License-Identifier: Apache-2.0
import {openSync,closeSync,readSync,fstatSync,lstatSync,constants} from 'node:fs';
import {createHash} from 'node:crypto';

export const MAX_GITHUB_ASSET_BYTES=2*1024**3-1;
export function fileIntegrity(file,{maxBytes=MAX_GITHUB_ASSET_BYTES}={}) {
 const stat=lstatSync(file);
 if(!stat.isFile() || stat.isSymbolicLink())throw new Error('Expected a regular release file');
 if(stat.size<1 || stat.size>maxBytes)throw new Error('Release asset exceeds byte limit');
 const fd=openSync(file,constants.O_RDONLY|constants.O_NOFOLLOW|constants.O_NONBLOCK);
 try {
  const size=fstatSync(fd).size;if(size!==stat.size)throw new Error('Release file changed');
  const digest=createHash('sha256'),buffer=Buffer.alloc(1024*1024);let bytes=0,n;
  while((n=readSync(fd,buffer,0,Math.min(buffer.length,size-bytes),bytes))>0){digest.update(buffer.subarray(0,n));bytes+=n;}
  if(bytes!==size || fstatSync(fd).size!==size)throw new Error('Release file changed');
  return {bytes,sha256:digest.digest('hex')};
 }finally{closeSync(fd);}
}
