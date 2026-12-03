(function(){
  "use strict";
  const CONFIG=Object.assign({
    apiBase:"https://easyfile-referrals-prod-za.azurewebsites.net/api/easy-logistics",
    workspace:"default",
    timeoutMs:10000,
    operatorToken:"",
    enabled:true
  },window.EASYFILE_LOGISTICS_API_CONFIG||{});
  const QUEUE_KEY="easy.logistics.sync.queue.v1";
  const STATE_KEY="easy.logistics.sync.state.v1";
  const LOCAL={
    bookings:"easy.logistics.bookings.v1",
    manifests:"easy.logistics.manifests.v1",
    execution:"easy.logistics.execution.v1"
  };
  const parse=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k)||"null");return v??f}catch{return f}};
  const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
  const uid=()=>crypto?.randomUUID?.()||("sync-"+Date.now()+"-"+Math.random().toString(36).slice(2));
  function headers(extra){
    const h={"content-type":"application/json","x-easy-logistics-workspace":CONFIG.workspace,...extra};
    if(CONFIG.operatorToken)h["x-easy-logistics-operator-token"]=CONFIG.operatorToken;
    return h;
  }
  async function request(path,options={}){
    if(!CONFIG.enabled)throw new Error("api_disabled");
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),CONFIG.timeoutMs);
    try{
      const r=await fetch(CONFIG.apiBase.replace(/\/$/,"")+path,{...options,headers:headers(options.headers||{}),signal:controller.signal});
      const body=await r.json().catch(()=>({}));
      if(!r.ok){const e=new Error(body.error||("http_"+r.status));e.status=r.status;throw e}
      return body;
    }finally{clearTimeout(timer)}
  }
  function queue(op){
    const q=parse(QUEUE_KEY,[]);q.push({...op,id:op.id||uid(),queuedAt:new Date().toISOString(),attempts:Number(op.attempts||0)});save(QUEUE_KEY,q.slice(-500));
    setState({online:false,lastQueuedAt:new Date().toISOString()});
  }
  function setState(patch){save(STATE_KEY,{...parse(STATE_KEY,{}),...patch})}
  function online(){return navigator.onLine!==false}
  async function flush(){
    if(!online()||!CONFIG.operatorToken)return{ok:false,reason:!CONFIG.operatorToken?"operator_token_missing":"offline"};
    const q=parse(QUEUE_KEY,[]);if(!q.length)return{ok:true,flushed:0};
    const remain=[];let flushed=0;
    for(const item of q){
      try{
        await execute(item);flushed++;
      }catch(e){remain.push({...item,attempts:Number(item.attempts||0)+1,lastError:String(e.message||e),lastAttemptAt:new Date().toISOString()})}
    }
    save(QUEUE_KEY,remain);setState({online:true,lastSyncAt:new Date().toISOString(),pending:remain.length});
    return{ok:remain.length===0,flushed,pending:remain.length};
  }
  async function execute(item){
    if(item.type==="booking-upsert")return request("/bookings/"+encodeURIComponent(item.record.id),{method:"PUT",body:JSON.stringify({booking:item.record})});
    if(item.type==="manifest-upsert")return request("/manifests",{method:"POST",body:JSON.stringify({manifest:item.record})});
    if(item.type==="execution-upsert")return request("/manifests/"+encodeURIComponent(item.manifestId)+"/execution",{method:"PUT",body:JSON.stringify({execution:item.record})});
    throw new Error("unknown_sync_operation");
  }
  async function syncLocal(){
    const ops=[];
    parse(LOCAL.bookings,[]).forEach(record=>ops.push({type:"booking-upsert",record}));
    parse(LOCAL.manifests,[]).forEach(record=>ops.push({type:"manifest-upsert",record}));
    Object.entries(parse(LOCAL.execution,{})).forEach(([manifestId,record])=>ops.push({type:"execution-upsert",manifestId,record}));
    if(!CONFIG.operatorToken){ops.forEach(queue);return{ok:false,reason:"operator_token_missing",queued:ops.length}}
    let done=0;for(const op of ops){try{await execute(op);done++}catch(e){queue(op)}}setState({lastSyncAt:new Date().toISOString(),pending:parse(QUEUE_KEY,[]).length});
    return{ok:done===ops.length,synced:done,queued:ops.length-done};
  }
  async function pullBookings(){
    if(!CONFIG.operatorToken)throw new Error("operator_token_missing");
    const body=await request("/bookings",{method:"GET"});if(Array.isArray(body.bookings))save(LOCAL.bookings,body.bookings);return body.bookings||[];
  }
  async function createTrackingToken(bookingId){
    if(!CONFIG.operatorToken)throw new Error("operator_token_missing");
    return request("/bookings/"+encodeURIComponent(bookingId)+"/tracking-token",{method:"POST",body:"{}"});
  }
  async function publicTrack(token){
    const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),CONFIG.timeoutMs);
    try{
      const r=await fetch(CONFIG.apiBase.replace(/\/$/,"")+"/track/"+encodeURIComponent(token),{headers:{"accept":"application/json"},signal:controller.signal});
      const body=await r.json().catch(()=>({}));if(!r.ok)throw new Error(body.error||"tracking_not_found");return body.shipment;
    }finally{clearTimeout(timer)}
  }
  function onLocalChange(key,type){
    window.addEventListener("storage",e=>{if(e.key===key)setState({pending:true})});
    window.addEventListener("easyfile:logistics-changed",e=>{if(e.detail?.type===type)setState({pending:true})});
  }
  onLocalChange(LOCAL.bookings,"bookings");onLocalChange(LOCAL.manifests,"manifests");onLocalChange(LOCAL.execution,"execution");
  window.addEventListener("online",()=>flush().catch(()=>{}));
  window.EasyFileLogisticsSync=Object.freeze({config:CONFIG,request,queue,flush,syncLocal,pullBookings,createTrackingToken,publicTrack,state:()=>parse(STATE_KEY,{}),pending:()=>parse(QUEUE_KEY,[])});
})();