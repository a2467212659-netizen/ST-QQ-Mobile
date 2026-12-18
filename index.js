const KEY='stqqMobileUI';
let observer, frame=0;
const defaults={ext:true,home:true};
let settings={...defaults};
function context(){return window.SillyTavern?.getContext?.();}
function apply(){document.documentElement.classList.toggle('stqq-ext',settings.ext);document.documentElement.classList.toggle('stqq-home',settings.home);}
function scan(){frame=0;
 const host=document.querySelector('#extensions_settings2, #extensions_settings');
 if(host&&!document.getElementById('stqq-settings')){
  const panel=document.createElement('details');panel.id='stqq-settings';panel.className='inline-drawer';
  const title=document.createElement('summary');title.textContent='QQ风格主页与完整扩展列表';panel.append(title);
  for(const [key,label] of [['ext','完整显示扩展名称'],['home','QQ风格最近聊天']]){
   const row=document.createElement('label'),input=document.createElement('input');input.type='checkbox';input.checked=settings[key];row.append(input,document.createTextNode(label));panel.append(row);
   input.addEventListener('change',()=>{settings[key]=input.checked;apply();const ctx=context();if(ctx?.extensionSettings){ctx.extensionSettings[KEY]={...settings};ctx.saveSettingsDebounced?.();}});
  }
  host.append(panel);
 }
 for(const item of document.querySelectorAll('#chat .welcomePanel .recentChat')){
  const stats=item.querySelector('.chatStats');if(!stats||stats.querySelector('.stqq-more'))continue;
  const btn=document.createElement('button');btn.type='button';btn.className='menu_button stqq-more';btn.textContent='⋯';btn.title='展开完整消息及聊天操作';btn.setAttribute('aria-label',btn.title);btn.setAttribute('aria-expanded','false');
  btn.addEventListener('click',e=>{e.stopPropagation();const open=item.classList.toggle('stqq-open');btn.setAttribute('aria-expanded',String(open));});stats.append(btn);
 }
}
function schedule(){if(!frame)frame=requestAnimationFrame(scan);}
function start(){if(observer)return;settings={...defaults,...context()?.extensionSettings?.[KEY]};apply();observer=new MutationObserver(schedule);observer.observe(document.body,{childList:true,subtree:true});schedule();}
export function onDisable(){observer?.disconnect();observer=null;if(frame)cancelAnimationFrame(frame);frame=0;document.documentElement.classList.remove('stqq-ext','stqq-home');document.querySelectorAll('.stqq-more,#stqq-settings').forEach(x=>x.remove());document.querySelectorAll('.stqq-open').forEach(x=>x.classList.remove('stqq-open'));}
export function onEnable(){start();}
if(document.readyState==='loading')document.addEventListener('DOMContentLoaded',start,{once:true});else start();
