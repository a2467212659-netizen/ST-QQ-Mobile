const KEY='stqqMobileUI';
let observer, frame=0;
const defaults={ext:true,home:true,words:true};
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
 for(const [key,label] of [['ext','完整显示扩展名称'],['home','QQ风格最近聊天'],['words','仅 content 标签正文字数统计']]){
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

// Count Unicode letters/numbers/marks in complete content blocks only.
// Cache by message object and exact current text, never alternate swipes.
const messageCounts=new WeakMap();
function contentCount(text){
 let count=0;
 for(const match of String(text??'').matchAll(/<content(?:\s[^>]*)?>([\s\S]*?)<\/content\s*>/gi)){
  const clean=match[1].replace(/<(think|status|summary|水印)(?:\s[^>]*)?>[\s\S]*?<\/\1\s*>/gi,'').replace(/<!--[\s\S]*?-->/g,'').replace(/<[^>]*>/g,'').replace(/&(?:#\d+|#x[\da-f]+|[a-z]+);/gi,entity=>{const t=document.createElement('textarea');t.innerHTML=entity;return t.value;});
  count+=(clean.match(/[\p{L}\p{N}\p{M}]/gu)||[]).length;
 }
 return count;
}
function messageCount(msg){
 if(!msg||typeof msg!=='object'||msg.is_user||msg.is_system||typeof msg.mes!=='string')return 0;
 const text=msg.mes, old=messageCounts.get(msg);
 if(old?.text===text)return old.count;
 const count=contentCount(text);messageCounts.set(msg,{text,count});return count;
}
function formatCount(n){return n.toLocaleString('zh-CN')+' 字';}
function fileSizeOf(item){return item.querySelector('.fileSize')?.textContent.trim()||'';}
function sizeBytes(text){
 const m=String(text).match(/^\s*([\d.,]+)\s*(B|Bytes?|[KMGT]i?B)\s*$/i);
 if(!m)return null;
 const n=Number(m[1].replace(/,/g,'')),unit=m[2].toUpperCase();
 const power=unit.startsWith('K')?1:unit.startsWith('M')?2:unit.startsWith('G')?3:unit.startsWith('T')?4:0;
 return Number.isFinite(n)?n*1024**power:null;
}
function fileSizeLabel(items){
 if(items.length===1)return fileSizeOf(items[0])||'大小未知';
 const sizes=items.map(x=>sizeBytes(fileSizeOf(x)));
 if(sizes.some(n=>n===null))return '总大小未知';
 let n=sizes.reduce((a,b)=>a+b,0),i=0;
 while(n>=1024&&i<4){n/=1024;i++;}
 return '约 '+Number(n.toFixed(2))+' '+['B','KB','MB','GB','TB'][i];
}
function setText(node,text){if(node.textContent!==text)node.textContent=text;}
// Keep the counter out of themed name containers. Anchor to the rendered name only when there is header space.
function alignWordBadge(row,header,block,badge){
 const name=header?.querySelector('.name_text');
 if(!name){badge.classList.remove('stqq-word-floating');badge.style.removeProperty('--stqq-word-left');badge.style.removeProperty('--stqq-word-top');return;}
 let rect=name.getBoundingClientRect();
 try{const range=document.createRange();range.selectNodeContents(name);const textRect=range.getBoundingClientRect();if(textRect.width>0&&textRect.height>0)rect=textRect;}catch{}
 const blockRect=block.getBoundingClientRect(),headerRect=header.getBoundingClientRect();
 const valid=rect.width>0&&rect.height>0&&blockRect.width>0;
 let special=false;
 for(let n=name;n&&n!==block;n=n.parentElement){const pos=getComputedStyle(n).position;if(pos==='absolute'||pos==='fixed'){special=true;break;}}
 const avatarRect=row.querySelector('.mesAvatarWrapper .avatar')?.getBoundingClientRect();
 const height=Math.max(12,parseFloat(getComputedStyle(badge).fontSize)*1.2||12);
 const availableBottom=special?Math.max(headerRect.bottom,avatarRect?.bottom||0):headerRect.bottom;
 const floating=valid&&rect.bottom+2+height<=availableBottom;
 badge.classList.toggle('stqq-word-floating',floating);
 if(floating&&badge.offsetParent){
  const parent=badge.offsetParent, pr=parent.getBoundingClientRect();
  const left=rect.left-pr.left-parent.clientLeft+parent.scrollLeft;
  const top=rect.bottom+2-pr.top-parent.clientTop+parent.scrollTop;
  badge.style.setProperty('--stqq-word-left',Math.round(left)+'px');
  badge.style.setProperty('--stqq-word-top',Math.round(top)+'px');
 }else{
  badge.classList.remove('stqq-word-floating');
  badge.style.setProperty('--stqq-word-left',Math.max(0,Math.round(valid?rect.left-blockRect.left:0))+'px');
  badge.style.removeProperty('--stqq-word-top');
 }
}
function scanWords(){
 const ctx=context(),chat=ctx?.chat,root=document.getElementById('chat');
 if(!settings.words||!root||!Array.isArray(chat)||ctx?.getCurrentChatId?.()==null||root.querySelector('.welcomePanel')){
  document.querySelectorAll('.stqq-message-words,#stqq-chat-words').forEach(n=>n.remove());return;
 }
 document.getElementById('stqq-chat-words')?.remove();
 for(const row of root.querySelectorAll('.mes[mesid]')){
  const msg=chat[Number(row.getAttribute('mesid'))], block=row.querySelector('.mes_block'),header=block?.querySelector('.ch_name');
  let badge=row.querySelector('.stqq-message-words');
  if(!block||!msg||msg.is_user||msg.is_system){badge?.remove();continue;}
  if(!badge)badge=el('span','stqq-message-words');
  if(badge.parentElement!==block){if(header?.parentElement===block)header.after(badge);else block.prepend(badge);}
  setText(badge,'正文 '+formatCount(messageCount(msg)));
  alignWordBadge(row,header,block,badge);
 }
}

function groupList(list){
 if(!settings.home){restore(list);return;}
 const all=[...list.querySelectorAll(':scope > .recentChat')];
 const old=panels.get(list);
 const more=list.querySelector(':scope > .showMoreChats');
 const showAll=showAllLists.get(list)===true;
 const signature=JSON.stringify([showAll,all.map(x=>[identity(x),x.dataset.avatar,x.dataset.group,x.dataset.file,x.classList.contains('hidden'),nameOf(x),labelOf(x),countOf(x),fileSizeOf(x),x.querySelector('.chatDate')?.textContent,x.querySelector('.chatDate')?.title])]);
 if(old&&old.signature===signature&&old.items.every((x,i)=>x===all[i])&&old.wrapper.isConnected)return;
 restore(list);
 if(!all.length)return;
 const groups=new Map();
 for(const item of all){const key=identity(item);if(!groups.has(key))groups.set(key,[]);groups.get(key).push(item);}
 const ordered=[...groups.entries()].map(([key,items])=>[key,items.sort((a,b)=>timeOf(b)-timeOf(a))]).sort((a,b)=>timeOf(b[1][0])-timeOf(a[1][0]));
 const wrapper=el('div','stqq-groups');
 function visualRow(item,label,allowDelete=true,totalCount=null,statItems=[item]){
  const row=el('div','stqq-card');row.tabIndex=0;row.setAttribute('role','button');
  row.addEventListener('keydown',e=>{if(e.target===row&&(e.key==='Enter'||e.key===' ')){e.preventDefault();row.click();}});
  row.append(renderAvatar(item));
  const text=el('span','stqq-label',label);
  const meta=el('span','stqq-meta');meta.append(el('span','stqq-date',item.querySelector('.chatDate')?.textContent.trim()||''));
  const lower=el('span','stqq-count-actions');
  const count=totalCount===null?countOf(item):String(totalCount);if(count)lower.append(el('span','stqq-count',(totalCount===null?'':'共 ')+count+' 楼'));
  const size=el('span','stqq-file-size',fileSizeLabel(statItems));lower.append(size);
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
  const group=el('div','stqq-group'),head=visualRow(latest,nameOf(latest),false,items.reduce((sum,item)=>sum+(Number(countOf(item).replace(/[,，\s]/g,''))||0),0),items);
  const arrow=el('i','fa-solid fa-chevron-down stqq-arrow');head.append(arrow);
  const children=el('div','stqq-children');
  for(const item of items){const row=visualRow(item,nameOf(item));row.title=item.dataset.file||'';row.addEventListener('click',()=>item.click());children.append(row);}
  function sync(){const open=expanded.get(key)===true;children.hidden=!open;head.setAttribute('aria-expanded',String(open));arrow.classList.toggle('stqq-rotated',open);}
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
function scan(){frame=0;settingsPanel();scanWords();document.querySelectorAll('#chat .welcomePanel .welcomeHeaderVersionDisplay').forEach(node=>{const match=node.textContent.match(/SillyTavern\s+v?\d+(?:\.\d+)+(?:-[\w.]+)?/i);if(match&&node.dataset.stqqVersion!==match[0])node.dataset.stqqVersion=match[0];});document.querySelectorAll('#chat .welcomePanel .recentChatList').forEach(groupList);}
function schedule(){if(!frame)frame=requestAnimationFrame(scan);}
function start(){if(observer)return;settings={...defaults,...context()?.extensionSettings?.[KEY]};apply();observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class'],characterData:true});window.addEventListener('resize',schedule);document.fonts?.ready?.then(()=>{if(observer)schedule();});schedule();}
export function onDisable(){window.removeEventListener('resize',schedule);observer?.disconnect();observer=null;if(frame)cancelAnimationFrame(frame);frame=0;document.documentElement.classList.remove('stqq-ext','stqq-home');document.querySelectorAll('.recentChatList.stqq-grouped').forEach(restore);document.getElementById('stqq-settings')?.remove();document.querySelectorAll('.stqq-message-words,#stqq-chat-words').forEach(n=>n.remove());}
export function onEnable(){start();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
