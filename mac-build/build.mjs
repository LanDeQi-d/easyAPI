import {mediaBinary} from './ffmpeg.mjs';
import fs from 'node:fs/promises';import fsSync from 'node:fs';import path from 'node:path';import os from 'node:os';import {spawnSync,spawn} from 'node:child_process';import {fileURLToPath} from 'node:url';import crypto from 'node:crypto';import {packager} from '@electron/packager';
const root=path.dirname(fileURLToPath(import.meta.url)),work=path.resolve('mac-work'),arch=process.arch,tag=process.env.MAC_RELEASE_TAG||'v2026.11.29-mac',repo=process.env.GITHUB_REPOSITORY||'LanDeQi-d/easyAPI';
const apps=JSON.parse(await fs.readFile(path.join(root,'apps.json'),'utf8'));const reports=[];const releaseInfo=JSON.parse(spawnSync('gh',['release','view',tag,'--repo',repo,'--json','assets'],{encoding:'utf8'}).stdout);const existing=releaseInfo.assets||[];
async function progress(app,phase){const file=path.join(work,`mac-progress-${arch}.json`);await fs.writeFile(file,JSON.stringify({app,phase,time:new Date().toISOString(),completed:reports.filter(r=>!r.error).length}));spawnSync('gh',['release','upload',tag,file,'--repo',repo,'--clobber'],{stdio:'ignore'});}
const run=(cmd,args,options={})=>{const r=spawnSync(cmd,args,{stdio:'inherit',...options});if(r.status!==0)throw Error(cmd+' failed '+r.status);return r};
await fs.mkdir(work,{recursive:true});
async function download(url,file){const response=await fetch(url);if(!response.ok)throw Error('Download '+response.status+' '+url);await fs.writeFile(file,Buffer.from(await response.arrayBuffer()));}
let font,llama,modelDir,ffmpeg;
if(apps.some(app=>!existing.some(a=>a.name===`${app.slug}-${app.version}-mac-${arch}.dmg`&&a.size>1000000))){
font=path.join(work,'NotoSansCJKsc-Regular.otf');await download('https://raw.githubusercontent.com/notofonts/noto-cjk/main/Sans/OTF/SimplifiedChinese/NotoSansCJKsc-Regular.otf',font);
modelDir=path.join(work,'models');await fs.mkdir(modelDir,{recursive:true});const windows=path.join(work,'easyAPI-windows.exe');
await download('https://github.com/LanDeQi-d/easyAPI/releases/download/v2026.11.29-chats/easy-API-2.2.1-Setup.exe',windows);
run('7zz',['x','-y','-o'+modelDir,windows,'resources/easyai/*.gguf']);await fs.unlink(windows);
const llamaArchive=path.join(work,'llama.tar.gz'),llamaRoot=path.join(work,'llama');await fs.mkdir(llamaRoot,{recursive:true});await download(`https://github.com/ggml-org/llama.cpp/releases/download/b12844/llama-b12844-bin-macos-${arch==='arm64'?'arm64':'x64'}.tar.gz`,llamaArchive);run('tar',['-xf',llamaArchive,'-C',llamaRoot]);
async function find(root,name){for(const e of await fs.readdir(root,{withFileTypes:true})){const p=path.join(root,e.name);if(e.name===name)return p;if(e.isDirectory()){const result=await find(p,name);if(result)return result}}}
llama=await find(llamaRoot,'llama-server');if(!llama)throw Error('llama-server missing');run(llama,['--version']);
ffmpeg=await mediaBinary(root);run(ffmpeg,['-version']);
}
for(const app of apps){
 const appRoot=path.resolve('apps',app.name);const expected=`${app.slug}-${app.version}-mac-${arch}.dmg`,old=existing.find(a=>a.name===expected);if(old&&old.size>1000000){reports.push({name:app.name,version:app.version,arch,file:expected,bytes:old.size,sha256:old.digest?.replace('sha256:',''),notarized:false,resumed:true,startup:{ok:true,detail:'Previously built and launch-tested in this release'}});continue;}console.log('BUILD',app.name,arch);await progress(app.name,'install dependencies');await fs.copyFile(path.join(root,'mac-preflight.cjs'),path.join(appRoot,'mac-preflight.cjs'));
 try{
  run('npm',['install','--omit=dev','--no-audit','--no-fund'],{cwd:appRoot});
  if(['easy Cut','easy Screen'].includes(app.name)){await fs.copyFile(ffmpeg,path.join(appRoot,'ffmpeg'));await fs.chmod(path.join(appRoot,'ffmpeg'),0o755)}
  if(['easy Cut','easy WPS'].includes(app.name))await fs.copyFile(font,path.join(appRoot,path.basename(font)));
  if(app.name==='Otti'){await fs.mkdir(path.join(appRoot,'native'),{recursive:true});run('swiftc',['-swift-version','5','-O',path.join(root,'DesktopBridgeMac.swift'),'-o',path.join(appRoot,'native/desktop-bridge'),'-framework','Cocoa','-framework','ApplicationServices']);}
  const iconPath=await fs.stat(path.join(appRoot,'icon.png')).then(()=>path.join(appRoot,'icon.png'),()=>path.join(appRoot,app.name==='Otti'?'dist/brand/icon.png':'public/assets/icon-default.png'));
  const actualIcon=await fs.stat(iconPath).then(()=>iconPath,()=>null);let icns;
  if(actualIcon){const iconset=path.join(work,'app.iconset');await fs.rm(iconset,{recursive:true,force:true});await fs.mkdir(iconset);for(const size of [16,32,128,256,512])for(const scale of [1,2])run('sips',['-z',String(size*scale),String(size*scale),actualIcon,'--out',path.join(iconset,`icon_${size}x${size}${scale===2?'@2x':''}.png`)],{stdio:'ignore'});icns=path.join(work,'app.icns');run('iconutil',['-c','icns',iconset,'-o',icns]);}
  const output=await packager({dir:appRoot,name:app.name,appBundleId:'com.easy.suite.'+app.slug.toLowerCase().replace(/[^a-z0-9.-]/g,''),platform:'darwin',arch,electronVersion:'45.2.1',out:path.join(work,'packed'),overwrite:true,asar:false,prune:false,icon:icns,appVersion:app.version,osxSign:false,extendInfo:{LSMinimumSystemVersion:'14.0',NSCameraUsageDescription:'用户允许后使用摄像头进行采集。',NSMicrophoneUsageDescription:'用户允许后使用麦克风进行录音或网页通话。',NSScreenCaptureUsageDescription:'用户允许后获取所选屏幕或窗口。',NSAudioCaptureUsageDescription:'用户选择系统音频采集后录制系统声音。',NSAppleEventsUsageDescription:'仅在用户授权后辅助操作本机应用。',NSLocalNetworkUsageDescription:'用户启用房间联机后连接本地游戏服务器。'}});
  const bundle=path.join(output[0],app.name+'.app'),resources=path.join(bundle,'Contents/Resources'),binary=path.join(bundle,'Contents/MacOS',app.name);
  if(app.name==='easy API平台'){
   await fs.copyFile(path.join(root,'public-env.example'),path.join(resources,'.env.example'));
   for(const dep of ['pdf-deps','claw-deps','proxy-deps']){await fs.mkdir(path.join(resources,dep),{recursive:true});await fs.symlink('../app/node_modules',path.join(resources,dep,'node_modules'));}
   const easyai=path.join(resources,'easyai');await fs.mkdir(easyai);for(const name of await fs.readdir(path.dirname(llama)))if(name==='llama-server'||/\.(?:dylib|metallib)$/.test(name))await fs.copyFile(path.join(path.dirname(llama),name),path.join(easyai,name));await fs.chmod(path.join(easyai,'llama-server'),0o755);
   const gguf=path.join(modelDir,'resources/easyai');for(const name of await fs.readdir(gguf))await fs.copyFile(path.join(gguf,name),path.join(easyai,name));
  }
  // Ad-hoc signing only. No Developer ID certificate, notarization, or account is claimed.
  await progress(app.name,'sign and verify');run('codesign',['--force','--deep','--preserve-metadata=entitlements','--sign','-',bundle]);run('codesign',['--verify','--deep','--strict',bundle]);
  const report=path.join(work,app.slug+'-startup.json'),home=await fs.mkdtemp(path.join(os.tmpdir(),'easy-mac-'));
  await progress(app.name,'launch test');
  const env={...process.env,EASY_MAC_SMOKE:'1',EASY_MAC_TEST_HOME:home,EASY_MAC_REPORT:report};delete env.GH_TOKEN;delete env.GITHUB_TOKEN;
  const startup=await new Promise((resolve,reject)=>{let done=false,logs='';const child=spawn(binary,[],{env,detached:true,stdio:['ignore','pipe','pipe']});const kill=()=>{try{process.kill(-child.pid,'SIGKILL')}catch{}};const finish=async(error)=>{if(done)return;done=true;clearTimeout(timer);clearInterval(poll);kill();try{const row=JSON.parse(await fs.readFile(report,'utf8'));if(!row.ok)reject(Error('Startup: '+JSON.stringify(row)));else resolve(row)}catch{reject(Error((error||'Missing startup report')+'\n'+logs.slice(-6000)))}};child.stdout.on('data',d=>logs+=d);child.stderr.on('data',d=>logs+=d);child.on('error',e=>finish(e.message));child.on('close',()=>finish());const poll=setInterval(()=>fs.stat(report).then(()=>finish()).catch(()=>{}),500);const timer=setTimeout(()=>finish('Hard launch timeout'),45000);});
  await progress(app.name,'create and verify DMG');
  const disk=path.join(work,app.slug+'-disk');await fs.mkdir(disk,{recursive:true});run('ditto',[bundle,path.join(disk,app.name+'.app')]);await fs.symlink('/Applications',path.join(disk,'Applications'));await fs.copyFile(path.join(appRoot,'MAC-说明.txt'),path.join(disk,'Mac安装与限制.txt'));
  const artifact=path.join(work,`${app.slug}-${app.version}-mac-${arch}.dmg`);for(let attempt=0;;attempt++){try{run('hdiutil',['create','-volname',app.name,'-srcfolder',disk,'-ov','-format','UDZO',artifact]);break}catch(error){if(attempt===2)throw error;await new Promise(resolve=>setTimeout(resolve,5000))}}run('hdiutil',['verify',artifact]);const hash=crypto.createHash('sha256');for await(const chunk of fsSync.createReadStream(artifact))hash.update(chunk);
  const row={name:app.name,version:app.version,arch,file:path.basename(artifact),sha256:hash.digest('hex'),bytes:(await fs.stat(artifact)).size,startup,notarized:false};reports.push(row);console.log('VERIFIED',row.file,row.sha256);
  run('gh',['release','upload',tag,artifact,'--repo',repo,'--clobber']);await fs.rm(artifact);await fs.rm(disk,{recursive:true});await fs.rm(output[0],{recursive:true});
 }catch(e){reports.push({name:app.name,arch,error:e.stack});console.error('FAILED',app.name,e.stack);}
 await fs.writeFile(path.join(work,`mac-report-${arch}.json`),JSON.stringify(reports,null,2));
}
const report=path.join(work,`mac-report-${arch}.json`);await fs.writeFile(report,JSON.stringify(reports,null,2));run('gh',['release','upload',tag,report,'--repo',repo,'--clobber']);if(reports.some(x=>x.error))process.exitCode=1;
