import './theme-manager.js';
import {startPersonaOrganizer,syncPersonaOrganizer,stopPersonaOrganizer} from './persona-organizer.js';
import {openFontManager,startFontManager,stopFontManager} from './font-manager.js';
import {startBackgroundMonitor,stopBackgroundMonitor} from './background-monitor.js';
import {startMediaKeepAlive,stopMediaKeepAlive} from './background-media-keepalive.js';
import {start503Retry,stop503Retry,ensure503Retry} from './retry-503.js';

const KEY='stqqMobileUI';
let observer, frame=0;
const DEFAULT_MOTTO='世界无限，此爱不变';
const defaults={home:true,persona:true,globalWrap:true,backgroundMonitor:true,retry503:true,retry503Count:5,motto:DEFAULT_MOTTO};
let settings={...defaults};
const expanded=new Map();
const showAllLists=new WeakMap();
const DEFAULT_VISIBLE_GROUPS=5;
const panels=new WeakMap();
let backgroundStatus={level:'neutral',title:'后台监控正在初始化',detail:'监控仅用于观察状态，不能阻止浏览器或系统冻结。',generating:false};
function paintStatus(box,data){
 if(!box)return;
 const level=data.level||'neutral', title=data.title||'状态未知';
 const text=({success:'●',working:'●',warning:'●',neutral:'○'})[level]||'○';
 box.dataset.level=level;
 box.textContent=text+' '+title;
 box.title=data.detail||title;
 box.setAttribute('aria-label',title+(data.detail?'：'+data.detail:''));
}
function renderBackgroundStatus(data=backgroundStatus){
 backgroundStatus=data;
 paintStatus(document.getElementById('stqq-bg-status'),settings.backgroundMonitor===false?{level:'neutral',title:'监控已关闭'}:data);
}
let retry503Status={state:'idle'};
function render503RetryStatus(data=retry503Status){
 retry503Status=data;if(data.state==='retrying')window.toastr?.info('503 自动重试 '+data.attempt+'/'+data.maxRetries+'，等待 '+Math.ceil(data.delay/1000)+' 秒。','显示优化',{timeOut:1800});const box=document.getElementById('stqq-503-status');if(!box)return;
 const limit=Number(settings.retry503Count)||5;
 const messages={
  retrying:'检测到 503，正在进行第 '+data.attempt+'/'+data.maxRetries+' 次重试，等待 '+Math.ceil(data.delay/1000)+' 秒。',
  recovered:'503 重试成功，服务器已恢复响应。',
  failed:'重试结束（HTTP '+(data.status||503)+'），已将错误交还酒馆处理。',
  aborted:'重试等待已取消。',
  idle:'仅对文本生成请求生效：最多重试 '+limit+' 次，采用递增间隔并遵循 Retry-After。',
  disabled:'503 自动重试已关闭。'
 };
 box.dataset.level=data.state==='retrying'?'warning':data.state==='recovered'?'success':data.state==='failed'||data.state==='aborted'?'warning':'neutral';
 box.textContent=messages[data.state]||messages.idle;
}
let mediaKeepAliveStatus={level:'neutral',title:'尚未启动媒体保活',detail:'需在开始生成前手动点击启动；浏览器会显示媒体播放状态。'};
function renderMediaKeepAliveStatus(data=mediaKeepAliveStatus){
 mediaKeepAliveStatus=data;
 paintStatus(document.getElementById('stqq-bg-media-status'),data);
 const start=document.getElementById('stqq-bg-media-start'),stop=document.getElementById('stqq-bg-media-stop');
 if(start)start.disabled=!!data.active;
 if(stop)stop.disabled=!data.active;
}
function context(){return window.SillyTavern?.getContext?.();}
function apply(){document.documentElement.classList.toggle('stqq-ext',settings.globalWrap);document.documentElement.classList.toggle('stqq-home',settings.home);document.documentElement.classList.toggle('stqq-global-wrap',settings.globalWrap);document.documentElement.classList.toggle('stqq-regex-wrap',settings.globalWrap);document.documentElement.classList.toggle('stqq-world-wrap',settings.globalWrap);if(!(settings.globalWrap))clearWorldTitles();}
function el(tag,cls,text){const n=document.createElement(tag);if(cls)n.className=cls;if(text!==undefined)n.textContent=text;return n;}
function settingsPanel(){
 const host=document.querySelector('#extensions_settings2, #extensions_settings');
 if(!host||document.getElementById('stqq-settings'))return;
 const panel=el('div','inline-drawer');panel.id='stqq-settings';
 const toggle=el('div','inline-drawer-toggle inline-drawer-header');
 toggle.append(el('b','','显示优化'),el('div','inline-drawer-icon fa-solid fa-circle-chevron-down down'));
 const body=el('div','inline-drawer-content');body.style.display='none';
 function persist(){const c=context();if(c?.extensionSettings){c.extensionSettings[KEY]={...settings};c.saveSettingsDebounced?.();}}
 function group(title,description){
  const box=el('details','stqq-settings-group');
  const header=el('summary','stqq-settings-group-header');
  header.append(el('span','stqq-settings-group-title',title),el('i','fa-solid fa-chevron-down stqq-group-arrow'));
  header.lastElementChild.setAttribute('aria-hidden','true');
  const content=el('div','stqq-settings-group-content');
  if(description)content.append(el('small','stqq-settings-group-description',description));
  box.append(header,content);body.append(box);return content;
 }
 function checkbox(parent,key,label,onChange=()=>{}){
  const row=el('label','checkbox_label stqq-setting-checkbox'),input=el('input');
  input.type='checkbox';input.checked=settings[key]!==false;
  row.append(input,document.createTextNode(label));parent.append(row);
  input.addEventListener('change',()=>{settings[key]=input.checked;persist();onChange(input.checked);});
  return input;
 }
 const displayGroup=group('显示与整理','控制主页布局、名称换行和人设列表。');
 for(const [key,label] of [['globalWrap','全局名称自动换行'],['home','QQ 风格最近聊天'],['persona','User 人设整理（仅当前 Char 绑定）']]){
  checkbox(displayGroup,key,label,()=>{apply();schedule();});
 }
 const appearanceGroup=group('主题与外观','集中管理主题、背景、字体和主页文案。');
 const mottoRow=el('div','stqq-motto-row');
 const mottoLabel=el('label','','主页文案');mottoLabel.htmlFor='stqq-motto-input';
 const mottoInput=el('input','text_pole');mottoInput.id='stqq-motto-input';mottoInput.type='text';mottoInput.maxLength=120;mottoInput.placeholder='留空则不显示文案';mottoInput.value=typeof settings.motto==='string'?settings.motto:DEFAULT_MOTTO;
 const mottoReset=el('button','menu_button','恢复默认');mottoReset.type='button';
 function updateMotto(value){settings.motto=value.slice(0,120);persist();syncMotto();}
 mottoInput.addEventListener('input',()=>updateMotto(mottoInput.value));
 mottoReset.addEventListener('click',()=>{mottoInput.value=DEFAULT_MOTTO;updateMotto(DEFAULT_MOTTO);});
 mottoRow.append(mottoLabel,mottoInput,mottoReset);appearanceGroup.append(mottoRow);
 const actions=el('div','stqq-settings-actions');
 const theme=el('button','menu_button stqq-open-theme');theme.type='button';theme.append(el('i','fa-solid fa-palette'),el('span','stqq-open-theme-label','主题管理'));theme.addEventListener('click',openThemeManager);actions.append(theme);
 const fonts=el('button','menu_button stqq-open-theme');fonts.type='button';fonts.append(el('i','fa-solid fa-font'),el('span','stqq-open-theme-label','字体管理'));fonts.addEventListener('click',openFontManager);actions.append(fonts);
 for(const [kind,label,icon] of [['format','高级格式化设置','fa-sliders'],['background','背景设置','fa-image']]){
  const btn=el('button','menu_button stqq-open-theme');btn.type='button';btn.append(el('i','fa-solid '+icon),el('span','stqq-open-theme-label',label));
  btn.addEventListener('click',()=>openNativeDrawer(kind));actions.append(btn);
 }
 appearanceGroup.append(actions);
 appearanceGroup.append(el('small','stqq-theme-credit','内置美化管理助手 · 原作者 inkfoxxxx'));
 const protectionGroup=group('后台与生成保护','后台状态监控、本地媒体保活，以及生成服务 503 自动重试。');
 checkbox(protectionGroup,'backgroundMonitor','后台生成状态监控',value=>{startBackgroundMonitor(value,context(),renderBackgroundStatus);renderBackgroundStatus();});
 const bgStatus=el('div','stqq-bg-status');bgStatus.id='stqq-bg-status';bgStatus.setAttribute('role','status');protectionGroup.append(bgStatus);renderBackgroundStatus();
 checkbox(protectionGroup,'retry503','503 自动重试（文本生成请求）',value=>{start503Retry(value,render503RetryStatus,settings.retry503Count);render503RetryStatus({state:value?'idle':'disabled'});});
 const retryRow=el('div','stqq-503-count-row');
 const retryLabel=el('label','','最大重试次数');retryLabel.htmlFor='stqq-503-count';
 const retryInput=el('input','text_pole');retryInput.id='stqq-503-count';retryInput.type='number';retryInput.min='1';retryInput.max='10';retryInput.step='1';retryInput.inputMode='numeric';retryInput.value=String(Math.max(1,Math.min(10,Number(settings.retry503Count)||5)));
 retryInput.title='收到 503 后，最多重新发送的次数（不含首次请求），范围 1–10。';
 retryInput.addEventListener('change',()=>{const n=Math.max(1,Math.min(10,Math.round(Number(retryInput.value)||5)));settings.retry503Count=n;retryInput.value=String(n);persist();start503Retry(settings.retry503!==false,render503RetryStatus,n);render503RetryStatus({state:settings.retry503===false?'disabled':'idle'});});
 retryRow.append(retryLabel,retryInput);protectionGroup.append(retryRow);
 const retryStatus=el('small','stqq-503-status');retryStatus.id='stqq-503-status';protectionGroup.append(retryStatus);render503RetryStatus();
 const mediaBox=el('div','stqq-bg-media');
 mediaBox.append(el('strong','','本地媒体保活（实验功能）'));
 mediaBox.append(el('small','stqq-bg-media-note','通过静音隐藏视频尝试让 X 浏览器维持后台媒体播放。必须手动启动；可能出现系统媒体通知，并增加耗电。'));
 const mediaStatus=el('div','stqq-bg-media-status');mediaStatus.id='stqq-bg-media-status';mediaStatus.setAttribute('role','status');mediaBox.append(mediaStatus);
 const mediaActions=el('div','stqq-bg-media-actions');
 const mediaStart=el('button','menu_button','启动后台保活');mediaStart.id='stqq-bg-media-start';mediaStart.type='button';
 const mediaStop=el('button','menu_button','停止保活');mediaStop.id='stqq-bg-media-stop';mediaStop.type='button';mediaStop.disabled=true;
 mediaStart.addEventListener('click',async()=>{mediaStart.disabled=true;await startMediaKeepAlive(renderMediaKeepAliveStatus);});
 mediaStop.addEventListener('click',()=>{stopMediaKeepAlive(renderMediaKeepAliveStatus);});
 mediaActions.append(mediaStart,mediaStop);mediaBox.append(mediaActions);
 mediaBox.append(el('small','stqq-bg-media-note','请先在 X 浏览器的酒馆网站设置中开启「允许后台播放」。此方法只能降低浏览器进程被回收的概率，不能保证网页 JS 不被冻结，也不能保证 AI 请求一定持续。页面刷新后需要重新手动启动。'));
 protectionGroup.append(mediaBox);renderMediaKeepAliveStatus();
 panel.append(toggle,body);host.append(panel);renderBackgroundStatus();renderMediaKeepAliveStatus();render503RetryStatus();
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
function openThemeManager(){
 const shell=document.getElementById('stqq-theme-dialog'),panel=document.getElementById('theme-manager-panel');
 if(!shell||!panel){window.toastr?.warning('主题管理尚未初始化，请刷新后重试。');return;}
 shell.dispatchEvent(new Event('stqq-open-theme'));
 const content=panel.querySelector('#theme-manager-content');
 if(content&&(content.style.maxHeight==='0px'||getComputedStyle(content).display==='none'))panel.querySelector('#theme-manager-header')?.click();
}
function nativeDrawer(kind){
 if(kind==='format')return [document.querySelector('#advanced-formatting-button > .drawer-toggle'),document.getElementById('AdvancedFormatting')];
 if(kind==='background')return [document.getElementById('backgrounds-drawer-toggle')||document.querySelector('#logo_block .drawer-toggle'),document.getElementById('Backgrounds')];
 return [document.querySelector('#extensions-settings-button > .drawer-toggle'),document.getElementById('rm_extensions_block')];
}
function openNativeDrawer(kind){
 const [toggle,panel]=nativeDrawer(kind);
 if(!toggle||!panel){window.toastr?.warning('当前酒馆版本未找到对应设置面板。');return;}
 if(!panel.classList.contains('openDrawer'))toggle.click();
}
function syncBackgroundEntry(){
 if(!document.getElementById('stqq-settings'))return;
 for(const [kind,id] of [['format','stqq-format-back'],['background','stqq-bg-back']]){
  const [toggle,panel]=nativeDrawer(kind);
  if(!toggle||!panel)continue;
  if(!toggle.classList.contains('stqq-native-entry-hidden'))toggle.classList.add('stqq-native-entry-hidden');
  if(document.getElementById(id))continue;
  const header=kind==='format'?panel.firstElementChild:panel.querySelector('.bg-header-row-1')||panel.querySelector('#bg-header-fixed');
  if(!header)continue;
  const back=el('button','menu_button menu_button_icon stqq-native-back');back.type='button';back.id=id;
  back.title='返回显示优化';back.setAttribute('aria-label',back.title);back.append(el('i','fa-solid fa-arrow-left'));
  back.addEventListener('click',()=>openNativeDrawer('extensions'));
  header.prepend(back);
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
  btn.addEventListener('click',()=>{showAllLists.set(list,!showAll);schedule('home');});wrapper.append(btn);
 }
 list.insertBefore(wrapper,more||null);list.classList.add('stqq-grouped');panels.set(list,{wrapper,signature,items:all});
}
function syncMotto(){const value=typeof settings.motto==='string'?settings.motto:DEFAULT_MOTTO;document.querySelectorAll('#chat .welcomePanel .welcomeHeaderVersionDisplay').forEach(node=>{if(node.dataset.stqqMotto!==value)node.dataset.stqqMotto=value;});}
function syncPersonaControls(){
 const controls=document.getElementById('persona_controls');
 if(!controls)return;
 const block=controls.querySelector('.persona_controls_buttons_block');
 const select=controls.querySelector('#persona-management-dropdown');
 if(!block||!select||!select.querySelector('#persona_lorebook_link'))return;
 if(!controls.classList.contains('stqq-compact-persona-controls'))controls.classList.add('stqq-compact-persona-controls');
 if(!block.querySelector('#stqq-persona-lore-link')){
  const link=el('button','menu_button fa-solid fa-link');link.id='stqq-persona-lore-link';link.type='button';
  link.title='绑定人设世界书';link.setAttribute('aria-label',link.title);
  link.addEventListener('click',e=>{e.preventDefault();e.stopPropagation();const option=select.querySelector('#persona_lorebook_link');if(!option)return;select.selectedIndex=option.index;select.dispatchEvent(new Event('change',{bubbles:true}));});
  const lore=block.querySelector('#persona_lore_button');if(lore)lore.after(link);else block.append(link);
 }
}
const WORLD_TITLE='#world_popup_entries_list textarea[name="comment"]';
const worldHeights=new Map(), worldDirty=new Set();
let worldResize=null,worldFrame=0;
function fitWorldTitle(n){
 if(!settings.globalWrap||!n.isConnected||!n.getClientRects().length||!n.clientWidth)return;
 if(!worldHeights.has(n))worldHeights.set(n,[n.style.getPropertyValue('height'),n.style.getPropertyPriority('height')]);
 n.style.setProperty('height','0px','important');
 const css=getComputedStyle(n),border=parseFloat(css.borderTopWidth||0)+parseFloat(css.borderBottomWidth||0);
 n.style.setProperty('height',Math.max(28,Math.ceil(n.scrollHeight+border))+'px','important');
}
function markWorld(n){
 if(!settings.globalWrap||!n?.isConnected)return;
 worldDirty.add(n);
 if(!worldFrame)worldFrame=requestAnimationFrame(()=>{
  worldFrame=0;const batch=[...worldDirty];worldDirty.clear();
  for(const el of batch)fitWorldTitle(el);
 });
}
function syncWorldTitles(){
 if(!settings.globalWrap)return;
 for(const n of worldHeights.keys())if(!n.isConnected){worldResize?.unobserve(n);worldHeights.delete(n);}
 if(!worldResize&&typeof ResizeObserver==='function'){
  const widths=new WeakMap();
  worldResize=new ResizeObserver(entries=>{for(const e of entries){const w=e.contentRect.width;if(widths.get(e.target)!==w){widths.set(e.target,w);markWorld(e.target);}}});
 }
 for(const n of document.querySelectorAll(WORLD_TITLE)){if(!worldHeights.has(n)){worldResize?.observe(n);markWorld(n);}}
}
function queueWorldTitles(){if(!settings.globalWrap)return;syncWorldTitles();for(const n of document.querySelectorAll(WORLD_TITLE))markWorld(n);}
function worldInput(e){if(e.target?.matches?.(WORLD_TITLE))markWorld(e.target);}
function clearWorldTitles(){if(worldFrame)cancelAnimationFrame(worldFrame);worldFrame=0;worldDirty.clear();worldResize?.disconnect();worldResize=null;for(const [n,[v,p]] of worldHeights){if(v)n.style.setProperty('height',v,p);else n.style.removeProperty('height');}worldHeights.clear();}
const jobs=new Set();
const regions={
 settings:'#extensions_settings,#extensions_settings2',
 world:'#world_popup_entries_list',
 persona:'#persona-management-block',
 background:'#theme-manager-panel,#Backgrounds,#backgrounds-drawer-toggle,#logo_block,#AdvancedFormatting,#advanced-formatting-button',
 home:'#chat .welcomePanel'
};
function scan(){
 frame=0;const work=new Set(jobs);jobs.clear();
 if(work.has('settings')){settingsPanel();syncBackgroundEntry();}
 if(work.has('world'))syncWorldTitles();
 if(work.has('persona')){syncPersonaControls();syncPersonaOrganizer(settings.persona);}
 if(work.has('background'))syncBackgroundEntry();
 if(work.has('home')){
  syncMotto();
  document.querySelectorAll('#chat .welcomePanel .welcomeHeaderVersionDisplay').forEach(node=>{const match=node.textContent.match(/SillyTavern\s+v?\d+(?:\.\d+)+(?:-[\w.]+)?/i);if(match&&node.dataset.stqqVersion!==match[0])node.dataset.stqqVersion=match[0];});
  document.querySelectorAll('#chat .welcomePanel .recentChatList').forEach(groupList);
 }
}
function schedule(...names){for(const name of names.length?names:Object.keys(regions))jobs.add(name);if(!frame)frame=requestAnimationFrame(scan);}
function onMutations(records){
 const hit=new Set();
 for(const record of records){
  const el=record.target.nodeType===1?record.target:record.target.parentElement;
  if(!el)continue;
  // Ignore streaming chat text, unless the welcome panel itself changes.
  if(el.closest('#chat')&&!el.closest('.welcomePanel')&&record.type!=='childList')continue;
  if(el.closest('.mes,.stqq-groups'))continue;
  for(const [name,selector] of Object.entries(regions)){
   if(el.closest(selector)){hit.add(name);continue;}
   if(record.type==='childList')for(const n of record.addedNodes){if(n.nodeType===1&&(n.matches(selector)||n.querySelector(selector))){hit.add(name);break;}}
  }
 }
 if(hit.size)schedule(...hit);
}
let eventCleanup=[];
function start(){
 if(observer)return;
 const saved=context()?.extensionSettings?.[KEY]||{};
 settings={...defaults,...saved};
 if(!Object.hasOwn(saved,'globalWrap')&&['ext','regexWrap','worldWrap'].some(k=>Object.hasOwn(saved,k)))settings.globalWrap=['ext','regexWrap','worldWrap'].some(k=>saved[k]??true);
 for(const k of ['words','ext','regexWrap','worldWrap'])delete settings[k];
 apply();
 document.addEventListener('input',worldInput);
 window.addEventListener('resize',queueWorldTitles);
 document.fonts?.addEventListener?.('loadingdone',queueWorldTitles);
 startFontManager();void startPersonaOrganizer(settings.persona);startBackgroundMonitor(settings.backgroundMonitor!==false,context(),renderBackgroundStatus);settings.retry503Count=Math.max(1,Math.min(10,Math.round(Number(settings.retry503Count)||5)));start503Retry(settings.retry503!==false,render503RetryStatus,settings.retry503Count);
 observer=new MutationObserver(onMutations);
 observer.observe(document.body,{childList:true,subtree:true,attributes:true,attributeFilter:['class'],characterData:true});
 const c=context();
 for(const name of ['GENERATION_STARTED','CHAT_COMPLETION_SETTINGS_READY']){
  const event=c?.eventTypes?.[name];if(!event||!c.eventSource?.on)continue;
  c.eventSource.on(event,ensure503Retry);eventCleanup.push(()=>{if(c.eventSource.removeListener)c.eventSource.removeListener(event,ensure503Retry);else c.eventSource.off?.(event,ensure503Retry);});
 }
 for(const name of ['CHAT_CHANGED','PERSONA_CHANGED','SETTINGS_UPDATED']){
  const event=c?.eventTypes?.[name];if(!event||!c.eventSource?.on)continue;
  const fn=()=>schedule('persona','home');c.eventSource.on(event,fn);
  eventCleanup.push(()=>{if(c.eventSource.removeListener)c.eventSource.removeListener(event,fn);else c.eventSource.off?.(event,fn);});
 }
 schedule();
}
export function onDisable(){const tm=document.getElementById('stqq-theme-dialog');if(tm?.open)tm.close();for(const fn of eventCleanup)fn();eventCleanup=[];jobs.clear();document.removeEventListener('input',worldInput);window.removeEventListener('resize',queueWorldTitles);document.fonts?.removeEventListener?.('loadingdone',queueWorldTitles);clearWorldTitles();document.getElementById('stqq-persona-lore-link')?.remove();document.getElementById('persona_controls')?.classList.remove('stqq-compact-persona-controls');stopPersonaOrganizer();stopFontManager();stopBackgroundMonitor();stopMediaKeepAlive(renderMediaKeepAliveStatus);stop503Retry();observer?.disconnect();observer=null;if(frame)cancelAnimationFrame(frame);frame=0;document.documentElement.classList.remove('stqq-ext','stqq-home','stqq-regex-wrap','stqq-world-wrap','stqq-global-wrap');document.querySelectorAll('.recentChatList.stqq-grouped').forEach(restore);document.getElementById('stqq-settings')?.remove();document.querySelectorAll('.stqq-bg-hidden').forEach(n=>n.classList.remove('stqq-bg-hidden'));document.querySelectorAll('.stqq-native-entry-hidden').forEach(n=>n.classList.remove('stqq-native-entry-hidden'));document.querySelectorAll('#stqq-native-bg,#stqq-bg-back,#stqq-format-back').forEach(n=>n.remove());document.querySelectorAll('.stqq-message-words,#stqq-chat-words,.stqq-theme-shortcut').forEach(n=>n.remove());}
export function onEnable(){start();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
