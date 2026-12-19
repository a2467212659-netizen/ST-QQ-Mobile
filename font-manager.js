// Independent font library for ST-QQ-Mobile, inspired by Acsus-Paws-Puffs (白沉 & 溯 / AcSus). No third-party implementation copied.
const KEY='stqqFontLibrary';
const DB='stqq-font-files-v1';
const MAX=25*1024*1024;
let enabled=true, generation=0, appliedFace=null, appliedLink=null, appliedStyle=null, dialog=null;
const ctx=()=>window.SillyTavern?.getContext?.();
function state(){const c=ctx();if(!c?.extensionSettings)throw Error('酒馆设置尚未就绪');if(!c.extensionSettings[KEY]){
 const old=c.extensionSettings.stqqFontsV1;
 c.extensionSettings[KEY]={enabled:!!old?.enabled,selected:old?.active||'',scope:old?.scope==='global'?'global':'chat',fonts:[]};
 if(Array.isArray(old?.fonts))for(const x of old.fonts){try{const f=record({type:'url',name:x.name,url:x.url,tag:x.tags});f.id=String(x.id||f.id);c.extensionSettings[KEY].fonts.push(f);}catch{}}
 c.saveSettingsDebounced?.();
 }
 return c.extensionSettings[KEY];}
function save(){ctx()?.saveSettingsDebounced?.();}
function node(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n;}
function btn(text,fn){const b=node('button','menu_button stqq-font-btn',text);b.type='button';b.onclick=async e=>{e.preventDefault();e.stopPropagation();try{await fn();}catch(err){notify(err.message||String(err),true);}};return b;}
function notify(s,error=false){if(window.toastr)window.toastr[error?'error':'success'](s);else console[error?'error':'log'](s);}
function id(){return globalThis.crypto?.randomUUID?.()||Date.now().toString(36)+'-'+Math.random().toString(36).slice(2);}
function https(v){const u=new URL(String(v).trim());if(u.protocol!=='https:'||u.username||u.password)throw Error('仅支持 HTTPS 字体链接');return u.href;}
function family(v){v=String(v??'').trim();if(!v||v.length>150||/[\u0000-\u001f\u007f\\;"{}<>]/.test(v))throw Error('字体家族名称无效');return v;}
function quoted(v){return JSON.stringify(family(v));}
function openDB(){return new Promise((resolve,reject)=>{const r=indexedDB.open(DB,1);r.onupgradeneeded=()=>r.result.createObjectStore('files');r.onsuccess=()=>resolve(r.result);r.onerror=()=>reject(r.error);});}
async function dbOp(mode,fn){const db=await openDB();try{return await new Promise((resolve,reject)=>{const tx=db.transaction('files',mode);const req=fn(tx.objectStore('files'));tx.oncomplete=()=>resolve(req.result);tx.onerror=()=>reject(tx.error);tx.onabort=()=>reject(tx.error||Error('本地存储操作取消'));});}finally{db.close();}}
const getFile=k=>dbOp('readonly',s=>s.get(k));
const putFile=(k,v)=>dbOp('readwrite',s=>s.put(v,k));
const delFile=k=>dbOp('readwrite',s=>s.delete(k));
function clearApplied(){generation++;if(appliedFace)document.fonts.delete(appliedFace);appliedFace=null;appliedLink?.remove();appliedLink=null;appliedStyle?.remove();appliedStyle=null;}
async function apply(){
 clearApplied();const ticket=generation;
 if(!enabled)return;
 const s=state(),f=s.fonts.find(x=>x.id===s.selected);
 if(!s.enabled||!f)return;
 let face=null,link=null,name='STQQFont_'+f.id.replace(/[^a-zA-Z0-9_-]/g,'');
 try{
  if(f.type==='css'){
   name=family(f.family);link=node('link');link.rel='stylesheet';link.href=https(f.url);link.referrerPolicy='no-referrer';
   // Remote CSS is an explicit user-selected stylesheet; it can contain non-font styles.
   await new Promise((resolve,reject)=>{const timer=setTimeout(()=>{link.remove();reject(Error('在线字体样式加载超时'));},15000);link.onload=()=>{clearTimeout(timer);resolve();};link.onerror=()=>{clearTimeout(timer);reject(Error('在线字体样式加载失败'));};document.head.append(link);});
   if(ticket!==generation){link.remove();return;}
   appliedLink=link;
   const loaded=await document.fonts.load('16px '+quoted(name),'字体 Aa');
   if(ticket!==generation)return;
   if(!loaded.length)throw Error('样式已加载，但未找到指定字体家族');
  }else{
   const source=f.type==='file'?await getFile(f.id):'url('+JSON.stringify(https(f.url))+')';
   if(!source)throw Error('本地字体文件缺失，请重新导入');
   face=new FontFace(name,source);await face.load();
   if(ticket!==generation)return;document.fonts.add(face);appliedFace=face;
  }
  if(ticket!==generation)return;
  const style=node('style');style.id='stqq-font-applied';
  const declaration='font-family:'+quoted(name)+',var(--stqq-original-font,sans-serif)!important;';
  const excludes=':not(:is(.fa,.fas,.far,.fab,.fal,.fad,.fat,.fak,.material-icons,.material-symbols-outlined,.material-symbols-rounded,.material-symbols-sharp,[class*="fa-"],[class*="material-icons"],[class*="material-symbols"],[class*="bi-"],svg,svg *,i.icon))';
  // Broad document coverage, with extra specificity to compete with theme rules.
  // Do not override font weight, font size or icon pseudo-elements.
  const globalSelector='html:root body *'+excludes+':not(#stqq-font-specificity-a):not(#stqq-font-specificity-b):not(#stqq-font-specificity-c)';
  const chatSelector='#chat .mes_text,#chat .mes_text *'+excludes+':not(#stqq-font-specificity-a):not(#stqq-font-specificity-b)';
  if(s.scope==='global'){
   style.textContent='html:root {--stqq-original-font: sans-serif;--mainFontFamily:'+quoted(name)+',sans-serif!important;} html:root body,'+globalSelector+'{'+declaration+'}';
  }else style.textContent=chatSelector+'{'+declaration+'}';
  document.head.append(style);appliedStyle=style;
 }catch(e){if(ticket===generation){clearApplied();notify(e.message||'字体加载失败',true);}else link?.remove();}
}
function record(data){const type=data.type;if(!['file','url','css'].includes(type))throw Error('不支持的字体类型');const name=String(data.name??'').trim().slice(0,100);if(!name)throw Error('请输入字体名称');return {id:id(),name,type,tag:String(data.tag??'').trim().slice(0,60),...(type!=='file'?{url:https(data.url)}:{}),...(type==='css'?{family:family(data.family)}:{})};}
function fromInput(raw,name,tag){
 raw=raw.trim();
 // Extract only a single font URL or stylesheet link; never execute pasted CSS rules.
 const imp=/@import\s+(?:url\(\s*["']?([^"')\s]+)["']?\s*\)|["']([^"']+)["'])\s*;?/i.exec(raw);
 const ff=/@font-face\s*\{[^{}]*\}/i.exec(raw);
 if(imp){const fm=/font-family\s*:\s*(?:"([^"]+)"|'([^']+)'|([^;,}]+))/i.exec(raw);const fam=fm?.[1]||fm?.[2]||fm?.[3]||name;return record({type:'css',url:imp[1]||imp[2],name:name||fam,tag,family:fam});}
 if(ff){const block=ff[0];const fam=/font-family\s*:\s*(?:"([^"]+)"|'([^']+)'|([^;]+))/i.exec(block);const u=/url\(\s*["']?([^"')]+)["']?\s*\)/i.exec(block);if(!u)throw Error('未找到字体文件链接');return record({type:'url',url:u[1],name:name||fam?.[1]||fam?.[2]||fam?.[3],tag});}
 const url=https(raw);return record({type:/\.(woff2?|ttf|otf)(?:[?#]|$)/i.test(url)?'url':'css',url,name,tag,family:name});
}
function pawsRecord(raw){
 const x=Array.isArray(raw)?raw[1]:raw;
 if(!x||typeof x!=='object')throw Error('无效字体条目');
 const name=x.displayName||x.name||x.fontFamily,tag=Array.isArray(x.tags)?x.tags.join(' / '):'';
 if(x.type==='fontface'||(!x.url&&x.css)){
  const f=fromInput(String(x.css||''),name,tag);return f;
 }
 if(x.url)return record({type:'css',url:x.url,name,tag,family:x.fontFamily||x.name});
 throw Error('缺少字体来源');
}
function readPawsList(data){
 const rows=Array.isArray(data)?data:data?.fonts;
 if(!Array.isArray(rows)||rows.length>500)throw Error('不支持的字体库格式或超过500项');
 return rows;
}
function mergePaws(data){
 const s=state(),rows=readPawsList(data);let added=0,skipped=0;
 for(const x of rows){try{const f=pawsRecord(x);if(s.fonts.some(old=>old.name===f.name&&old.url===f.url)){skipped++;continue;}s.fonts.push(f);added++;}catch{skipped++;}}
 save();return {added,skipped};
}
async function readLocal(file){if(!/\.(woff2?|ttf|otf)$/i.test(file.name)||file.size>MAX||!file.size)throw Error('请选择 25MB 以内的 TTF、OTF、WOFF 或 WOFF2 文件');const buffer=await file.arrayBuffer();const face=new FontFace('STQQValidation',buffer);await face.load();return buffer;}
function field(label,input){const l=node('label','stqq-font-field');l.append(node('span','',label),input);return l;}
function input(placeholder){const n=node('input','text_pole');n.type='text';n.placeholder=placeholder;return n;}
function download(name,obj){const url=URL.createObjectURL(new Blob([JSON.stringify(obj,null,2)],{type:'application/json'}));const a=node('a');a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),1000);}
function encode(buf){const bytes=new Uint8Array(buf);let s='';for(let i=0;i<bytes.length;i+=8192)s+=String.fromCharCode(...bytes.subarray(i,i+8192));return btoa(s);}
function decode(s){if(typeof s!=='string'||s.length>Math.ceil(MAX/3)*4+4)throw Error('字体备份文件过大');return Uint8Array.from(atob(s),c=>c.charCodeAt(0)).buffer;}
export function stopFontManager(){enabled=false;clearApplied();dialog?.close();}
export function startFontManager(){enabled=true;void apply().catch(e=>console.warn('STQQ font',e));}
export function openFontManager(){
 if(dialog?.isConnected)return;
 const s=state();const d=node('dialog','stqq-font-dialog');d.id='stqq-font-dialog';dialog=d;
 const head=node('div','stqq-font-head');head.append(node('strong','','字体管理'),btn('关闭',()=>d.close()));
 const body=node('div','stqq-font-body'),settings=node('div','stqq-font-card'),add=node('details','stqq-font-card'),lib=node('div','stqq-font-card');
 const toggle=node('input');toggle.type='checkbox';toggle.checked=s.enabled;const tl=node('label','stqq-font-check');tl.append(toggle,node('span','','启用自定义字体'));toggle.onchange=()=>{s.enabled=toggle.checked;save();void apply();};
 const scope=node('select','text_pole');for(const [v,t] of [['chat','聊天字体'],['global','全部字体']]){const o=node('option','',t);o.value=v;scope.append(o);}scope.value=s.scope;scope.onchange=()=>{s.scope=scope.value;save();void apply();};
 settings.append(tl,field('应用范围',scope),btn('恢复主题默认字体',()=>{s.enabled=false;s.selected='';toggle.checked=false;save();clearApplied();render();}));
 add.append(node('summary','','＋ 添加字体'));
 const name=input('字体名称 / 在线 CSS 的真实 family'),tag=input('分类标签（选填）'),raw=node('textarea','text_pole');raw.placeholder='HTTPS 字体链接、@import 或 @font-face';raw.rows=3;
 const file=node('input');file.type='file';file.accept='.ttf,.otf,.woff,.woff2';file.multiple=true;file.hidden=true;file.style.display='none';
 const selectFile=btn('选择本地字体',()=>file.click());
 const online=btn('添加在线字体',async()=>{if(!raw.value.trim())throw Error('请输入字体链接或代码');const f=fromInput(raw.value,name.value,tag.value);if(f.type==='css'&&!confirm('在线 CSS 会向第三方服务器请求样式和字体，且样式可能包含其他页面规则。仅添加你信任的来源，是否继续？'))return;s.fonts.push(f);save();raw.value='';render();});
 file.onchange=async()=>{const files=[...file.files];file.value='';let count=0;for(const f of files.slice(0,20)){try{const buffer=await readLocal(f),rec=record({type:'file',name:files.length===1&&name.value.trim()?name.value:f.name.replace(/\.[^.]+$/,''),tag:tag.value});await putFile(rec.id,buffer);s.fonts.push(rec);count++;}catch(e){notify(f.name+'：'+e.message,true);}}save();render();if(count)notify('已添加 '+count+' 个字体');};
 add.append(field('名称',name),field('分类',tag),field('在线字体',raw),online,selectFile,file,node('small','','本地文件仅保存在当前浏览器，不会上传服务器。'));
 const search=input('搜索字体或分类'),filter=node('select','text_pole'),list=node('div','stqq-font-list'),count=node('small','',''),sample=input('输入预览文字');sample.value='世界无限，此爱不变 · Aa 123';
 const transfer=node('div','stqq-font-actions'),imp=node('input');imp.type='file';imp.accept='.json,application/json';imp.hidden=true;imp.style.display='none';
 const selected=new Set();
 const exportButton=btn('导出备份',async()=>{const fonts=[];let bytes=0;for(const f of s.fonts){const x={...f};if(f.type==='file'){const b=await getFile(f.id);if(!b)throw Error('缺少本地文件：'+f.name);bytes+=b.byteLength;if(bytes>80*1024*1024)throw Error('备份超过80MB，请减少本地字体后导出');x.data=encode(b);}fonts.push(x);}download('stqq-fonts.json',{format:'stqq-fonts-v1',fonts});});
 imp.onchange=async()=>{const f=imp.files?.[0];imp.value='';if(!f)return;try{if(f.size>120*1024*1024)throw Error('备份文件过大');const data=JSON.parse(await f.text());if(data.format!=='stqq-fonts-v1'){
 const rows=readPawsList(data);if(!confirm('合并 '+rows.length+' 个原插件字体配置？在线样式不会自动应用。'))return;
 const result=mergePaws(data);render();notify('已导入 '+result.added+' 个，跳过 '+result.skipped+' 个');return;
 }if(!Array.isArray(data.fonts)||data.fonts.length>500)throw Error('字体备份格式错误或超过500项');if(!confirm('追加导入 '+data.fonts.length+' 个字体？在线字体不会自动应用。'))return;let n=0;for(const x of data.fonts){try{const rec=record(x);if(rec.type==='file'){const b=decode(x.data);await new FontFace('STQQValidation',b).load();await putFile(rec.id,b);}s.fonts.push(rec);n++;}catch(e){notify('跳过 '+String(x?.name||'字体')+'：'+e.message,true);}}save();render();notify('已导入 '+n+' 个字体');}catch(e){notify(e.message,true);}};
 transfer.append(btn('导入备份',()=>imp.click()),btn('读取 Paws 字体库',()=>{const p=ctx()?.extensionSettings?.['Acsus-Paws-Puffs']?.fontManager;if(!p)throw Error('未找到原插件字体设置');const data=Array.isArray(p.fonts)?p:p.fonts;if(!confirm('合并原插件字体库？不会自动应用在线字体。'))return;const result=mergePaws(data);render();notify('已导入 '+result.added+' 个，跳过 '+result.skipped+' 个');}),exportButton,btn('删除选中',async()=>{const ids=[...selected];if(!ids.length||!confirm('删除选中的 '+ids.length+' 个字体？'))return;for(const k of ids){const f=s.fonts.find(x=>x.id===k);if(!f)continue;if(f.type==='file')await delFile(k);s.fonts=s.fonts.filter(x=>x.id!==k);if(s.selected===k){s.selected='';clearApplied();}selected.delete(k);}save();render();}),imp);
 let page=0;
 const pager=node('div','stqq-font-actions');
 function render(){
  const prev=filter.value||'all';filter.replaceChildren();for(const [v,t] of [['all','全部分类'],['untagged','未分类'],...[...new Set(s.fonts.map(x=>x.tag).filter(Boolean))].sort().map(x=>['tag:'+x,x])]){const o=node('option','',t);o.value=v;filter.append(o);}filter.value=[...filter.options].some(o=>o.value===prev)?prev:'all';
  const q=search.value.toLowerCase(),items=s.fonts.filter(f=>(filter.value==='all'||(filter.value==='untagged'?!f.tag:filter.value==='tag:'+f.tag))&&(f.name+' '+f.tag).toLowerCase().includes(q));
  const pages=Math.max(1,Math.ceil(items.length/12));page=Math.min(page,pages-1);count.textContent='共 '+s.fonts.length+' 个字体 · 当前 '+items.length+' 个';list.replaceChildren();pager.replaceChildren();
  for(const f of items.slice(page*12,page*12+12)){const row=node('div','stqq-font-item'),top=node('div','stqq-font-row'),check=node('input');check.type='checkbox';check.checked=selected.has(f.id);check.onchange=()=>check.checked?selected.add(f.id):selected.delete(f.id);const title=node('strong','',f.name+(s.selected===f.id&&s.enabled?' · 使用中':''));top.append(check,title,node('small','',f.tag||'未分类'));const actions=node('div','stqq-font-actions');const preview=node('div','stqq-font-preview',sample.value);
   actions.append(btn('预览',async()=>{if(f.type==='css'){if(!confirm('预览在线样式会加载第三方 CSS，并临时应用到页面。继续？'))return;const link=node('link');link.rel='stylesheet';link.href=https(f.url);link.referrerPolicy='no-referrer';document.head.append(link);d.addEventListener('close',()=>link.remove(),{once:true});preview.style.fontFamily=quoted(f.family);return;}const source=f.type==='file'?await getFile(f.id):'url('+JSON.stringify(https(f.url))+')';if(!source)throw Error('字体文件缺失');const face=new FontFace('STQQPreview_'+f.id.replace(/[^a-zA-Z0-9_-]/g,''),source);await face.load();if(!d.isConnected)return;document.fonts.add(face);preview.style.fontFamily=face.family;d.addEventListener('close',()=>document.fonts.delete(face),{once:true});}),btn('应用',async()=>{if(f.type==='css'&&!confirm('加载信任的第三方 CSS？'))return;s.selected=f.id;s.enabled=true;toggle.checked=true;save();await apply();render();}),btn('编辑',()=>{const n=prompt('字体名称',f.name);if(n==null||!n.trim())return;const t=prompt('分类标签',f.tag||'');if(t==null)return;f.name=n.trim().slice(0,100);f.tag=t.trim().slice(0,60);save();render();}),btn('删除',async()=>{if(!confirm('删除 '+f.name+'？'))return;if(f.type==='file')await delFile(f.id);s.fonts=s.fonts.filter(x=>x.id!==f.id);if(s.selected===f.id){s.selected='';clearApplied();}selected.delete(f.id);save();render();}));
   row.append(top,preview,actions);list.append(row);
  }
  if(!items.length)list.append(node('small','','暂无匹配字体'));
  if(pages>1){pager.append(btn('上一页',()=>{page=Math.max(0,page-1);render();}),node('span','',(page+1)+' / '+pages),btn('下一页',()=>{page=Math.min(pages-1,page+1);render();}));}
 }
 search.oninput=()=>{page=0;render();};filter.onchange=()=>{page=0;render();};sample.onchange=render;
 lib.append(node('strong','','字体仓库'),search,filter,field('预览文字',sample),count,transfer,list,pager);
 body.append(settings,add,lib,node('small','','字体管理参考 Acsus-Paws-Puffs · 白沉 & 溯。仅使用信任的在线 CSS；本地字体仅存当前浏览器。'));d.append(head,body);document.body.append(d);d.addEventListener('close',()=>{d.remove();dialog=null;},{once:true});render();d.showModal();
}
