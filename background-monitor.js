const STORE='stqq-background-monitor-v1';
const HEARTBEAT_MS=15000, TOKEN_SAVE_MS=10000, GAP_WARN_MS=30000;
let enabled=false, context=null, callback=()=>{}, active=false, hiddenAt=0, hiddenDuringGeneration=false;
let lastTokenAt=0, hiddenTokens=0, heartbeatAt=0, timer=0, listeners=[], lastResult=null;
let state={level:'neutral',title:'监控已启动',detail:'等待酒馆生成事件。此功能监测后台状态，不会强制阻止浏览器休眠。',generating:false,hidden:false,hiddenSeconds:0,hiddenTokens:0,lastTokenAt:0};
function emit(level,title,detail,extra={}){state={...state,level,title,detail,...extra};callback({...state});}
function persist(){try{localStorage.setItem(STORE,JSON.stringify({active,hiddenAt,hiddenDuringGeneration,lastTokenAt,hiddenTokens,heartbeatAt,updatedAt:Date.now(),lastResult}));}catch{}}
function read(){try{return JSON.parse(localStorage.getItem(STORE)||'null');}catch{return null;}}
function listen(target,event,fn,options){target.addEventListener(event,fn,options);listeners.push(()=>target.removeEventListener(event,fn,options));}
function onEvent(name,fn){const event=context?.eventTypes?.[name];if(!event||!context?.eventSource?.on)return;context.eventSource.on(event,fn);listeners.push(()=>{if(context.eventSource.removeListener)context.eventSource.removeListener(event,fn);else context.eventSource.off?.(event,fn);});}
function onStart(){active=true;hiddenTokens=0;lastTokenAt=Date.now();lastResult=null;emit('working','正在监控生成','已检测到酒馆开始生成。切换后台后会记录页面是否仍收到流式数据。',{generating:true,lastTokenAt});persist();}
function onToken(){if(!active)return;lastTokenAt=Date.now();if(document.hidden)hiddenTokens++;state.lastTokenAt=lastTokenAt;state.hiddenTokens=hiddenTokens;if(Date.now()-(state.lastPersist||0)>TOKEN_SAVE_MS){state.lastPersist=Date.now();persist();}callback({...state});}
function onEnd(kind){if(!active)return;active=false;lastResult=kind;const title=kind==='stopped'?'生成已停止':'生成已结束';emit('success',title,'酒馆已发出生成结束事件。',{generating:false});persist();}
function onHidden(){hiddenAt=Date.now();hiddenDuringGeneration=active;heartbeatAt=Date.now();emit(active?'working':'neutral',active?'已切换后台 · 正在观察':'页面已切换后台',active?'正在记录后台期间是否仍收到 AI 流式数据。注意：浏览器可能暂停网页脚本。':'当前没有检测到生成任务。',{hidden:true,hiddenSeconds:0,hiddenTokens});persist();}
function onVisible(source='页面恢复'){const now=Date.now();const duration=hiddenAt?Math.max(0,Math.round((now-hiddenAt)/1000)):0;const hadGeneration=hiddenDuringGeneration;const tokens=hiddenTokens;const gap=lastTokenAt?Math.max(0,Math.round((now-lastTokenAt)/1000)):null;hiddenAt=0;hiddenDuringGeneration=false;
 if(!hadGeneration){emit('neutral',source,'页面已恢复。切换后台期间没有记录到正在生成的任务。',{hidden:false,hiddenSeconds:duration});persist();return;}
 if(active&&tokens>0){emit('success','后台期间仍收到生成数据','离开页面 '+duration+' 秒；后台期间记录到 '+tokens+' 次流式数据。当前生成事件仍未结束。',{generating:true,hidden:false,hiddenSeconds:duration,hiddenTokens:tokens});}
 else if(active&&gap!==null&&gap>=GAP_WARN_MS){emit('warning','后台生成可能暂停','离开页面 '+duration+' 秒；最近一次收到生成数据距今约 '+gap+' 秒。可能是浏览器冻结、网络等待或模型暂时没有输出，不能仅凭此判断请求已中断。',{generating:true,hidden:false,hiddenSeconds:duration,hiddenTokens:tokens});}
 else if(active){emit('neutral','生成状态仍在监控','页面已恢复（'+source+'），当前生成事件尚未结束。后台期间没有足够证据判断请求是否持续运行。',{generating:true,hidden:false,hiddenSeconds:duration,hiddenTokens:tokens});}
 else{emit('warning','后台期间生成状态发生变化','离开页面 '+duration+' 秒。页面恢复时没有活动生成事件；请检查最新聊天消息，避免重复发送。',{generating:false,hidden:false,hiddenSeconds:duration,hiddenTokens:tokens});}
 persist();
}
function heartbeat(){const now=Date.now();const drift=heartbeatAt?now-heartbeatAt:0;heartbeatAt=now;if(document.hidden&&active&&drift>HEARTBEAT_MS*2){emit('warning','后台脚本执行间隔变长','检测到后台心跳间隔约 '+Math.round(drift/1000)+' 秒，浏览器可能正在节流或冻结网页。心跳只能检测，不能阻止系统冻结。',{generating:true,hidden:true});}persist();}
function onOffline(){emit('warning','网络已断开',active?'当前正在生成。网络恢复后请检查请求是否仍然有效，不要立即重复发送。':'网络已断开。',{generating:active,hidden:document.hidden});persist();}
function onOnline(){emit(active?'working':'neutral','网络已恢复',active?'网络已恢复，但不能保证先前的流式请求已自动续接。请观察生成状态。':'网络已恢复。',{generating:active,hidden:document.hidden});persist();}
function detach(){for(const fn of listeners.splice(0))try{fn();}catch{}if(timer)clearInterval(timer);timer=0;}
export function startBackgroundMonitor(value,ctx,onChange=()=>{}){
 stopBackgroundMonitor();enabled=!!value;context=ctx;callback=onChange;if(!enabled)return;
 const saved=read();if(saved&&saved.updatedAt&&Date.now()-saved.updatedAt<24*60*60*1000){
  active=!!saved.active;hiddenAt=Number(saved.hiddenAt)||0;hiddenDuringGeneration=!!saved.hiddenDuringGeneration;lastTokenAt=Number(saved.lastTokenAt)||0;hiddenTokens=Number(saved.hiddenTokens)||0;heartbeatAt=Number(saved.heartbeatAt)||0;lastResult=saved.lastResult||null;
  if(active){emit('warning','检测到上次页面可能在生成中退出','本次页面启动时发现上次记录仍处于生成状态。网页重载或被系统回收后，原请求不一定仍存在；请先检查聊天记录，勿直接重复发送。',{generating:true,hidden:false});}
 }
 onEvent('GENERATION_STARTED',onStart);onEvent('STREAM_TOKEN_RECEIVED',onToken);onEvent('GENERATION_ENDED',()=>onEnd('ended'));onEvent('GENERATION_STOPPED',()=>onEnd('stopped'));
 listen(document,'visibilitychange',()=>{if(document.hidden)onHidden();else onVisible('切回酒馆');});
 listen(window,'pagehide',()=>{if(document.hidden||hiddenAt===0)onHidden();persist();});
 listen(window,'pageshow',e=>{if(e.persisted||hiddenAt)onVisible('页面重新显示');});
 listen(window,'focus',()=>{if(!document.hidden&&hiddenAt)onVisible('窗口恢复焦点');});
 listen(window,'online',onOnline);listen(window,'offline',onOffline);
 timer=setInterval(heartbeat,HEARTBEAT_MS);
 heartbeatAt=Date.now();
 if(document.hidden)onHidden();else if(!active)emit('neutral','后台监控已就绪','开始生成后，切换后台再返回时会显示监测结果。此模块不使用静音音频或伪造媒体播放，也不承诺绕过 Android 后台限制。',{generating:false,hidden:false});
}
export function stopBackgroundMonitor(){detach();enabled=false;active=false;hiddenAt=0;hiddenDuringGeneration=false;callback=()=>{};context=null;}
