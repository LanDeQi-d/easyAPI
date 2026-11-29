import {mediaBinary} from './ffmpeg.mjs';
import fs from 'node:fs/promises';import path from 'node:path';import {spawnSync} from 'node:child_process';import {selftest} from './selftest.mjs';
const root=path.resolve('mac-build'),apps=JSON.parse(await fs.readFile(path.join(root,'apps.json'),'utf8')),results=[];const binary=await mediaBinary(root);
if(process.env.ONLY_APP){const old=spawnSync('gh',['release','download',process.env.MAC_RELEASE_TAG,'--repo',process.env.GITHUB_REPOSITORY,'--pattern',`mac-functional-${process.arch}.json`,'--dir','mac-prior','--clobber'],{stdio:'ignore'});if(old.status===0){const prior=JSON.parse(await fs.readFile(`mac-prior/mac-functional-${process.arch}.json`,'utf8'));results.push(...prior.filter(r=>r.name!==process.env.ONLY_APP));}}
const response=await fetch('https://raw.githubusercontent.com/notofonts/noto-cjk/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf');if(!response.ok)throw Error('Font fetch failed');const font=Buffer.from(await response.arrayBuffer());
for(const app of apps.filter(a=>!process.env.ONLY_APP||a.name===process.env.ONLY_APP)){const appRoot=path.resolve('apps',app.name);try{
 const install=spawnSync('npm',['install','--omit=dev','--no-audit','--no-fund'],{cwd:appRoot,stdio:'inherit'});if(install.status!==0)throw Error('Dependencies failed');
 if(['easy Cut','easy WPS'].includes(app.name))await fs.writeFile(path.join(appRoot,'NotoSansCJKsc-Regular.otf'),font);
 const checks=await selftest(app.name,appRoot,binary);results.push({name:app.name,arch:process.arch,ok:true,checks});console.log('CHECKED',app.name,checks);
 }catch(e){results.push({name:app.name,arch:process.arch,ok:false,error:e.stack});console.error('FAILED',app.name,e.stack)} }
const file=`mac-functional-${process.arch}.json`;await fs.writeFile(file,JSON.stringify(results,null,2));const upload=spawnSync('gh',['release','upload',process.env.MAC_RELEASE_TAG||'v2026.11.29-mac',file,'--repo',process.env.GITHUB_REPOSITORY,'--clobber'],{stdio:'inherit'});if(upload.status!==0||results.some(r=>!r.ok))process.exitCode=1;
