import fs from 'node:fs/promises';
import path from 'node:path';
import {spawnSync} from 'node:child_process';

// Validate the filters actually used by Cut; ffmpeg-static's Intel build omits drawtext.
export async function mediaBinary(root) {
  let file=path.join(root,'node_modules/ffmpeg-static/ffmpeg');
  const filters=()=>spawnSync(file,['-hide_banner','-filters'],{encoding:'utf8'});
  let result=filters();
  if(result.status!==0)throw Error('FFmpeg cannot run: '+result.stderr);
  if(!/\bdrawtext\b/.test(result.stdout)&&process.arch==='x64') {
    const target=path.join(root,'ffmpeg-intel');await fs.mkdir(target,{recursive:true});
    const zip=path.join(target,'ffmpeg.zip');
    const response=await fetch('https://evermeet.cx/ffmpeg/ffmpeg-9.1.zip');
    if(!response.ok)throw Error('Intel FFmpeg download: '+response.status);
    await fs.writeFile(zip,Buffer.from(await response.arrayBuffer()));
    const unpack=spawnSync('/usr/bin/ditto',['-x','-k',zip,target],{encoding:'utf8'});
    if(unpack.status!==0)throw Error('Intel FFmpeg extraction failed: '+unpack.stderr);
    file=path.join(target,'ffmpeg');await fs.chmod(file,0o755);result=filters();
  }
  if(result.status!==0||!/\bdrawtext\b/.test(result.stdout))throw Error('FFmpeg drawtext is unavailable');
  const version=spawnSync(file,['-version'],{encoding:'utf8'});
  if(version.status!==0)throw Error('FFmpeg version check failed');
  console.log('MEDIA BINARY',version.stdout.split('\n')[0]);
  return file;
}
