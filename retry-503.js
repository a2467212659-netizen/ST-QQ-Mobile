const GENERATION_PATHS=[
 /^\/api\/backends\/(?:chat-completions|text-completions|kobold)\/generate$/,
 /^\/api\/novelai\/generate$/,
 /^\/api\/horde\/generate-text$/,
];
const DEFAULT_MAX_RETRIES=5, MAX_ALLOWED_RETRIES=10, BASE_DELAY_MS=2000, MAX_DELAY_MS=60000;
let maxRetries=DEFAULT_MAX_RETRIES;
let enabled=true, originalFetch=null, wrappedFetch=null, onStatus=()=>{};
let epoch=0;
function report(data){try{onStatus(data);}catch{} if(data.state==='retrying')console.info('[显示优化] 503 自动重试 '+data.attempt+'/'+data.maxRetries+'，等待 '+Math.ceil(data.delay/1000)+' 秒');}
function isReplayableBody(body){
 if(body==null||typeof body==='string'||body instanceof URLSearchParams||body instanceof Blob||body instanceof FormData||body instanceof ArrayBuffer)return true;
 return ArrayBuffer.isView(body);
}
function getUrl(input){
 try{return new URL(input instanceof Request?input.url:input instanceof URL?input.href:String(input),location.href);}catch{return null;}
}
function isTarget(input,init){
 const method=String(init?.method||(input instanceof Request?input.method:'GET')).toUpperCase();
 if(method!=='POST')return false;
 const url=getUrl(input);if(!url||url.origin!==location.origin)return false;
 const path=url.pathname.replace(/\/$/,'');
 return GENERATION_PATHS.some(re=>re.test(path)||re.test(path.slice(path.indexOf('/api/'))));
}
function retryAfterMs(response){
 const value=response.headers?.get?.('Retry-After');if(!value)return null;
 const seconds=Number(value);
 if(Number.isFinite(seconds)&&seconds>=0)return Math.min(MAX_DELAY_MS,seconds*1000);
 const date=Date.parse(value);
 return Number.isFinite(date)?Math.min(MAX_DELAY_MS,Math.max(0,date-Date.now())):null;
}
function wait(ms,signal){
 return new Promise((resolve,reject)=>{
  if(signal?.aborted){reject(new DOMException('The operation was aborted','AbortError'));return;}
  const id=setTimeout(done,ms);
  function cleanup(){clearTimeout(id);signal?.removeEventListener?.('abort',abort);}
  function done(){cleanup();resolve();}
  function abort(){cleanup();reject(new DOMException('The operation was aborted','AbortError'));}
  signal?.addEventListener?.('abort',abort,{once:true});
 });
}
function makeAttempt(input,init){
 if(input instanceof Request){
  const request=input.clone();
  return init===undefined?request:new Request(request,init);
 }
 return [input,init];
}
function getSignal(input,init){return init?.signal||(input instanceof Request?input.signal:null);}
function makeRetryable(input,init){
 if(input instanceof Request){
  if(input.bodyUsed)return false;
  if(init?.body!==undefined&&!isReplayableBody(init.body))return false;
  return true;
 }
 return isReplayableBody(init?.body);
}
function retryDelay(attempt,response){
 const serverDelay=retryAfterMs(response);
 if(serverDelay!==null)return serverDelay;
 const exponential=Math.min(MAX_DELAY_MS,BASE_DELAY_MS*(2**(attempt-1)));
 return Math.round(exponential*(0.9+Math.random()*0.2));
}
async function is503(response){
 if(response.status===503)return true;
 // Some reverse proxies translate upstream errors into a different HTTP failure code.
 // Inspect only failed responses, never successful streams.
 if(![500,502,504].includes(response.status))return false;
 try{
  const len=Number(response.headers?.get('content-length')||0);if(len>65536)return false;
  const clone=response.clone(),reader=clone.body?.getReader();if(!reader)return false;
  let size=0,raw='';const decoder=new TextDecoder();
  try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)return false;raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}finally{void reader.cancel().catch(()=>{});}
  const data=JSON.parse(raw),err=data?.error??data?.detail?.error;
  if(!err)return false;
  const msg=typeof err==='string'?err:String(err.message||'');
  return Number(err.status??err.status_code??err.code)===503||/^(?:503\b|service unavailable\b)/i.test(msg);
 }catch{return false;}
}
async function requestWithRetry(delegate,input,init){
 const call=(i,o)=>Reflect.apply(delegate,window,[i,o]);
 if(!enabled||!isTarget(input,init)||!makeRetryable(input,init))return call(input,init);
 const signal=getSignal(input,init),retryLimit=maxRetries,runEpoch=epoch;
 for(let attempt=1;attempt<=retryLimit+1;attempt++){
  if(signal?.aborted||!enabled||runEpoch!==epoch)throw new DOMException('The operation was aborted','AbortError');
  const args=makeAttempt(input,init);
  const response=Array.isArray(args)?await call(...args):await call(args);
  const retryable=await is503(response);
  if(!retryable){
   if(attempt>1)report({state:response.ok?'recovered':'failed',attempt:attempt-1,maxRetries:retryLimit,status:response.status});
   return response;
  }
  if(attempt>retryLimit||!enabled||runEpoch!==epoch){report({state:'failed',attempt:attempt-1,maxRetries:retryLimit,status:response.status});return response;}
  const delay=retryDelay(attempt,response);
  try{void response.body?.cancel()?.catch(()=>{});}catch{}
  report({state:'retrying',attempt,maxRetries:retryLimit,delay,status:503});
  try{await wait(delay,signal);}catch(error){report({state:'aborted',attempt,status:503});throw error;}
 }
}
export function ensure503Retry(){
 if(!enabled||window.fetch===wrappedFetch)return;
 const delegate=window.fetch;
 const wrapper=function(input,init){
  // A displaced wrapper only delegates; it must not retry a second time.
  if(wrapper!==wrappedFetch)return Reflect.apply(delegate,window,[input,init]);
  return requestWithRetry(delegate,input,init);
 };
 originalFetch=delegate;wrappedFetch=wrapper;window.fetch=wrapper;
}
export function start503Retry(value=true,callback=()=>{},retryCount=DEFAULT_MAX_RETRIES){
 if(enabled&&!value)epoch++;
 enabled=!!value;onStatus=callback;
 maxRetries=Math.max(1,Math.min(MAX_ALLOWED_RETRIES,Math.round(Number(retryCount)||DEFAULT_MAX_RETRIES)));
 ensure503Retry();
}
export function stop503Retry(){
 enabled=false;epoch++;onStatus=()=>{};
 if(window.fetch===wrappedFetch)window.fetch=originalFetch;
 wrappedFetch=null;originalFetch=null;
}
