const GENERATION_PATHS=[
 /^\/api\/backends\/(?:chat-completions|text-completions|kobold)\/generate$/,
 /^\/api\/novelai\/generate$/,
 /^\/api\/horde\/generate-text$/,
];
const DEFAULT_MAX_RETRIES=5, MAX_ALLOWED_RETRIES=10, BASE_DELAY_MS=2000, MAX_DELAY_MS=60000;
let maxRetries=DEFAULT_MAX_RETRIES;
let enabled=true, installed=false, originalFetch=null, wrappedFetch=null, onStatus=()=>{};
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
 return GENERATION_PATHS.some(re=>re.test(url.pathname));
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
async function callFetch(args){return Array.isArray(args)?Reflect.apply(originalFetch,window,args):Reflect.apply(originalFetch,window,[args]);}
async function requestWithRetry(input,init){
 if(!enabled||!isTarget(input,init)||!makeRetryable(input,init))return Reflect.apply(originalFetch,window,[input,init]);
 const signal=getSignal(input,init);
 const retryLimit=maxRetries;
 for(let attempt=1;attempt<=retryLimit+1;attempt++){
  if(signal?.aborted)throw new DOMException('The operation was aborted','AbortError');
  const response=await callFetch(makeAttempt(input,init));
  if(response.status!==503){
   if(attempt>1)onStatus({state:'recovered',attempt:attempt-1,status:response.status});
   return response;
  }
  if(attempt>retryLimit){onStatus({state:'failed',attempt:retryLimit,status:503});return response;}
  const delay=retryDelay(attempt,response);
  try{await response.body?.cancel();}catch{}
  onStatus({state:'retrying',attempt,maxRetries:retryLimit,delay,status:503});
  try{await wait(delay,signal);}catch(error){onStatus({state:'aborted',attempt,status:503});throw error;}
 }
 throw new Error('503 retry loop ended unexpectedly');
}
export function start503Retry(value=true,callback=()=>{},retryCount=DEFAULT_MAX_RETRIES){
 enabled=!!value;onStatus=callback;
 maxRetries=Math.max(1,Math.min(MAX_ALLOWED_RETRIES,Math.round(Number(retryCount)||DEFAULT_MAX_RETRIES)));
 if(installed)return;
 originalFetch=window.fetch;
 wrappedFetch=function(input,init){return requestWithRetry(input,init);};
 window.fetch=wrappedFetch;installed=true;
}
export function stop503Retry(){
 enabled=false;onStatus=()=>{};
 if(installed&&window.fetch===wrappedFetch){window.fetch=originalFetch;installed=false;originalFetch=null;wrappedFetch=null;}
 // If another extension wrapped our fetch after installation, leave this now-disabled
 // wrapper in that chain so its delegate remains valid and can be re-enabled later.
}
