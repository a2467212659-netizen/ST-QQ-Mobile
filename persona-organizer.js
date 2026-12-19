// Filter the native persona list before pagination; never change persona bindings.
let api=null, original=null, wrapped=null, active=false, only=true, all=false, lastKey='', lastSignature='', timer=0, pending=false, dirty=false;
const ctx=()=>window.SillyTavern?.getContext?.();
function target(c){if(c?.groupId)return {type:'group',id:String(c.groupId),name:c.groups?.find(g=>String(g.id)===String(c.groupId))?.name||'当前群聊'};const ch=c?.characterId!=null?c.characters?.[c.characterId]:null;return ch?.avatar?{type:'character',id:String(ch.avatar),name:ch.name||'当前 Char'}:null;}
function bound(c,t){const p=c?.powerUserSettings;if(!t||!p?.persona_descriptions||!p?.personas)return null;return new Set(Object.entries(p.persona_descriptions).filter(([id,d])=>Object.hasOwn(p.personas,id)&&Array.isArray(d?.connections)&&d.connections.some(x=>x?.type===t.type&&String(x.id)===t.id)).map(([id])=>id));}
function current(){const c=ctx(),t=target(c),ids=bound(c,t);return {t,ids,key:t?t.type+':'+t.id:'',filter:active&&only&&!all&&ids!==null};}
function refresh(){if(!api)return;dirty=true;clearTimeout(timer);timer=setTimeout(async()=>{if(pending)return;pending=true;try{while(dirty){dirty=false;const jq=window.jQuery;try{const p=jq?.('#persona_pagination_container');if(p?.length&&p.data('pagination')&&p.pagination('getCurrentPageNum')>1)p.pagination('go',1);}catch{}await api.getUserAvatars(true);}}catch(e){console.warn('STQQ persona refresh',e);}finally{pending=false;}},100);}
export async function startPersonaOrganizer(value){active=true;only=!!value;all=false;lastSignature='';try{const mod=await import('../../../personas.js');if(!active)return;if(!mod.personasFilter||typeof mod.getUserAvatars!=='function')throw Error('Unsupported persona list API');api=mod;if(!wrapped){original=api.personasFilter.applyFilters;wrapped=function(data,...args){const result=original.call(this,data,...args);const s=current();return s.filter&&Array.isArray(result)?result.filter(id=>s.ids.has(id)):result;};api.personasFilter.applyFilters=wrapped;}syncPersonaOrganizer(only);}catch(e){console.warn('STQQ persona organizer unavailable',e);}}
export function syncPersonaOrganizer(value){
 if(!active||!api)return;
 if(only!==!!value){only=!!value;all=false;lastSignature='';}
 const s=current();if(s.key!==lastKey){lastKey=s.key;all=false;s.filter=active&&only&&s.ids!==null;lastSignature='';}
 const list=document.getElementById('user_avatar_block');if(!list)return;
 let bar=document.getElementById('stqq-persona-filter');
 if(!only){bar?.remove();if(lastSignature!=='off'){lastSignature='off';refresh();}return;}
 if(!bar){bar=document.createElement('div');bar.id='stqq-persona-filter';const label=document.createElement('span');const button=document.createElement('button');button.type='button';button.className='menu_button';button.addEventListener('click',()=>{all=!all;lastSignature='';syncPersonaOrganizer(only);});bar.append(label,button);list.before(bar);}
 const label=bar.firstElementChild,button=bar.lastElementChild;
 const message=!s.t?'未选择 Char · 显示全部人设':s.ids===null?'当前版本无法读取绑定 · 显示全部人设':s.t.name+' · 已绑定 '+s.ids.size+' 个人设'+(!all&&s.ids.size===0?'（暂无绑定）':'');
 const buttonText=all?'仅显示绑定':'查看全部';
 if(label.textContent!==message)label.textContent=message;
 if(button.textContent!==buttonText)button.textContent=buttonText;
 button.hidden=!s.t||s.ids===null;
 button.setAttribute('aria-pressed',String(all));
 const sig=JSON.stringify([s.key,all,s.ids?[...s.ids].sort():null]);
 if(sig!==lastSignature){lastSignature=sig;refresh();}
}
export function stopPersonaOrganizer(){active=false;clearTimeout(timer);dirty=false;document.getElementById('stqq-persona-filter')?.remove();if(api&&wrapped&&api.personasFilter.applyFilters===wrapped)api.personasFilter.applyFilters=original;wrapped=null;original=null;lastSignature='';if(api)refresh();}
