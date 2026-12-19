let videoEl=null,stream=null,callback=()=>{},active=false,mediaSnapshot=null,visibilityHandler=null,playHandler=null;
function notify(level,title,detail){callback({level,title,detail,active});}
function hasPlayingMedia(){
 try{return [...document.querySelectorAll('audio,video')].some(el=>el!==videoEl&&!el.paused&&!el.ended&&el.readyState>=2);}catch{return false;}
}
function restoreMediaSession(){
 try{
  if(!('mediaSession' in navigator)||!mediaSnapshot)return;
  const ms=navigator.mediaSession;
  if(ms.metadata===mediaSnapshot.ours)ms.metadata=mediaSnapshot.metadata||null;
  if(ms.playbackState==='playing'||ms.playbackState==='paused')ms.playbackState=mediaSnapshot.playbackState||'none';
 }catch{}
 mediaSnapshot=null;
}
function cleanup(){
 if(visibilityHandler)document.removeEventListener('visibilitychange',visibilityHandler);
 if(playHandler)document.removeEventListener('play',playHandler,true);
 visibilityHandler=null;playHandler=null;
 try{videoEl?.pause();}catch{}
 try{for(const track of stream?.getTracks?.()||[])track.stop();}catch{}
 try{if(videoEl){videoEl.srcObject=null;videoEl.remove();}}catch{}
 videoEl=null;stream=null;
 restoreMediaSession();
 active=false;
}
export async function startMediaKeepAlive(onChange=()=>{}){
 callback=onChange;
 if(active){notify('working','后台媒体保活已启动','隐藏视频正在播放。切换后台后，浏览器可能更愿意保留页面进程，但不能保证 JavaScript 不被系统冻结。');return true;}
 if(hasPlayingMedia()){notify('warning','未启动媒体保活','检测到页面已有音视频正在播放。为避免抢占原有媒体会话，请先暂停原媒体后再启动。');return false;}
 const canvas=document.createElement('canvas');
 if(typeof canvas.captureStream!=='function'){notify('warning','当前浏览器不支持媒体流','此浏览器内核没有 Canvas captureStream，无法使用这项保活方式。');return false;}
 canvas.width=16;canvas.height=16;
 const ctx=canvas.getContext('2d');
 if(!ctx){notify('warning','无法创建媒体画面','Canvas 初始化失败。');return false;}
 ctx.fillStyle='#000';ctx.fillRect(0,0,16,16);
 try{
  stream=canvas.captureStream(0.2);
  videoEl=document.createElement('video');
  videoEl.setAttribute('aria-hidden','true');
  videoEl.setAttribute('playsinline','');
  videoEl.setAttribute('webkit-playsinline','');
  videoEl.muted=true;videoEl.defaultMuted=true;videoEl.volume=0;
  videoEl.autoplay=true;videoEl.loop=true;videoEl.controls=false;
  videoEl.disablePictureInPicture=true;
  videoEl.style.cssText='position:fixed!important;left:-20px!important;top:-20px!important;width:2px!important;height:2px!important;opacity:0.01!important;pointer-events:none!important;z-index:-1!important;';
  videoEl.srcObject=stream;
  document.documentElement.appendChild(videoEl);
  // This call must remain inside the user's button click to satisfy media autoplay policy.
  await videoEl.play();
  if(videoEl.paused)throw new Error('video playback did not start');
  if('mediaSession' in navigator){try{
   const ms=navigator.mediaSession;
   mediaSnapshot={metadata:ms.metadata,playbackState:ms.playbackState,ours:null};
   if(typeof MediaMetadata==='function'){
    mediaSnapshot.ours=new MediaMetadata({title:'酒馆后台保护',artist:'显示优化',album:'静音后台媒体保活'});
    ms.metadata=mediaSnapshot.ours;
   }
   ms.playbackState='playing';
  }catch{mediaSnapshot=null;}}
  active=true;
  visibilityHandler=()=>{if(!active)return;if(document.hidden)notify('working','后台媒体保活正在运行','页面已切到后台。若 X 浏览器允许此站点后台播放，媒体流会尝试维持浏览器活动；网页 JavaScript 仍可能被 HyperOS 节流或冻结。');else notify('working','已返回酒馆','媒体保活仍处于播放状态。请结合「后台生成状态监控」判断后台期间是否实际收到 AI 数据。');};
  playHandler=e=>{if(e.target!==videoEl&&active){cleanup();notify('warning','媒体保活已让位','页面开始播放其他音视频，已自动停止后台保活以避免抢占媒体会话。');}};
  document.addEventListener('visibilitychange',visibilityHandler);
  document.addEventListener('play',playHandler,true);
  notify('success','后台媒体保活已启动','已启动静音隐藏视频并注册媒体会话。若通知栏出现「酒馆后台保护」，说明媒体播放已建立；这只能降低进程被回收的概率，不能保证 JS 持续执行。');
  return true;
 }catch(error){
  cleanup();
  notify('warning','媒体保活启动失败','浏览器未允许隐藏视频播放。请确认 X 浏览器该酒馆网站已开启「允许后台播放」，然后重新点击启动。');
  return false;
 }
}
export function stopMediaKeepAlive(onChange=callback){
 callback=onChange;
 if(!active&&!videoEl){notify('neutral','后台媒体保活未启动','当前没有运行媒体保活。');return;}
 cleanup();
 notify('neutral','后台媒体保活已停止','隐藏媒体流和媒体会话已释放。');
}
export function isMediaKeepAliveActive(){return active;}
