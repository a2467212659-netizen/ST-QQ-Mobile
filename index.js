const KEY='stqqMobileUI';
let observer, frame=0;
const defaults={ext:true,home:true};
let settings={...defaults};
const expanded=new Map();
const showAllLists=new WeakMap();
const DEFAULT_VISIBLE_GROUPS=5;
const panels=new WeakMap();
function context(){return window.SillyTavern?.getContext?.();}
function apply(){document.documentElement.classList.toggle('stqq-ext',settings.ext);document.documentElement.classList.toggle('stqq-home',settings.home);}
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function settingsPanel(){
 const host=document.querySelector('#extensions_settings2, #extensions_settings');
 if(!host||document.getElementById('stqq-settings'))return;
 const panel=el('div','inline-drawer');panel.id='stqq-settings';
 const toggle=el('div','inline-drawer-toggle inline-drawer-header');
 toggle.append(el('b','', 'QQ风格主页与完整扩展列表'),el('div','inline-drawer-icon fa-solid fa-circle-chevron-down down'));
 const body=el('div','inline-drawer-content');body.style.display='none';
 for(const [key,label] of [['ext','完整显示扩展名称'],['home','QQ风格最近聊天']]){
   const row=el('label','checkbox_label'),input=el('input');input.type='checkbox';input.checked=settings[key];row.append(input,document.createTextNode(label));body.append(row);
   input.addEventListener('change',()=>{settings[key]=input.checked;apply();const ctx=context();if(ctx?.extensionSettings){ctx.extensionSettings[KEY]={...settings};ctx.saveSettingsDebounced?.();}schedule();});
 }
 panel.append(toggle,body);host.append(panel);
}
function timeOf(item){
 const date=item.querySelector('.chatDate');
 const raw=date?.title||date?.textContent||'';
 const m=window.moment;
 if(typeof m==='function'){const d=m(raw,['YYYY/MM/DD HH:mm:ss','YYYY-MM-DD HH:mm:ss','YYYY/MM/DD','YYYY-MM-DD','LLL','LL','lll','ll',m.ISO_8601],true);if(d.isValid())return d.valueOf();}
 const t=Date.parse(raw);if(Number.isFinite(t))return t;
 const d=Date.parse(date?.textContent||'');return Number.isFinite(d)?d:0;
}
function identity(item){if(item.dataset.group)return 'group:'+item.dataset.group;const name=item.querySelector('.characterName')?.textContent.trim();if(name)return 'char-name:'+name.normalize('NFC');return item.dataset.avatar?'char:'+item.dataset.avatar:'file:'+item.dataset.file;}
function countOf(item){return item.querySelector('.counterBlock small')?.textContent.trim()||'';}
function nameOf(item){return item.querySelector('.characterName')?.textContent.trim()||item.querySelector('.avatar img')?.alt||item.querySelector('.chatName')?.textContent.trim()||'聊天';}
function labelOf(item){const file=item.dataset.file||'';const name=nameOf(item);return file.replace(/\s*[-–—]?\s*\d{4}-\d{2}-\d{2}@\d+h\d+m\d+s\d+ms\s*$/,'').trim()||name;}
function restore(list){const old=panels.get(list);if(!old)return;old.wrapper.remove();list.classList.remove('stqq-grouped');panels.delete(list);}
function renderAvatar(item){
 const source=item.querySelector('.avatar');
 const box=el('div','stqq-avatar');box.setAttribute('aria-hidden','true');
 const originals=source?.querySelectorAll('img');
 const sources=[];
 function add(url){if(!url||typeof url!=='string')return;try{const parsed=new URL(url,document.baseURI);if(parsed.origin===location.origin||parsed.protocol==='data:'||parsed.protocol==='blob:'){if(!sources.includes(parsed.href))sources.push(parsed.href);}}catch{}}
 const avatar=item.dataset.avatar;
 if(avatar&&!item.dataset.group)add('/thumbnail?type=avatar&file='+encodeURIComponent(avatar));
 if(originals?.length===1||!item.dataset.group){
  const img=originals?.[0];
  if(img){for(const key of ['data-src','data-original','data-lazy-src','src'])add(img.getAttribute(key));add(img.currentSrc);}
 }
 if(avatar&&!item.dataset.group)add('/characters/'+encodeURIComponent(avatar));
 function makeImage(urls){
  const img=document.createElement('img');img.alt='';img.loading='eager';img.decoding='async';img.fetchPriority='auto';img.setAttribute('draggable','false');img.className='stqq-avatar-img';
  let i=0;img.addEventListener('load',()=>img.classList.add('stqq-loaded'));
  img.addEventListener('error',()=>{if(++i<urls.length)img.src=urls[i];else img.remove();});
  if(urls.length)img.src=urls[0];return img;
 }
 box.append(el('i','fa-solid fa-user stqq-avatar-fallback'));
 if(item.dataset.group&&originals?.length>1){
  box.classList.add('stqq-avatar-group');
  for(const original of [...originals].slice(0,4)){
   const urls=[original.getAttribute('data-src'),original.getAttribute('data-original'),original.getAttribute('data-lazy-src'),original.getAttribute('src'),original.currentSrc].filter(Boolean).filter((url)=>{try{return new URL(url,document.baseURI).origin===location.origin||/^(data:|blob:)/.test(url);}catch{return false;}});
   if(urls.length)box.append(makeImage([...new Set(urls)]));
  }
 }else if(sources.length)box.append(makeImage(sources));
 return box;
}
// Read only the requested chat, lazily when its group is expanded.
const personaCache=new Map(), personaQueue=[];
let personaActive=0;
function personaKey(item){return JSON.stringify([item.dataset.group||'',item.dataset.avatar||'',item.dataset.file||'',countOf(item),item.querySelector('.chatDate')?.title||'']);}
function getPersona(item){
 const key=personaKey(item);
 if(personaCache.has(key))return personaCache.get(key);
 const promise=new Promise(resolve=>{personaQueue.push(async()=>{
  try{
   const {getRequestHeaders}=await import('/script.js');
   const group=!!item.dataset.group,file=item.dataset.file;
   if(!file||(!group&&!item.dataset.avatar)){resolve('');return;}
   const response=await fetch(group?'/api/chats/group/get':'/api/chats/get',{
    method:'POST',headers:getRequestHeaders(),credentials:'same-origin',
    body:JSON.stringify(group?{id:file}:{ch_name:nameOf(item),file_name:file.replace(/\.jsonl$/i,''),avatar_url:item.dataset.avatar})
   });
   if(!response.ok)throw Error('Chat read failed');
   const data=await response.json();
   if(!Array.isArray(data))throw Error('Unexpected chat format');
   // Most recent actual user message takes precedence over the old header name.
   let name='';
   for(let i=data.length-1;i>=0;i--){const msg=data[i];if(msg?.is_user===true&&typeof msg.name==='string'&&msg.name.trim()){name=msg.name.trim();break;}}
   if(!name&&typeof data[0]?.user_name==='string')name=data[0].user_name.trim();
   resolve(name);
  }catch{personaCache.delete(key);resolve('');}
 });pumpPersona();});
 personaCache.set(key,promise);if(personaCache.size>200)personaCache.delete(personaCache.keys().next().value);
 return promise;
}
function pumpPersona(){while(personaActive<2&&personaQueue.length){personaActive++;Promise.resolve().then(personaQueue.shift()).finally(()=>{personaActive--;pumpPersona();});}}
function showPersona(row,item){
 if(row.dataset.stqqPersonaRequested==='1')return;
 row.dataset.stqqPersonaRequested='1';
 const label=row.querySelector('.stqq-label');if(!label)return;
 getPersona(item).then(name=>{if(!row.isConnected)return;if(name)label.textContent=name;else{label.textContent='User（未识别）';delete row.dataset.stqqPersonaRequested;}});
}
function groupList(list){
 if(!settings.home){restore(list);return;}
 const all=[...list.querySelectorAll(':scope > .recentChat')];
 const old=panels.get(list);
 const more=list.querySelector(':scope > .showMoreChats');
 const showAll=showAllLists.get(list)===true;
 const signature=JSON.stringify([showAll,all.map(x=>[identity(x),x.dataset.avatar,x.dataset.group,x.dataset.file,x.classList.contains('hidden'),nameOf(x),labelOf(x),countOf(x),x.querySelector('.chatDate')?.textContent,x.querySelector('.chatDate')?.title])]);
 if(old&&old.signature===signature&&old.items.every((x,i)=>x===all[i])&&old.wrapper.isConnected)return;
 restore(list);
 if(!all.length)return;
 const groups=new Map();
 for(const item of all){const key=identity(item);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
 const ordered=[...groups.entries()].map(([key,items])=>[key,items.sort((a,b)=>timeOf(b)-timeOf(a))]).sort((a,b)=>timeOf(b[1][0])-timeOf(a[1][0]));
 const wrapper=el('div','stqq-groups');
 function visualRow(item,label,allowDelete=true,totalCount=null){
  const row=el('div','stqq-card');row.tabIndex=0;row.setAttribute('role','button');
  row.addEventListener('keydown',e=>{if(e.target===row&&(e.key==='Enter'||e.key===' ')){e.preventDefault();row.click();}});
  row.append(renderAvatar(item));
  const text=el('span','stqq-label',label);
  const meta=el('span','stqq-meta');meta.append(el('span','stqq-date',item.querySelector('.chatDate')?.textContent.trim()||''));
  const lower=el('span','stqq-count-actions');
  const count=totalCount===null?countOf(item):String(totalCount);if(count)lower.append(el('span','stqq-count',(totalCount===null?'':'共 ')+count+' 楼'));
  const nativeDelete=item.querySelector('.deleteChat');
  if(allowDelete&&nativeDelete){
   const del=el('button','menu_button menu_button_icon stqq-delete');del.type='button';
   del.title='删除此聊天存档：'+(item.dataset.file||label);del.setAttribute('aria-label',del.title);
   del.append(el('i','fa-solid fa-trash fa-fw'));
   del.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();if(item.isConnected&&nativeDelete.isConnected)nativeDelete.click();});
   lower.append(del);
  }
  meta.append(lower);
  row.append(text,meta);return row;
 }
 for(const [key,items] of (showAll?ordered:ordered.slice(0,DEFAULT_VISIBLE_GROUPS))){
  const latest=items[0];
  if(items.length===1){const row=visualRow(latest,nameOf(latest));row.addEventListener('click',()=>latest.click());wrapper.append(row);continue;}
  const group=el('div','stqq-group'),head=visualRow(latest,nameOf(latest),false,items.reduce((sum,item)=>sum+(Number(countOf(item).replace(/[,，\s]/g,''))||0),0));
  const arrow=el('i','fa-solid fa-chevron-down stqq-arrow');head.append(arrow);
  const children=el('div','stqq-children'),personaRows=[];
  for(const [i,item] of items.entries()){const row=visualRow(item,'User…');personaRows.push([row,item]);row.title=item.dataset.file||'';row.addEventListener('click',()=>item.click());children.append(row);}
  function sync(){const open=expanded.get(key)===true;children.hidden=!open;head.setAttribute('aria-expanded',String(open));arrow.classList.toggle('stqq-rotated',open);if(open)queueMicrotask(()=>{if(children.isConnected&&!children.hidden)personaRows.forEach(([row,item])=>showPersona(row,item));});}
  head.addEventListener('click',()=>{expanded.set(key,!expanded.get(key));sync();});sync();group.append(head,children);wrapper.append(group);
 }
 if(ordered.length>DEFAULT_VISIBLE_GROUPS){
  const btn=el('button','menu_button menu_button_icon stqq-show-more');btn.type='button';
  btn.append(el('i','fa-solid '+(showAll?'fa-chevron-up':'fa-chevron-down')),el('span','',showAll?'收起':'展开更多'));
  btn.setAttribute('aria-expanded',String(showAll));
  btn.addEventListener('click',()=>{showAllLists.set(list,!showAll);schedule();});wrapper.append(btn);
 }
 list.insertBefore(wrapper,more||null);list.classList.add('stqq-grouped');panels.set(list,{wrapper,signature,items:all});
}
function scan(){frame=0;settingsPanel();document.querySelectorAll('#chat .welcomePanel .welcomeHeaderVersionDisplay').forEach(node=>{const match=node.textContent.match(/SillyTavern\s+v?\d+(?:\.\d+)+(?:-[\w.]+)?/i);if(match&&node.dataset.stqqVersion!==match[0])node.dataset.stqqVersion=match[0];});document.querySelectorAll('#chat .welcomePanel .recentChatList').forEach(groupList);}
function schedule(){if(!frame)frame=requestAnimationFrame(scan);}
function start(){if(observer)return;settings={...defaults,...context()?.extensionSettings?.[KEY]};apply();observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class'],characterData:true});schedule();}
export function onDisable(){observer?.disconnect();observer=null;if(frame)cancelAnimationFrame(frame);frame=0;document.documentElement.classList.remove('stqq-ext','stqq-home');document.querySelectorAll('.recentChatList.stqq-grouped').forEach(restore);document.getElementById('stqq-settings')?.remove();}
export function onEnable(){start();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
