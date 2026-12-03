(function(){
  "use strict";
  const RQ="easy.logistics.requests.v1",BK="easy.logistics.bookings.v1";
  const $=id=>document.getElementById(id);
  const parse=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k)||"null");return v??f}catch{return f}};
  const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;"}[c]));
  const today=()=>new Date().toISOString().slice(0,10);
  const newNo=()=>{const d=new Date();return "LOG-"+d.getFullYear()+String(d.getMonth()+1).padStart(2,"0")+String(d.getDate()).padStart(2,"0")+"-"+String(Math.floor(1000+Math.random()*9000))};
  function toast(m){const n=document.createElement("div");n.textContent=m;n.style.cssText="position:fixed;right:18px;bottom:18px;z-index:10000;background:#0f172a;color:#fff;padding:12px 14px;border-radius:10px;font:600 13px system-ui;box-shadow:0 12px 30px rgba(0,0,0,.25)";document.body.appendChild(n);setTimeout(()=>n.remove(),2600)}
  function install(){
    const main=document.querySelector("main");if(!main||$("requestReview"))return;
    const sec=document.createElement("section");sec.id="requestReview";sec.className="mt-6 no-print";
    sec.innerHTML='<div class="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 mb-4"><div><div class="text-xs font-black tracking-widest uppercase text-blue-600">Customer Requests</div><h2 class="text-2xl font-black mt-1">Booking Request Queue</h2><p class="text-sm text-slate-600 mt-1">Review customer self-service requests and convert approved requests into logistics bookings.</p></div><div class="flex flex-wrap gap-2"><a class="btn btn-outline" href="easy-logistics-track.html"><i class="fa-solid fa-magnifying-glass-location"></i> Customer Tracking</a><a class="btn btn-outline" href="easy-logistics-driver.html"><i class="fa-solid fa-mobile-screen-button"></i> Driver Mobile</a></div></div><div id="requestGrid"></div>';
    main.appendChild(sec);render();
  }
  function render(){
    const arr=parse(RQ,[]),g=$("requestGrid");if(!g)return;
    const open=arr.filter(x=>x.status!=="Converted"&&x.status!=="Rejected");
    g.innerHTML=open.length?'<div class="grid grid-cols-1 xl:grid-cols-2 gap-3">'+open.map(r=>'<section class="card p-4"><div class="flex justify-between gap-3"><div><div class="font-black mono">'+esc(r.id)+'</div><div class="text-sm">'+esc(r.customer)+'</div><div class="text-xs text-slate-500">'+esc(r.createdAt||"")+'</div></div><span class="pill s-booked">'+esc(r.status||"New")+'</span></div><div class="text-sm mt-3"><strong>Service:</strong> '+esc(r.service||"-")+'<br><strong>Requested:</strong> '+esc(r.requestedDate||"-")+'<br><strong>Collect:</strong> '+esc(r.pickupAddress||"-")+'<br><strong>Deliver:</strong> '+esc(r.deliveryAddress||"-")+'<br><strong>Goods:</strong> '+esc(r.goods||"-")+'</div><div class="mt-3 flex gap-2"><button class="btn btn-primary" data-convert="'+r.id+'"><i class="fa-solid fa-arrow-right"></i> Convert to Booking</button><button class="btn btn-danger" data-reject="'+r.id+'">Reject</button></div></section>').join("")+'</div>':'<section class="card p-5 text-sm text-slate-500">No pending customer booking requests.</section>';
    document.querySelectorAll("[data-convert]").forEach(b=>b.onclick=()=>convert(b.dataset.convert));
    document.querySelectorAll("[data-reject]").forEach(b=>b.onclick=()=>reject(b.dataset.reject));
  }
  function convert(id){
    const reqs=parse(RQ,[]),r=reqs.find(x=>x.id===id);if(!r)return;
    const books=parse(BK,[]);
    const rec={id:String(Date.now()),bookingNo:newNo(),bookingDate:today(),service:r.service||"Courier",priority:"Normal",customer:r.customer||"",contact:r.contact||"",contactInfo:[r.phone,r.email].filter(Boolean).join(" / "),linkedDoc:r.id,trackingNo:"",customerRef:"",status:"Booked",pickupAddress:r.pickupAddress||"",pickupDate:r.requestedDate||today(),pickupWindow:"",deliveryAddress:r.deliveryAddress||"",deliveryDate:r.requestedDate||"",deliveryWindow:"",goods:r.goods||"",packages:1,weight:0,volume:0,declaredValue:0,handling:"Standard",instructions:r.notes||"",carrier:"",driver:"",driverPhone:"",vehicle:"",carrierCost:0,customerCharge:0,paymentStatus:"Unbilled",zone:"",receivedBy:"",podDate:"",podNote:"",createdAt:new Date().toISOString(),history:[{ts:new Date().toISOString(),note:"Created from customer request "+r.id}]};
    books.unshift(rec);save(BK,books);r.status="Converted";r.convertedAt=new Date().toISOString();r.bookingNo=rec.bookingNo;save(RQ,reqs);render();toast("Request converted to "+rec.bookingNo+".");
  }
  function reject(id){const reqs=parse(RQ,[]),r=reqs.find(x=>x.id===id);if(!r)return;r.status="Rejected";r.rejectedAt=new Date().toISOString();save(RQ,reqs);render();toast("Request rejected.");}
  window.addEventListener("storage",e=>{if(e.key===RQ)render()});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install,{once:true});else install();
})();