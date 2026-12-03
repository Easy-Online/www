(function(){
  "use strict";
  const K={
    manifests:"easy.logistics.manifests.v1",
    bookings:"easy.logistics.bookings.v1",
    execution:"easy.logistics.execution.v1",
    settlements:"easy.logistics.settlements.v1"
  };
  const $=id=>document.getElementById(id);
  const parse=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k)||"null");return v??f}catch{return f}};
  const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;"}[c]));
  const uid=p=>p+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
  const now=()=>new Date().toISOString();
  const today=()=>new Date().toISOString().slice(0,10);
  function toast(m,bad){const n=document.createElement("div");n.textContent=m;n.style.cssText="position:fixed;right:18px;bottom:18px;z-index:10000;background:"+(bad?"#991b1b":"#0f172a")+";color:#fff;padding:12px 14px;border-radius:10px;font:600 13px system-ui;box-shadow:0 12px 30px rgba(0,0,0,.25)";document.body.appendChild(n);setTimeout(()=>n.remove(),2800)}
  function getData(){return{manifests:parse(K.manifests,[]),bookings:parse(K.bookings,[]),execution:parse(K.execution,{}),settlements:parse(K.settlements,[])}}
  function bookingById(id,b){return b.find(x=>String(x.id)===String(id))}
  function ensureManifestExecution(m,data){
    if(!data.execution[m.id]){
      data.execution[m.id]={
        manifestId:m.id,manifestNumber:m.number,startedAt:null,completedAt:null,
        stops:(m.bookingIds||[]).map((id,index)=>({id:uid("stop"),bookingId:id,sequence:index+1,status:"Pending",arrivedAt:null,completedAt:null,failureReason:"",exceptionNote:"",redeliveryDate:"",receivedBy:"",podReference:"",podPhotoReference:"",signatureReference:"",latitude:"",longitude:""}))
      };
      save(K.execution,data.execution);
    }
    return data.execution[m.id];
  }
  function isLate(b){
    if(!b?.deliveryDate||["Delivered","Cancelled"].includes(b.status))return false;
    const due=new Date(b.deliveryDate+"T23:59:59");return Date.now()>due.getTime();
  }
  function progress(exec){const all=exec.stops.length,done=exec.stops.filter(s=>["Delivered","Failed","Cancelled"].includes(s.status)).length;return{all,done,pct:all?Math.round(done/all*100):0}}
  function install(){
    const main=document.querySelector("main");if(!main||$("deliveryExecution"))return;
    const sec=document.createElement("section");sec.id="deliveryExecution";sec.className="mt-6 no-print";
    sec.innerHTML='<div class="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 mb-4"><div><div class="text-xs font-black tracking-widest uppercase text-blue-600">Delivery Execution</div><h2 class="text-2xl font-black mt-1">Route Progress & Exceptions</h2><p class="text-sm text-slate-600 mt-1">Manage each manifest stop, POD evidence, failed deliveries, re-delivery and driver reconciliation.</p></div><div><button id="btnRefreshExecution" class="btn btn-outline"><i class="fa-solid fa-rotate"></i> Refresh</button></div></div><div id="executionGrid" class="grid grid-cols-1 gap-4"></div>';
    main.appendChild(sec);$("btnRefreshExecution").onclick=render;render();
  }
  function render(){
    const d=getData(),g=$("executionGrid");if(!g)return;
    const active=d.manifests.filter(m=>m.status!=="Completed"||d.execution[m.id]);
    if(!active.length){g.innerHTML='<section class="card p-5 text-sm text-slate-500">Create a route manifest first. Delivery execution will appear here.</section>';return}
    g.innerHTML=active.map(m=>{
      const ex=ensureManifestExecution(m,d),p=progress(ex);
      const stops=ex.stops.map(s=>{
        const b=bookingById(s.bookingId,d.bookings),late=isLate(b);
        return '<div class="border rounded-xl p-3 '+(late?'border-red-300 bg-red-50':'')+'"><div class="flex flex-col md:flex-row md:items-start md:justify-between gap-2"><div><div class="flex flex-wrap gap-2 items-center"><span class="font-black">'+s.sequence+'. '+esc(b?.bookingNo||"Unknown booking")+'</span><span class="pill '+(s.status==="Delivered"?"s-delivered":s.status==="Failed"?"s-cancelled":s.status==="At Stop"?"s-out":"s-booked")+'">'+esc(s.status)+'</span>'+(late?'<span class="pill s-cancelled">LATE</span>':'')+'</div><div class="text-sm mt-1">'+esc(b?.customer||"")+'</div><div class="text-xs text-slate-500">'+esc(b?.deliveryAddress||"")+'</div></div><div class="flex flex-wrap gap-1"><button class="btn btn-outline" data-arrive="'+m.id+'|'+s.id+'"><i class="fa-solid fa-location-dot"></i> Arrive</button><button class="btn btn-success" data-deliver="'+m.id+'|'+s.id+'"><i class="fa-solid fa-check"></i> Deliver</button><button class="btn btn-danger" data-fail="'+m.id+'|'+s.id+'"><i class="fa-solid fa-triangle-exclamation"></i> Fail</button><button class="btn btn-outline" data-exception="'+m.id+'|'+s.id+'"><i class="fa-solid fa-circle-exclamation"></i> Exception</button></div></div>'+(s.failureReason?'<div class="mt-2 text-xs text-red-700"><strong>Failure:</strong> '+esc(s.failureReason)+(s.redeliveryDate?' • Re-delivery '+esc(s.redeliveryDate):'')+'</div>':'')+(s.exceptionNote?'<div class="mt-2 text-xs text-amber-700"><strong>Exception:</strong> '+esc(s.exceptionNote)+'</div>':'')+(s.receivedBy?'<div class="mt-2 text-xs text-green-700"><strong>POD:</strong> '+esc(s.receivedBy)+' • '+esc(s.podReference||"")+'</div>':'')+'</div>'
      }).join("");
      return '<section class="card p-4"><div class="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 mb-3"><div><div class="font-black mono">'+esc(m.number)+'</div><div class="text-sm text-slate-600">'+esc(m.driverName||"Unassigned")+' • '+esc(m.vehicleReg||"")+' • '+esc(m.origin||"")+' → '+esc(m.destination||"")+'</div></div><div class="text-right"><div class="font-black">'+p.pct+'%</div><div class="text-xs text-slate-500">'+p.done+' / '+p.all+' stops resolved</div></div></div><div class="h-2 bg-slate-100 rounded-full overflow-hidden mb-4"><div class="h-full bg-blue-600" style="width:'+p.pct+'%"></div></div><div class="grid gap-2">'+stops+'</div><div class="mt-4 flex flex-wrap gap-2"><button class="btn btn-outline" data-driver-cost="'+m.id+'"><i class="fa-solid fa-money-bill-transfer"></i> Driver Settlement</button><button class="btn btn-outline" data-route-report="'+m.id+'"><i class="fa-solid fa-file-lines"></i> Route Report</button></div></section>'
    }).join("");
    bind();
  }
  function locate(pair){const [mid,sid]=pair.split("|"),d=getData(),m=d.manifests.find(x=>x.id===mid);if(!m)return{};const ex=ensureManifestExecution(m,d),s=ex.stops.find(x=>x.id===sid),b=bookingById(s?.bookingId,d.bookings);return{d,m,ex,s,b}}
  function persistStop(ctx){save(K.execution,ctx.d.execution);save(K.bookings,ctx.d.bookings)}
  function arrive(pair){
    const c=locate(pair);if(!c.s)return;c.s.status="At Stop";c.s.arrivedAt=now();
    if(c.b&&c.b.status!=="Delivered")c.b.status="Out for Delivery";
    persistStop(c);render();toast("Arrival recorded.");
  }
  function deliver(pair){
    const c=locate(pair);if(!c.s)return;
    const receivedBy=prompt("Received by:",c.s.receivedBy||"");if(receivedBy===null)return;
    const pod=prompt("POD / delivery note reference:",c.s.podReference||"");if(pod===null)return;
    const sig=prompt("Signature reference (optional):",c.s.signatureReference||"");
    const photo=prompt("Photo reference / filename (optional):",c.s.podPhotoReference||"");
    c.s.status="Delivered";c.s.completedAt=now();c.s.receivedBy=receivedBy;c.s.podReference=pod;c.s.signatureReference=sig||"";c.s.podPhotoReference=photo||"";
    c.s.failureReason="";c.s.redeliveryDate="";
    if(c.b){c.b.status="Delivered";c.b.receivedBy=receivedBy;c.b.podDate=now().slice(0,16);c.b.podNote=[pod,sig?"Signature: "+sig:"",photo?"Photo: "+photo:""].filter(Boolean).join(" | ");c.b.paymentStatus=c.b.paymentStatus==="Unbilled"?"Ready to Bill":c.b.paymentStatus}
    const p=progress(c.ex);if(p.done===p.all){c.ex.completedAt=now();c.m.status="Completed";save(K.manifests,c.d.manifests)}
    persistStop(c);render();toast("Delivery completed and POD recorded.");
  }
  function fail(pair){
    const c=locate(pair);if(!c.s)return;
    const reason=prompt("Failure reason (e.g. recipient unavailable, refused, incorrect address, access issue):",c.s.failureReason||"");if(!reason)return;
    const redelivery=prompt("Re-delivery date (YYYY-MM-DD, optional):",c.s.redeliveryDate||"");
    c.s.status="Failed";c.s.failureReason=reason;c.s.completedAt=now();c.s.redeliveryDate=redelivery||"";
    if(c.b){c.b.status=redelivery?"Booked":"Out for Delivery";c.b.deliveryDate=redelivery||c.b.deliveryDate;c.b.podNote="Failed delivery: "+reason+(redelivery?" | Re-delivery: "+redelivery:"")}
    persistStop(c);render();toast("Failed delivery recorded.");
  }
  function exception(pair){
    const c=locate(pair);if(!c.s)return;
    const note=prompt("Exception / incident note:",c.s.exceptionNote||"");if(note===null)return;
    c.s.exceptionNote=note;
    if(c.b){c.b.history=c.b.history||[];c.b.history.unshift({ts:now(),note:"Delivery exception: "+note})}
    persistStop(c);render();toast("Exception recorded.");
  }
  function settlement(mid){
    const d=getData(),m=d.manifests.find(x=>x.id===mid);if(!m)return;
    const fuel=Number(prompt("Fuel / toll / route expense (R):","0")||0);
    const driver=Number(prompt("Driver fee / allowance (R):","0")||0);
    const other=Number(prompt("Other costs (R):","0")||0);
    const note=prompt("Settlement note:","")||"";
    const existing=d.settlements.find(x=>x.manifestId===mid);
    const rec={id:existing?.id||uid("set"),manifestId:mid,manifestNumber:m.number,driverName:m.driverName||"",vehicleReg:m.vehicleReg||"",fuel,driver,other,total:fuel+driver+other,note,status:"Pending Approval",updatedAt:now()};
    if(existing)Object.assign(existing,rec);else d.settlements.unshift(rec);
    save(K.settlements,d.settlements);render();toast("Driver settlement recorded: R"+rec.total.toFixed(2));
  }
  function report(mid){
    const d=getData(),m=d.manifests.find(x=>x.id===mid);if(!m)return;const ex=ensureManifestExecution(m,d),p=progress(ex);
    const rows=ex.stops.map(s=>{const b=bookingById(s.bookingId,d.bookings);return '<tr><td>'+s.sequence+'</td><td>'+esc(b?.bookingNo||"")+'</td><td>'+esc(b?.customer||"")+'</td><td>'+esc(s.status)+'</td><td>'+esc(s.receivedBy||s.failureReason||s.exceptionNote||"")+'</td><td>'+esc(s.completedAt||"")+'</td></tr>'}).join("");
    const set=d.settlements.find(x=>x.manifestId===mid);
    const w=window.open("","_blank");if(!w)return toast("Allow pop-ups to view route reports.",true);
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(m.number)+'</title><style>body{font-family:Arial,sans-serif;margin:30px;color:#111827}table{width:100%;border-collapse:collapse;margin-top:18px}th,td{border:1px solid #d1d5db;padding:8px;font-size:12px;text-align:left}th{background:#f3f4f6}.muted{color:#64748b}</style></head><body><h1>ROUTE EXECUTION REPORT</h1><div class="muted">'+esc(m.number)+' • '+esc(m.date)+' • '+esc(m.status)+'</div><p><strong>Driver:</strong> '+esc(m.driverName||"-")+'<br><strong>Vehicle:</strong> '+esc(m.vehicleReg||"-")+'<br><strong>Progress:</strong> '+p.done+'/'+p.all+' ('+p.pct+'%)</p><table><thead><tr><th>#</th><th>Booking</th><th>Customer</th><th>Outcome</th><th>POD / Exception</th><th>Completed</th></tr></thead><tbody>'+rows+'</tbody></table>'+(set?'<p><strong>Settlement:</strong> R'+Number(set.total||0).toFixed(2)+' • '+esc(set.status)+'</p>':'')+'</body></html>');w.document.close()
  }
  function bind(){
    document.querySelectorAll("[data-arrive]").forEach(b=>b.onclick=()=>arrive(b.dataset.arrive));
    document.querySelectorAll("[data-deliver]").forEach(b=>b.onclick=()=>deliver(b.dataset.deliver));
    document.querySelectorAll("[data-fail]").forEach(b=>b.onclick=()=>fail(b.dataset.fail));
    document.querySelectorAll("[data-exception]").forEach(b=>b.onclick=()=>exception(b.dataset.exception));
    document.querySelectorAll("[data-driver-cost]").forEach(b=>b.onclick=()=>settlement(b.dataset.driverCost));
    document.querySelectorAll("[data-route-report]").forEach(b=>b.onclick=()=>report(b.dataset.routeReport));
  }
  window.addEventListener("storage",e=>{if(Object.values(K).includes(e.key))render()});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install,{once:true});else install();
})();