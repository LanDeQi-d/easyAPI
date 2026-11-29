const {app,BrowserWindow,dialog}=require('electron');const fs=require('node:fs'),path=require('node:path');
process.env.PATH=['/opt/homebrew/bin','/usr/local/bin',process.env.PATH].filter(Boolean).join(':');
if(process.env.EASY_MAC_SMOKE){
 const root=process.env.EASY_MAC_TEST_HOME;app.setPath('appData',root);app.setPath('userData',path.join(root,'profile'));fs.mkdirSync(root,{recursive:true});let finished=false;
 const report=(ok,detail)=>{if(finished)return;finished=true;fs.writeFileSync(process.env.EASY_MAC_REPORT,JSON.stringify({ok,detail,platform:process.platform,arch:process.arch,electron:process.versions.electron}));app.exit(ok?0:1)};
 dialog.showMessageBox=async(...args)=>{const options=args.at(-1);if(options?.type==='error')report(false,options.message||options.detail||'Startup error dialog');return {response:0,checkboxChecked:false}};dialog.showErrorBox=(title,content)=>report(false,title+': '+content);
 process.on('uncaughtException',e=>report(false,e.stack));process.on('unhandledRejection',e=>report(false,String(e?.stack||e)));
 app.on('browser-window-created',(_e,win)=>{win.webContents.on('did-fail-load',(_e,code,text)=>report(false,`load ${code}: ${text}`));win.webContents.once('did-finish-load',()=>setTimeout(async()=>{try{const value=await win.webContents.executeJavaScript('({title:document.title,body:document.body.innerText.slice(0,1000),ready:document.readyState})');if(value.ready!=='complete'||!value.body.trim())return report(false,value);report(true,value)}catch(e){report(false,e.message)}},2000))});
 setTimeout(()=>report(false,'Startup timed out'),60000).unref();
}
