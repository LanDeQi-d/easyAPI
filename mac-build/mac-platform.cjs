const {spawn}=require('node:child_process'),fs=require('node:fs/promises'),path=require('node:path'),os=require('node:os');
const shell=process.env.SHELL||'/bin/zsh';
function run(command,cwd,signal){return new Promise(resolve=>{let output='',done=false;const child=spawn(shell,['-lc',command],{cwd,signal,detached:true,stdio:['ignore','pipe','pipe']});const finish=s=>{if(done)return;done=true;clearTimeout(timer);resolve(s)};const stop=()=>{try{process.kill(-child.pid,'SIGTERM')}catch{child.kill()}};const timer=setTimeout(stop,60000);for(const s of [child.stdout,child.stderr])s.on('data',v=>output=(output+v).slice(-30000));child.on('error',e=>finish(e.message));child.on('close',code=>finish('退出码 '+code+'\n'+output));signal?.addEventListener('abort',stop,{once:true});child.on('close',()=>signal?.removeEventListener('abort',stop));});}
async function apps(signal){const result=[];for(const root of ['/Applications','/System/Applications',path.join(os.homedir(),'Applications')]){if(signal?.aborted)throw Error('任务已停止');try{for(const e of await fs.readdir(root,{withFileTypes:true}))if(e.name.endsWith('.app'))result.push({Name:e.name.slice(0,-4),AppID:path.join(root,e.name)})}catch{}}return result;}
async function office(target,content){
 const kind=path.extname(target).toLowerCase();
 if(kind==='.docx'){const {Document,Packer,Paragraph}=require('docx');await fs.writeFile(target,await Packer.toBuffer(new Document({sections:[{children:String(content).split('\n').map(text=>new Paragraph(text))}]})));}
 else if(kind==='.xlsx'){const X=require('xlsx'),book=X.utils.book_new();X.utils.book_append_sheet(book,X.utils.aoa_to_sheet(String(content).split(/\r?\n/).map(row=>row.split('\t'))),'Sheet1');await fs.writeFile(target,X.write(book,{type:'buffer',bookType:'xlsx'}));}
 else if(kind==='.pptx'){const Presentation=require('pptxgenjs'),p=new Presentation();for(const block of String(content).split(/\n---\s*\n/)){p.addSlide().addText(block,{x:.6,y:.6,w:8.8,h:4.5,fontSize:24});}await fs.writeFile(target,await p.write({outputType:'nodebuffer'}));}
 else throw Error('文档导出支持 DOCX、XLSX、PPTX');
 return '已生成文件：'+target;
}
module.exports={shell,run,apps,office};
