// Independent font library for ST-QQ-Mobile. No third-party source copied.
const KEY='stqqFontsV1', FAMILY='STQQ_Custom_Font';
const ctx=()=>window.SillyTavern?.getContext?.();
const state=()=>{const c=ctx();return c.extensionSettings[KEY]??={enabled:false,active:'',fonts:[],scope:'chat'};};
let face=null,epoch=0,dialog=null;
const el=(tag,text)=>{const n=document.createElement(tag);if(text!==undefined)n.textContent=text;return n;};
const notify=(s)=>window.toastr?.warning(s);
function save(){ctx()?.saveSettingsDebounced?.();}
function urlOf(value){const u=new URL(String(value).trim());if(u.protocol!=='https:'||u.username||u.password)throw Error('请输入 HTTPS 字体直链');return u.href;}
function clean(x){const name=String(x.name??'').trim().slice(0,100);if(!name)throw Error('请输入字体名称');return {id:crypto.randomUUID?.()||Date.now()+'-'+Math.random(),name,url:urlOf(x.url),tags:String(x.tags??'').slice(0,200)};}
export function clearFont(){epoch++;if(face)document.fonts.delete(face);face=null;document.documentElement.classList.remove('stqq-font-chat','stqq-font-global');dialog?.close();}
export async function applyFont(){const s=state(),seq=++epoch;const f=s.fonts.find(x=>x.id===s.active);if(!s.enabled||!f){if(face)document.fonts.delete(face);face=null;document.documentElement.classList.remove('stqq-font-chat','stqq-font-global');return;}
 try{const next=new FontFace(FAMILY,'url('+JSON.stringify(urlOf(f.url))+')');await next.load();if(seq!==epoch)return;if(face)document.fonts.delete(face);face=next;document.fonts.add(face);document.documentElement.classList.toggle('stqq-font-chat',s.scope!=='global');document.documentElement.classList.toggle('stqq-font-global',s.scope==='global');}catch(e){if(seq===epoch){if(face)document.fonts.delete(face);face=null;document.documentElement.classList.remove('stqq-font-chat','stqq-font-global');notify('字体加载失败，请检查直链、跨域权限及字体格式');}}
}
export function openFonts(){if(dialog?.isConnected)return;const s=state();const d=el('dialog');d.id='stqq-font-dialog';dialog=d;
 const button=(label,fn)=>{const b=el('button',label);b.type='button';b.className='menu_button';b.onclick=fn;return b;};
 const field=(placeholder)=>{const n=el('input');n.className='text_pole';n.placeholder=placeholder;return n;};
 const head=el('div');head.className='stqq-font-head';head.append(el('b','字体管理'),button('关闭',()=>d.close()));
 const body=el('div');body.className='stqq-font-body';
 const enabled=el('input');enabled.type='checkbox';enabled.checked=s.enabled;const label=el('label');label.className='checkbox_label';label.append(enabled,document.createTextNode('启用自定义字体'));enabled.onchange=()=>{s.enabled=enabled.checked;save();void applyFont();};
 const scope=el('select');scope.className='text_pole';for(const [v,t] of [['chat','仅聊天正文'],['global','全局文字（保留图标）']]){const o=el('option',t);o.value=v;scope.append(o);}scope.value=s.scope;scope.onchange=()=>{s.scope=scope.value;save();void applyFont();};
 const name=field('字体名称'),url=field('HTTPS 字体直链（woff2 / ttf 等）'),tags=field('标签（逗号分隔）'),search=field('搜索名称或标签');
 const preview=el('p','字体预览 · 山川湖海 ABC 123');preview.className='stqq-font-preview';
 const list=el('div');list.className='stqq-font-list';let editing='';
 function render(){list.replaceChildren();const q=search.value.toLowerCase();for(const f of s.fonts.filter(x=>(x.name+' '+x.tags).toLowerCase().includes(q))){const row=el('div');row.className='stqq-font-row';const title=el('span',f.name+(f.tags?' · '+f.tags:''));row.append(title,button(s.active===f.id?'已选中':'应用',()=>{s.active=f.id;s.enabled=true;enabled.checked=true;save();void applyFont();render();}),button('编辑',()=>{editing=f.id;name.value=f.name;url.value=f.url;tags.value=f.tags;}),button('删除',()=>{if(!confirm('删除字体 '+f.name+'？'))return;s.fonts=s.fonts.filter(x=>x.id!==f.id);if(s.active===f.id)s.active='';save();void applyFont();render();}));list.append(row);}if(!list.children.length)list.append(el('small','暂无匹配字体'));}
 search.oninput=render;
 const add=button('保存字体',()=>{try{const f=clean({name:name.value,url:url.value,tags:tags.value});if(editing&&s.fonts.some(x=>x.id===editing)){f.id=editing;s.fonts=s.fonts.map(x=>x.id===editing?f:x);}else s.fonts.push(f);editing='';name.value=url.value=tags.value='';save();void applyFont();render();}catch(e){notify(e.message);}});
 const input=el('input');input.type='file';input.accept='.json,application/json';input.hidden=true;input.onchange=async()=>{const f=input.files?.[0];input.value='';if(!f)return;try{if(f.size>1024*1024)throw Error('备份文件过大');const data=JSON.parse(await f.text());const rows=Array.isArray(data)?data:data.fonts;if(!Array.isArray(rows)||rows.length>500)throw Error('不支持的备份格式');const items=rows.map(clean);if(!confirm('追加 '+items.length+' 个字体？'))return;s.fonts.push(...items);save();render();}catch(e){notify(e.message);}};
 const transfer=el('div');transfer.className='stqq-font-head';transfer.append(button('导入 JSON',()=>input.click()),button('导出 JSON',()=>{const u=URL.createObjectURL(new Blob([JSON.stringify({fonts:s.fonts},null,2)],{type:'application/json'}));const a=el('a');a.href=u;a.download='stqq-fonts.json';a.click();setTimeout(()=>URL.revokeObjectURL(u),1000);}),button('恢复默认字体',()=>{s.enabled=false;s.active='';enabled.checked=false;save();void applyFont();render();}));
 body.append(label,scope,preview,name,url,tags,add,search,list,transfer,input,el('small','字体链接需允许跨域加载；仅保存链接和标签，不上传字体文件。'));
 d.append(head,body);document.body.append(d);d.addEventListener('close',()=>{d.remove();dialog=null;},{once:true});render();d.showModal();
}
