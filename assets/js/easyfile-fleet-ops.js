(function(){
  "use strict";
  const KEYS={
    drivers:"easy.logistics.drivers.v1",
    vehicles:"easy.logistics.vehicles.v1",
    carriers:"easy.logistics.carriers.v1",
    hubs:"easy.logistics.hubs.v1",
    manifests:"easy.logistics.manifests.v1",
    bookings:"easy.logistics.bookings.v1"
  };
  const $=id=>document.getElementById(id);
  const parse=(k,f)=>{try{const v=JSON.parse(localStorage.getItem(k)||"null");return v??f}catch{return f}};
  const save=(k,v)=>localStorage.setItem(k,JSON.stringify(v));
  const esc=s=>String(s??"").replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;","\"":"&quot;","'":"&#039;"}[c]));
  const uid=p=>p+"-"+Date.now()+"-"+Math.random().toString(36).slice(2,7);
  const today=()=>new Date().toISOString().slice(0,10);
  function toast(m){const n=document.createElement("div");n.textContent=m;n.style.cssText="position:fixed;right:18px;bottom:18px;z-index:9999;background:#0f172a;color:white;padding:12px 14px;border-radius:10px;font:600 13px system-ui;box-shadow:0 12px 30px rgba(0,0,0,.25)";document.body.appendChild(n);setTimeout(()=>n.remove(),2600)}
  function stores(){return{drivers:parse(KEYS.drivers,[]),vehicles:parse(KEYS.vehicles,[]),carriers:parse(KEYS.carriers,[]),hubs:parse(KEYS.hubs,[]),manifests:parse(KEYS.manifests,[]),bookings:parse(KEYS.bookings,[])}}
  function card(title,body,action){return '<section class="card p-4"><div class="flex items-center justify-between gap-3 mb-3"><h3 class="font-black">'+title+'</h3>'+action+'</div>'+body+'</section>'}
  function setupUI(){
    const main=document.querySelector("main");if(!main||$("fleetOps"))return;
    const sec=document.createElement("section");sec.id="fleetOps";sec.className="mt-6 no-print";
    sec.innerHTML='<div class="flex flex-col lg:flex-row lg:items-end lg:justify-between gap-3 mb-4"><div><div class="text-xs font-black tracking-widest uppercase text-blue-600">Fleet & Distribution</div><h2 class="text-2xl font-black mt-1">Dispatch Operations</h2><p class="text-sm text-slate-600 mt-1">Reusable drivers, vehicles, carriers, hubs and route manifests for multi-stop distribution.</p></div><div class="flex flex-wrap gap-2"><button class="btn btn-outline" id="btnFleetSeed"><i class="fa-solid fa-wand-magic-sparkles"></i> Seed Fleet</button><button class="btn btn-primary" id="btnNewManifest"><i class="fa-solid fa-route"></i> New Manifest</button></div></div><div id="fleetGrid" class="grid grid-cols-1 xl:grid-cols-2 gap-4"></div>';
    main.appendChild(sec);render();bindStatic();
  }
  function render(){
    const s=stores(), g=$("fleetGrid");if(!g)return;
    const driverRows=s.drivers.map(x=>'<tr><td class="p-2 font-bold">'+esc(x.name)+'</td><td class="p-2">'+esc(x.phone||"")+'</td><td class="p-2">'+esc(x.licence||"")+'</td><td class="p-2">'+esc(x.status||"Available")+'</td><td class="p-2 text-right"><button data-del-driver="'+x.id+'" class="text-red-600"><i class="fa-solid fa-trash"></i></button></td></tr>').join("");
    const vehicleRows=s.vehicles.map(x=>'<tr><td class="p-2 font-bold">'+esc(x.registration)+'</td><td class="p-2">'+esc(x.type||"")+'</td><td class="p-2">'+esc(x.capacityKg||"")+' kg</td><td class="p-2">'+esc(x.status||"Available")+'</td><td class="p-2 text-right"><button data-del-vehicle="'+x.id+'" class="text-red-600"><i class="fa-solid fa-trash"></i></button></td></tr>').join("");
    const carrierRows=s.carriers.map(x=>'<tr><td class="p-2 font-bold">'+esc(x.name)+'</td><td class="p-2">'+esc(x.contact||"")+'</td><td class="p-2">'+esc(x.service||"")+'</td><td class="p-2 text-right"><button data-del-carrier="'+x.id+'" class="text-red-600"><i class="fa-solid fa-trash"></i></button></td></tr>').join("");
    const hubRows=s.hubs.map(x=>'<tr><td class="p-2 font-bold">'+esc(x.name)+'</td><td class="p-2">'+esc(x.address||"")+'</td><td class="p-2">'+esc(x.code||"")+'</td><td class="p-2 text-right"><button data-del-hub="'+x.id+'" class="text-red-600"><i class="fa-solid fa-trash"></i></button></td></tr>').join("");
    const manifestRows=s.manifests.map(m=>'<div class="border rounded-xl p-3 mb-3"><div class="flex justify-between gap-3"><div><div class="font-black mono">'+esc(m.number)+'</div><div class="text-xs text-slate-500">'+esc(m.date)+' • '+esc(m.status)+'</div></div><div class="text-right text-sm"><div>'+esc(m.driverName||"Unassigned")+'</div><div class="text-slate-500">'+esc(m.vehicleReg||"")+'</div></div></div><div class="mt-2 text-sm"><strong>Route:</strong> '+esc(m.origin||"-")+' → '+esc(m.destination||"-")+'</div><div class="mt-1 text-sm"><strong>Stops:</strong> '+(m.stops||[]).length+' • <strong>Bookings:</strong> '+(m.bookingIds||[]).length+'</div><div class="mt-3 flex flex-wrap gap-2"><button class="btn btn-outline" data-view-manifest="'+m.id+'"><i class="fa-solid fa-eye"></i> View</button><button class="btn btn-outline" data-start-manifest="'+m.id+'"><i class="fa-solid fa-play"></i> Start</button><button class="btn btn-outline" data-complete-manifest="'+m.id+'"><i class="fa-solid fa-check"></i> Complete</button><button class="btn btn-outline" data-print-manifest="'+m.id+'"><i class="fa-solid fa-print"></i> Dispatch Sheet</button></div></div>').join("");
    g.innerHTML=
      card("Drivers",'<div class="grid grid-cols-2 gap-2 mb-3"><input id="drvName" class="field" placeholder="Driver name"><input id="drvPhone" class="field" placeholder="Phone"><input id="drvLicence" class="field" placeholder="Licence / permit"><select id="drvStatus" class="field"><option>Available</option><option>Assigned</option><option>Off Duty</option></select></div><button id="btnAddDriver" class="btn btn-primary mb-3">Add Driver</button><div class="table-wrap"><table class="min-w-full text-sm"><tbody>'+driverRows+'</tbody></table></div>','')+
      card("Vehicles",'<div class="grid grid-cols-2 gap-2 mb-3"><input id="vehReg" class="field" placeholder="Registration"><input id="vehType" class="field" placeholder="Type / model"><input id="vehCap" class="field" type="number" min="0" placeholder="Capacity kg"><select id="vehStatus" class="field"><option>Available</option><option>Assigned</option><option>Maintenance</option></select></div><button id="btnAddVehicle" class="btn btn-primary mb-3">Add Vehicle</button><div class="table-wrap"><table class="min-w-full text-sm"><tbody>'+vehicleRows+'</tbody></table></div>','')+
      card("Carriers & Hubs",'<div class="grid grid-cols-1 md:grid-cols-2 gap-3"><div><div class="grid grid-cols-1 gap-2"><input id="carName" class="field" placeholder="Carrier name"><input id="carContact" class="field" placeholder="Contact"><input id="carService" class="field" placeholder="Service / lane"></div><button id="btnAddCarrier" class="btn btn-primary mt-2">Add Carrier</button><div class="table-wrap mt-3"><table class="min-w-full text-sm"><tbody>'+carrierRows+'</tbody></table></div></div><div><div class="grid grid-cols-1 gap-2"><input id="hubName" class="field" placeholder="Hub / depot"><input id="hubAddress" class="field" placeholder="Address"><input id="hubCode" class="field" placeholder="Code"></div><button id="btnAddHub" class="btn btn-primary mt-2">Add Hub</button><div class="table-wrap mt-3"><table class="min-w-full text-sm"><tbody>'+hubRows+'</tbody></table></div></div></div>','')+
      card("Route Manifests",manifestRows||'<div class="text-sm text-slate-500">No manifests yet.</div>','');
    bindDynamic();
  }
  function add(type,obj){
    const key=KEYS[type],arr=parse(key,[]);obj.id=uid(type.slice(0,3));arr.push(obj);save(key,arr);render()
  }
  function bindStatic(){
    $("btnFleetSeed").onclick=seed;$("btnNewManifest").onclick=newManifest;
  }
  function bindDynamic(){
    $("btnAddDriver")?.addEventListener("click",()=>{const name=$("drvName").value.trim();if(!name)return toast("Driver name is required.");add("drivers",{name,phone:$("drvPhone").value.trim(),licence:$("drvLicence").value.trim(),status:$("drvStatus").value})});
    $("btnAddVehicle")?.addEventListener("click",()=>{const r=$("vehReg").value.trim();if(!r)return toast("Vehicle registration is required.");add("vehicles",{registration:r,type:$("vehType").value.trim(),capacityKg:Number($("vehCap").value||0),status:$("vehStatus").value})});
    $("btnAddCarrier")?.addEventListener("click",()=>{const n=$("carName").value.trim();if(!n)return toast("Carrier name is required.");add("carriers",{name:n,contact:$("carContact").value.trim(),service:$("carService").value.trim()})});
    $("btnAddHub")?.addEventListener("click",()=>{const n=$("hubName").value.trim();if(!n)return toast("Hub name is required.");add("hubs",{name:n,address:$("hubAddress").value.trim(),code:$("hubCode").value.trim()})});
    document.querySelectorAll("[data-del-driver]").forEach(b=>b.onclick=()=>del("drivers",b.dataset.delDriver));
    document.querySelectorAll("[data-del-vehicle]").forEach(b=>b.onclick=()=>del("vehicles",b.dataset.delVehicle));
    document.querySelectorAll("[data-del-carrier]").forEach(b=>b.onclick=()=>del("carriers",b.dataset.delCarrier));
    document.querySelectorAll("[data-del-hub]").forEach(b=>b.onclick=()=>del("hubs",b.dataset.delHub));
    document.querySelectorAll("[data-view-manifest]").forEach(b=>b.onclick=()=>viewManifest(b.dataset.viewManifest));
    document.querySelectorAll("[data-start-manifest]").forEach(b=>b.onclick=()=>setManifestStatus(b.dataset.startManifest,"In Progress"));
    document.querySelectorAll("[data-complete-manifest]").forEach(b=>b.onclick=()=>setManifestStatus(b.dataset.completeManifest,"Completed"));
    document.querySelectorAll("[data-print-manifest]").forEach(b=>b.onclick=()=>printManifest(b.dataset.printManifest));
  }
  function del(type,id){save(KEYS[type],parse(KEYS[type],[]).filter(x=>x.id!==id));render()}
  function seed(){
    if(parse(KEYS.drivers,[]).length||parse(KEYS.vehicles,[]).length)return toast("Fleet data already exists.");
    save(KEYS.drivers,[{id:"drv-demo1",name:"Lerato Khumalo",phone:"+27 71 555 0188",licence:"EC1",status:"Available"},{id:"drv-demo2",name:"Thabo Nkosi",phone:"+27 82 555 0112",licence:"EC",status:"Available"}]);
    save(KEYS.vehicles,[{id:"veh-demo1",registration:"GP 45 XY ZN",type:"Panel Van",capacityKg:1200,status:"Available"},{id:"veh-demo2",registration:"CA 123-456",type:"8 Ton Truck",capacityKg:8000,status:"Available"}]);
    save(KEYS.carriers,[{id:"car-demo1",name:"Easy Local Fleet",contact:"+27 11 555 1000",service:"Gauteng last mile"},{id:"car-demo2",name:"Demo Transport",contact:"+27 51 555 2000",service:"National road freight"}]);
    save(KEYS.hubs,[{id:"hub-demo1",name:"Johannesburg North Hub",address:"Midrand, Gauteng",code:"JHB-N"},{id:"hub-demo2",name:"Bloemfontein Hub",address:"Bloemfontein, Free State",code:"BFN"}]);
    render();toast("Demo fleet data added.");
  }
  function newManifest(){
    const s=stores(),eligible=s.bookings.filter(b=>!["Delivered","Cancelled"].includes(b.status));
    const modal=document.createElement("div");modal.style.cssText="position:fixed;inset:0;z-index:10000;background:rgba(2,6,23,.68);display:grid;place-items:center;padding:16px";
    modal.innerHTML='<div class="bg-white rounded-2xl shadow-2xl w-full max-w-3xl max-h-screen overflow-y-auto p-5"><div class="flex justify-between items-start mb-4"><div><h3 class="text-xl font-black">New Route Manifest</h3><p class="text-xs text-slate-500">Assign a driver and vehicle, then select bookings for the route.</p></div><button data-close class="text-2xl">&times;</button></div><div class="grid grid-cols-1 md:grid-cols-2 gap-3"><input id="mfNumber" class="field mono" value="MAN-'+Date.now().toString().slice(-6)+'"><input id="mfDate" type="date" class="field" value="'+today()+'"><select id="mfDriver" class="field"><option value="">Select driver</option>'+s.drivers.map(x=>'<option value="'+x.id+'">'+esc(x.name)+'</option>').join("")+'</select><select id="mfVehicle" class="field"><option value="">Select vehicle</option>'+s.vehicles.map(x=>'<option value="'+x.id+'">'+esc(x.registration)+' — '+esc(x.type||"")+'</option>').join("")+'</select><input id="mfOrigin" class="field" placeholder="Origin / hub"><input id="mfDestination" class="field" placeholder="Destination / zone"></div><div class="mt-4"><div class="font-black mb-2">Bookings</div><div class="grid gap-2">'+(eligible.map(b=>'<label class="border rounded-lg p-3 flex gap-3 items-start"><input type="checkbox" data-booking="'+b.id+'"><span><strong>'+esc(b.bookingNo)+'</strong> — '+esc(b.customer)+'<br><span class="text-xs text-slate-500">'+esc(b.deliveryAddress||"")+'</span></span></label>').join("")||'<div class="text-sm text-slate-500">No open bookings available.</div>')+'</div></div><div class="mt-4"><label class="label">Stops / route notes</label><textarea id="mfStops" class="field" rows="4" placeholder="One stop per line, or route notes"></textarea></div><div class="flex justify-end gap-2 mt-5"><button class="btn btn-outline" data-close>Cancel</button><button class="btn btn-primary" id="mfSave">Create Manifest</button></div></div>';
    document.body.appendChild(modal);
    modal.querySelectorAll("[data-close]").forEach(x=>x.onclick=()=>modal.remove());
    modal.querySelector("#mfSave").onclick=()=>{
      const driver=s.drivers.find(x=>x.id===modal.querySelector("#mfDriver").value),vehicle=s.vehicles.find(x=>x.id===modal.querySelector("#mfVehicle").value);
      const ids=Array.from(modal.querySelectorAll("[data-booking]:checked")).map(x=>x.dataset.booking);
      if(!ids.length)return toast("Select at least one booking.");
      const manifests=parse(KEYS.manifests,[]);
      manifests.unshift({id:uid("man"),number:modal.querySelector("#mfNumber").value.trim(),date:modal.querySelector("#mfDate").value,status:"Planned",driverId:driver?.id||"",driverName:driver?.name||"",vehicleId:vehicle?.id||"",vehicleReg:vehicle?.registration||"",origin:modal.querySelector("#mfOrigin").value.trim(),destination:modal.querySelector("#mfDestination").value.trim(),bookingIds:ids,stops:modal.querySelector("#mfStops").value.split("\n").map(x=>x.trim()).filter(Boolean),createdAt:new Date().toISOString()});
      save(KEYS.manifests,manifests);modal.remove();render();toast("Manifest created.");
    };
  }
  function setManifestStatus(id,status){
    const arr=parse(KEYS.manifests,[]),m=arr.find(x=>x.id===id);if(!m)return;m.status=status;m.updatedAt=new Date().toISOString();save(KEYS.manifests,arr);
    if(status==="In Progress"){
      const b=parse(KEYS.bookings,[]);m.bookingIds.forEach(id=>{const x=b.find(z=>String(z.id)===String(id));if(x&&x.status==="Booked")x.status="In Transit"});save(KEYS.bookings,b)
    }
    render();toast("Manifest "+status.toLowerCase()+".");
  }
  function viewManifest(id){
    const s=stores(),m=s.manifests.find(x=>x.id===id);if(!m)return;
    const rows=m.bookingIds.map(id=>s.bookings.find(x=>String(x.id)===String(id))).filter(Boolean);
    const text=[m.number,m.date,m.status,m.driverName,m.vehicleReg,m.origin+" → "+m.destination,...rows.map(x=>x.bookingNo+" | "+x.customer+" | "+x.deliveryAddress)].join("\n");
    alert(text);
  }
  function printManifest(id){
    const s=stores(),m=s.manifests.find(x=>x.id===id);if(!m)return;
    const rows=m.bookingIds.map(id=>s.bookings.find(x=>String(x.id)===String(id))).filter(Boolean);
    const w=window.open("","_blank");if(!w)return toast("Allow pop-ups to print dispatch sheets.");
    w.document.write('<!doctype html><html><head><meta charset="utf-8"><title>'+esc(m.number)+'</title><style>body{font-family:Arial,sans-serif;margin:30px;color:#111827}h1{margin:0}.muted{color:#64748b}table{width:100%;border-collapse:collapse;margin-top:20px}th,td{border:1px solid #d1d5db;padding:8px;font-size:12px;text-align:left}th{background:#f3f4f6}</style></head><body><h1>DISPATCH MANIFEST</h1><div class="muted">'+esc(m.number)+' • '+esc(m.date)+' • '+esc(m.status)+'</div><p><strong>Driver:</strong> '+esc(m.driverName||"-")+'<br><strong>Vehicle:</strong> '+esc(m.vehicleReg||"-")+'<br><strong>Route:</strong> '+esc(m.origin||"-")+' → '+esc(m.destination||"-")+'</p><table><thead><tr><th>Booking</th><th>Customer</th><th>Delivery</th><th>Status</th></tr></thead><tbody>'+rows.map(x=>'<tr><td>'+esc(x.bookingNo)+'</td><td>'+esc(x.customer)+'</td><td>'+esc(x.deliveryAddress)+'</td><td>'+esc(x.status)+'</td></tr>').join("")+'</tbody></table><script>window.onload=function(){window.print()}<\/script></body></html>');w.document.close()
  }
  if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",setupUI,{once:true});else setupUI();
})();