(function(){
  "use strict";
  const K={
    bookings:"easy.logistics.bookings.v1",
    manifests:"easy.logistics.manifests.v1",
    execution:"easy.logistics.execution.v1",
    settlements:"easy.logistics.settlements.v1",
    vehicles:"easy.logistics.vehicles.v1",
    drivers:"easy.logistics.drivers.v1",
    carriers:"easy.logistics.carriers.v1"
  };
  const $=id=>document.getElementById(id);
  const parse=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k)||"null");return v??f}catch{return f}};
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;"}[c]));
  const money=n=>new Intl.NumberFormat("en-ZA",{style:"currency",currency:"ZAR"}).format(Number(n||0));
  const pct=n=>(Number.isFinite(n)?n:0).toFixed(1)+"%";
  const dayMs=86400000;
  function daysAgo(n){return Date.now()-n*dayMs}
  function parseDate(v){const t=Date.parse(v||"");return Number.isFinite(t)?t:null}
  function inRange(ts,days){if(days===0)return true;const t=parseDate(ts);return t!==null&&t>=daysAgo(days)}
  function getData(){
    return{
      bookings:parse(K.bookings,[]),manifests:parse(K.manifests,[]),execution:parse(K.execution,{}),
      settlements:parse(K.settlements,[]),vehicles:parse(K.vehicles,[]),drivers:parse(K.drivers,[]),carriers:parse(K.carriers,[])
    };
  }
  function completedAtForBooking(b,d){
    for(const ex of Object.values(d.execution||{})){
      const s=(ex.stops||[]).find(x=>String(x.bookingId)===String(b.id)&&x.status==="Delivered");
      if(s?.completedAt)return s.completedAt;
    }
    return b.podDate||null;
  }
  function failedStops(d){
    return Object.values(d.execution||{}).flatMap(ex=>(ex.stops||[]).filter(s=>s.status==="Failed"));
  }
  function allStops(d){return Object.values(d.execution||{}).flatMap(ex=>ex.stops||[])}
  function deliveryStats(bookings,d){
    const delivered=bookings.filter(b=>b.status==="Delivered");
    let onTime=0,known=0;
    delivered.forEach(b=>{
      const due=parseDate(b.deliveryDate?b.deliveryDate+"T23:59:59":"");
      const done=parseDate(completedAtForBooking(b,d));
      if(due!==null&&done!==null){known++;if(done<=due)onTime++;}
    });
    return{delivered,onTime,known,otd:known?onTime/known*100:0};
  }
  function routeCostMap(d){
    const map={};d.settlements.forEach(s=>{map[s.manifestId]=Number(s.total||0)});return map;
  }
  function carrierScore(bookings,d){
    const groups={};
    bookings.forEach(b=>{
      const name=(b.carrier||"Unassigned").trim()||"Unassigned";
      groups[name]=groups[name]||{name,total:0,delivered:0,failed:0,revenue:0,cost:0,onTime:0,known:0};
      const g=groups[name];g.total++;g.revenue+=Number(b.customerCharge||0);g.cost+=Number(b.carrierCost||0);
      if(b.status==="Delivered"){g.delivered++;const due=parseDate(b.deliveryDate?b.deliveryDate+"T23:59:59":"");const done=parseDate(completedAtForBooking(b,d));if(due!==null&&done!==null){g.known++;if(done<=due)g.onTime++;}}
    });
    failedStops(d).forEach(s=>{const b=bookings.find(x=>String(x.id)===String(s.bookingId));const name=(b?.carrier||"Unassigned").trim()||"Unassigned";if(groups[name])groups[name].failed++;});
    return Object.values(groups).sort((a,b)=>b.total-a.total);
  }
  function driverScore(d,bookings){
    const out={};
    d.manifests.forEach(m=>{
      const name=(m.driverName||"Unassigned").trim()||"Unassigned";
      out[name]=out[name]||{name,routes:0,stops:0,delivered:0,failed:0,revenue:0,cost:0};
      const g=out[name];g.routes++;
      const ex=d.execution[m.id];const stops=ex?.stops||[];g.stops+=stops.length;g.delivered+=stops.filter(s=>s.status==="Delivered").length;g.failed+=stops.filter(s=>s.status==="Failed").length;
      (m.bookingIds||[]).forEach(id=>{const b=bookings.find(x=>String(x.id)===String(id));if(b)g.revenue+=Number(b.customerCharge||0)});
      const set=d.settlements.find(x=>x.manifestId===m.id);if(set)g.cost+=Number(set.total||0);
    });
    return Object.values(out).sort((a,b)=>b.routes-a.routes);
  }
  function vehicleUse(d,manifests){
    const days=new Set(manifests.map(m=>m.date).filter(Boolean)).size||1;
    return d.vehicles.map(v=>{
      const used=manifests.filter(m=>m.vehicleId===v.id||m.vehicleReg===v.registration).length;
      return{registration:v.registration,type:v.type||"",used,util:Math.min(100,used/days*100)};
    }).sort((a,b)=>b.used-a.used);
  }
  function openExceptions(d,bookings){
    const items=[];
    Object.values(d.execution||{}).forEach(ex=>(ex.stops||[]).forEach(s=>{
      if(!s.exceptionNote&&!s.failureReason)return;
      const b=bookings.find(x=>String(x.id)===String(s.bookingId));
      const anchor=s.completedAt||s.arrivedAt||ex.startedAt||new Date().toISOString();
      items.push({booking:b?.bookingNo||"Unknown",customer:b?.customer||"",status:s.status,note:s.exceptionNote||s.failureReason,age:Math.max(0,Math.floor((Date.now()-new Date(anchor).getTime())/dayMs)),redelivery:s.redeliveryDate||""});
    }));
    return items.sort((a,b)=>b.age-a.age);
  }
  function periodData(days,d){
    const bookings=d.bookings.filter(b=>inRange(b.bookingDate||b.createdAt,days));
    const manifests=d.manifests.filter(m=>inRange(m.date||m.createdAt,days));
    const settlements=d.settlements.filter(s=>inRange(s.updatedAt,days));
    return{bookings,manifests,settlements};
  }
  function install(){
    const main=document.querySelector("main");if(!main||$("logisticsControlTower"))return;
    const sec=document.createElement("section");sec.id="logisticsControlTower";sec.className="mt-6 no-print";
    sec.innerHTML='<div class="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 mb-4"><div><div class="text-xs font-black tracking-widest uppercase text-blue-600">Control Tower</div><h2 class="text-2xl font-black mt-1">Logistics Performance & Analytics</h2><p class="text-sm text-slate-600 mt-1">SLA, delivery, cost, margin, utilisation, exception ageing and operational scorecards.</p></div><div class="flex gap-2"><select id="ctPeriod" class="field"><option value="7">Last 7 days</option><option value="30" selected>Last 30 days</option><option value="90">Last 90 days</option><option value="0">All time</option></select><button id="ctRefresh" class="btn btn-outline"><i class="fa-solid fa-rotate"></i> Refresh</button></div></div><div id="ctBody"></div>';
    main.appendChild(sec);$("ctPeriod").onchange=render;$("ctRefresh").onclick=render;render();
  }
  function render(){
    const d=getData(),days=Number($("ctPeriod")?.value||30),p=periodData(days,d),b=p.bookings,m=p.manifests;
    const ds=deliveryStats(b,d),stops=allStops(d).filter(s=>{const bk=b.find(x=>String(x.id)===String(s.bookingId));return !!bk});
    const failed=stops.filter(s=>s.status==="Failed").length;
    const failureRate=stops.length?failed/stops.length*100:0;
    const revenue=b.reduce((a,x)=>a+Number(x.customerCharge||0),0);
    const carrierCost=b.reduce((a,x)=>a+Number(x.carrierCost||0),0);
    const routeCosts=p.settlements.reduce((a,x)=>a+Number(x.total||0),0);
    const totalCost=carrierCost+routeCosts;
    const margin=revenue-totalCost;
    const marginPct=revenue?margin/revenue*100:0;
    const deliveredCount=ds.delivered.length;
    const cpd=deliveredCount?totalCost/deliveredCount:0;
    const exceptions=openExceptions(d,b);
    const openEx=exceptions.filter(x=>x.status!=="Delivered");
    const avgExceptionAge=openEx.length?openEx.reduce((a,x)=>a+x.age,0)/openEx.length:0;
    const carriers=carrierScore(b,d).slice(0,8),drivers=driverScore(d,b).slice(0,8),vehicles=vehicleUse(d,m).slice(0,8);
    const active=m.filter(x=>x.status==="In Progress").length;
    const planned=m.filter(x=>x.status==="Planned").length;
    const cards=[
      ["On-time delivery",pct(ds.otd),ds.known?ds.onTime+" / "+ds.known+" measured deliveries":"No measured deliveries"],
      ["Delivered",String(deliveredCount),b.length+" bookings in period"],
      ["Failed delivery rate",pct(failureRate),failed+" failed stop(s)"],
      ["Open exceptions",String(openEx.length),avgExceptionAge.toFixed(1)+" day avg age"],
      ["Revenue",money(revenue),"Customer logistics charges"],
      ["Total logistics cost",money(totalCost),money(carrierCost)+" carrier + "+money(routeCosts)+" route"],
      ["Gross route margin",money(margin),pct(marginPct)+" margin"],
      ["Cost per delivery",money(cpd),deliveredCount+" delivered"],
      ["Active routes",String(active),planned+" planned"],
      ["Fleet utilisation",pct(vehicles.length?vehicles.reduce((a,x)=>a+x.util,0)/vehicles.length:0),vehicles.length+" vehicle(s) measured"]
    ];
    $("ctBody").innerHTML=
      '<div class="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-5">'+cards.map(x=>'<div class="card p-4"><div class="text-xs font-black text-slate-500 uppercase">'+esc(x[0])+'</div><div class="text-2xl font-black mt-2">'+esc(x[1])+'</div><div class="text-xs text-slate-500 mt-1">'+esc(x[2])+'</div></div>').join("")+'</div>'+
      '<div class="grid grid-cols-1 xl:grid-cols-2 gap-4">'+
      tableCard("Carrier performance",["Carrier","Bookings","Delivered","OTD","Failed","Margin"],carriers.map(x=>[x.name,x.total,x.delivered,x.known?pct(x.onTime/x.known*100):"—",x.failed,money(x.revenue-x.cost)]))+
      tableCard("Driver performance",["Driver","Routes","Stops","Delivered","Failed","Route margin"],drivers.map(x=>[x.name,x.routes,x.stops,x.delivered,x.failed,money(x.revenue-x.cost)]))+
      tableCard("Vehicle utilisation",["Vehicle","Type","Routes","Utilisation"],vehicles.map(x=>[x.registration,x.type,x.used,pct(x.util)]))+
      tableCard("Exception ageing",["Booking","Customer","Status","Age","Re-delivery","Issue"],exceptions.slice(0,12).map(x=>[x.booking,x.customer,x.status,x.age+"d",x.redelivery||"—",x.note]))+
      '</div>';
  }
  function tableCard(title,heads,rows){
    return '<section class="card p-4 overflow-hidden"><h3 class="font-black mb-3">'+esc(title)+'</h3><div class="table-wrap"><table class="min-w-full text-sm"><thead class="bg-slate-50"><tr>'+heads.map(h=>'<th class="p-2 text-left">'+esc(h)+'</th>').join("")+'</tr></thead><tbody>'+((rows.length?rows.map(r=>'<tr class="border-t">'+r.map(c=>'<td class="p-2">'+esc(c)+'</td>').join("")+'</tr>').join(""):'<tr><td colspan="'+heads.length+'" class="p-4 text-slate-500">No data for this period.</td></tr>'))+'</tbody></table></div></section>';
  }
  window.addEventListener("storage",e=>{if(Object.values(K).includes(e.key))render()});
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",install,{once:true});else install();
})();