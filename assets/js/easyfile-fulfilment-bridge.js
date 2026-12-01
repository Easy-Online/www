(function(){
  "use strict";
  const HANDOFF_KEY="easy.fulfilment.handoff.v1";
  const ALLOC_KEY="easy.logistics.allocations.v1";
  const DISPATCH_KEY="easy.fulfilment.dispatch.v1";
  const INVENTORY_KEY="easy.inventory.v2";
  const MOVES_KEY="easy.inventory.moves.v1";
  const LOGISTICS_KEY="easy.logistics.bookings.v1";
  const INVOICE_DRAFT_KEY="easyinv:draft:v2";
  const page=(location.pathname.split("/").pop()||"index.html").toLowerCase();

  function parse(key,fallback){try{const v=JSON.parse(localStorage.getItem(key)||"null");return v??fallback}catch{return fallback}}
  function save(key,value){localStorage.setItem(key,JSON.stringify(value))}
  function el(id){return document.getElementById(id)}
  function val(id){return el(id)?.value||""}
  function notify(message,error){
    if(typeof window.toast==="function"){try{window.toast(message);return}catch(_){}}
    const n=document.createElement("div");
    n.textContent=message;n.style.cssText="position:fixed;right:18px;bottom:18px;z-index:10000;background:"+(error?"#991b1b":"#0f172a")+";color:#fff;padding:12px 14px;border-radius:10px;box-shadow:0 12px 30px rgba(0,0,0,.25);font:600 13px system-ui";
    document.body.appendChild(n);setTimeout(()=>n.remove(),3000);
  }
  function money(n){return Number(n||0)}
  function today(){return new Date().toISOString().slice(0,10)}
  function logisticsNo(){const d=new Date();return "LOG-"+d.getFullYear()+String(d.getMonth()+1).padStart(2,"0")+String(d.getDate()).padStart(2,"0")+"-"+String(Math.floor(1000+Math.random()*9000))}
  function invoiceNo(){return "INV-"+new Date().getFullYear()+"-"+String(Date.now()).slice(-6)}

  function salesOrderPayload(){
    const items=Array.from(document.querySelectorAll(".line-item")).map(tr=>({
      sku:tr.querySelector(".item-sku")?.value.trim()||"",
      desc:tr.querySelector(".item-desc")?.value.trim()||"",
      qty:Number(tr.querySelector(".item-qty")?.value||0),
      unit:tr.querySelector(".item-unit")?.value.trim()||"ea",
      price:Number(tr.querySelector(".item-price")?.value||0),
      disc:Number(tr.querySelector(".item-disc")?.value||0),
      vat:Number(tr.querySelector(".item-vat")?.value||15)
    })).filter(x=>x.sku||x.desc);
    return {
      id:"handoff-"+Date.now(),
      type:"sales-order-to-logistics",
      createdAt:new Date().toISOString(),
      consumed:false,
      fields:{
        orderNumber:val("orderNumber"),customerReference:val("customerReference"),customerCompany:val("customerCompany"),
        customerContact:val("customerContact"),customerEmail:val("customerEmail"),customerPhone:val("customerPhone"),
        billingAddress:val("billingAddress"),deliveryAddress:val("deliveryAddress"),deliveryMethod:val("deliveryMethod"),
        trackingNumber:val("trackingNumber"),orderDate:val("orderDate"),deliveryDate:val("deliveryDate"),
        orderStatus:val("orderStatus"),currency:val("currency"),shipping:Number(val("shipping")||0),notes:val("notes")
      },
      items
    };
  }

  function installSalesOrder(){
    const anchor=el("btnMarkConfirmed")?.parentElement||document.querySelector("header .flex.flex-wrap.gap-2");
    if(!anchor||el("btnCreateLogistics"))return;
    const b=document.createElement("button");
    b.id="btnCreateLogistics";b.type="button";b.className="btn btn-success";
    b.innerHTML='<i class="fa-solid fa-truck-fast"></i> Create Logistics Booking';
    b.addEventListener("click",()=>{
      const p=salesOrderPayload();
      if(!p.fields.orderNumber||!p.fields.customerCompany){notify("Add the sales order number and customer before creating logistics.",true);return}
      if(!p.fields.deliveryAddress){notify("Add a delivery address before creating logistics.",true);return}
      save(HANDOFF_KEY,p);
      location.href="easy-logistics.html?from=sales-order";
    });
    anchor.insertBefore(b,el("btnMarkConfirmed")?.nextSibling||null);
  }

  function prefillLogistics(){
    const p=parse(HANDOFF_KEY,null);
    if(!p||p.type!=="sales-order-to-logistics")return;
    const bookingNo=p.bookingNo||logisticsNo();
    const existing=parse(LOGISTICS_KEY,[]).find(x=>x.bookingNo===bookingNo);
    if(existing){
      if(!p.consumed){p.consumed=true;p.consumedAt=new Date().toISOString();save(HANDOFF_KEY,p);}
      return;
    }
    if(p.consumed||typeof window.openBooking!=="function")return;
    window.openBooking();
    const f=p.fields||{};
    const set=(id,v)=>{if(el(id)&&v!==undefined&&v!==null)el(id).value=v};
    set("bookingNo",bookingNo);set("bookingDate",today());
    set("service",f.deliveryMethod==="Courier"?"Courier":"Road Freight");
    set("customer",f.customerCompany);set("contact",f.customerContact);set("contactInfo",[f.customerPhone,f.customerEmail].filter(Boolean).join(" / "));
    set("linkedDoc",f.orderNumber);set("trackingNo",f.trackingNumber);set("customerRef",f.customerReference);
    set("status","Booked");set("deliveryAddress",f.deliveryAddress);set("deliveryDate",f.deliveryDate);
    set("goods",p.items.map(x=>(x.sku?x.sku+" ":"")+x.desc+" x"+x.qty).join("; ")||"Sales order fulfilment");
    set("packages",Math.max(1,p.items.reduce((a,x)=>a+Number(x.qty||0),0)));set("customerCharge",Number(f.shipping||0));set("paymentStatus","Unbilled");
    const allocations=parse(ALLOC_KEY,{});
    allocations[bookingNo]={sourceOrder:f.orderNumber,customer:f.customerCompany,items:p.items,source:p,createdAt:new Date().toISOString()};
    save(ALLOC_KEY,allocations);
    p.bookingNo=bookingNo;p.lastPresentedAt=new Date().toISOString();save(HANDOFF_KEY,p);
    notify("Sales order loaded into a new logistics booking. Review collection and transport details, then save.");
  }

  function allocationForBooking(b){
    const a=parse(ALLOC_KEY,{});
    return a[b?.bookingNo]||null;
  }
  function dispatched(){return parse(DISPATCH_KEY,{})}

  function dispatchStock(booking){
    const allocation=allocationForBooking(booking);
    if(!allocation||!Array.isArray(allocation.items)||!allocation.items.length){notify("No linked inventory allocation exists for this booking.",true);return}
    const state=dispatched();
    if(state[booking.bookingNo]){notify("Inventory was already dispatched for "+booking.bookingNo+".");return}
    const inv=parse(INVENTORY_KEY,[]);
    if(!Array.isArray(inv)){notify("Inventory data is invalid; dispatch was not applied.",true);return}
    const quantities=new Map();
    allocation.items.forEach(line=>{
      const sku=String(line.sku||"").trim().toUpperCase(),qty=Number(line.qty||0);
      if(sku&&Number.isFinite(qty)&&qty>0)quantities.set(sku,(quantities.get(sku)||0)+qty);
    });
    if(!quantities.size){notify("No SKU-based inventory lines to dispatch.",true);return}
    const shortages=[];
    quantities.forEach((qty,sku)=>{
      const item=inv.find(x=>String(x.sku||"").trim().toUpperCase()===sku);
      if(!item)shortages.push(sku+" (not found)");
      else if(Number(item.stock||0)<qty)shortages.push(sku+" (need "+qty+", have "+Number(item.stock||0)+")");
    });
    if(shortages.length){notify("Dispatch blocked: "+shortages.join(", "),true);return}
    const lines=Array.from(quantities,([sku,qty])=>({sku,qty}));
    lines.forEach(line=>{
      const item=inv.find(x=>String(x.sku||"").trim().toUpperCase()===line.sku);
      item.stock=Number(item.stock||0)-line.qty;
    });
    save(INVENTORY_KEY,inv);
    let moves=parse(MOVES_KEY,[]);
    lines.forEach(line=>moves.unshift({ts:new Date().toISOString(),sku:line.sku,type:"OUT",qty:line.qty,note:"Logistics dispatch "+booking.bookingNo+" / "+(allocation.sourceOrder||"")}));
    save(MOVES_KEY,moves.slice(0,100));
    state[booking.bookingNo]={at:new Date().toISOString(),sourceOrder:allocation.sourceOrder,items:lines};save(DISPATCH_KEY,state);
    notify("Inventory dispatched for "+booking.bookingNo+".");
    enhanceDetail(booking.id);
  }

  function createInvoice(booking){
    const allocation=allocationForBooking(booking);
    const source=allocation?.source||{};
    const f=source.fields||{};
    const sourceItems=Array.isArray(allocation?.items)?allocation.items:[];
    const lines=sourceItems.length?sourceItems.map(x=>({sku:x.sku||"",desc:x.desc||"",qty:Number(x.qty||1),rate:Number(x.price||0),disc:Number(x.disc||0),vat:Number(x.vat??15)}))
      :[{sku:"LOGISTICS",desc:"Logistics / distribution — "+booking.bookingNo,qty:1,rate:Number(booking.customerCharge||0),disc:0,vat:15}];
    const draft={
      meta:{invNumber:invoiceNo(),invRef:[booking.bookingNo,allocation?.sourceOrder].filter(Boolean).join(" / "),issueDate:today(),dueDate:"",currency:f.currency||"ZAR",status:"Draft",overallDiscount:0,defaultVat:15,shipping:sourceItems.length?Number(booking.customerCharge||0):0,amountPaid:0},
      company:{name:"",vat:"",reg:"",web:"",email:"",phone:"",address:"",bank:"",logoDataUrl:""},
      client:{name:booking.customer||f.customerCompany||"",vat:"",reg:"",phone:f.customerPhone||"",email:f.customerEmail||"",address:booking.deliveryAddress||f.billingAddress||""},
      notes:"Fulfilment reference: "+booking.bookingNo+(booking.podDate?"\nDelivered: "+booking.podDate:"")+(booking.receivedBy?"\nReceived by: "+booking.receivedBy:""),
      terms:"",
      lines
    };
    save(INVOICE_DRAFT_KEY,draft);
    save(HANDOFF_KEY,{id:"invoice-"+Date.now(),type:"logistics-to-invoice",createdAt:new Date().toISOString(),bookingNo:booking.bookingNo});
    location.href="easy-invoice.html?from=logistics";
  }

  function enhanceDetail(id){
    const bookings=parse(LOGISTICS_KEY,[]);
    const b=bookings.find(x=>String(x.id)===String(id));if(!b)return;
    const container=el("detailContent");if(!container)return;
    container.querySelector("[data-fulfilment-actions]")?.remove();
    const allocation=allocationForBooking(b);
    const state=dispatched();
    const wrap=document.createElement("div");wrap.dataset.fulfilmentActions="";wrap.className="mt-5 flex flex-wrap gap-2 no-print";
    if(allocation){
      const d=document.createElement("button");d.className="btn btn-outline";d.type="button";
      d.innerHTML='<i class="fa-solid fa-boxes-stacked"></i> '+(state[b.bookingNo]?"Stock Dispatched":"Dispatch Inventory");
      d.disabled=!!state[b.bookingNo];d.addEventListener("click",()=>dispatchStock(b));wrap.appendChild(d);
    }
    if(b.status==="Delivered"||b.paymentStatus==="Ready to Bill"){
      const i=document.createElement("button");i.className="btn btn-success";i.type="button";i.innerHTML='<i class="fa-solid fa-file-invoice-dollar"></i> Create Invoice';
      i.addEventListener("click",()=>createInvoice(b));wrap.appendChild(i);
    }
    if(wrap.children.length)container.appendChild(wrap);
  }

  function installLogistics(){
    setTimeout(prefillLogistics,0);
    const form=el("bookingForm");
    form?.addEventListener("submit",()=>{
      const pending=parse(HANDOFF_KEY,null);
      if(!pending||pending.type!=="sales-order-to-logistics"||!pending.bookingNo)return;
      setTimeout(()=>{
        const current=parse(HANDOFF_KEY,null);
        if(!current||current.consumed)return;
        const saved=parse(LOGISTICS_KEY,[]).some(x=>x.bookingNo===current.bookingNo);
        if(saved){current.consumed=true;current.consumedAt=new Date().toISOString();save(HANDOFF_KEY,current);}
      },0);
    });
    document.addEventListener("click",e=>{
      const v=e.target.closest?.("[data-view]");if(v)setTimeout(()=>enhanceDetail(v.getAttribute("data-view")),0);
    });
  }

  function installInvoice(){
    const p=parse(HANDOFF_KEY,null);
    if(!p||p.type!=="logistics-to-invoice")return;
    setTimeout(()=>{
      const b=el("btnLoadDraft");
      if(!b)return;
      b.click();notify("Invoice draft created from delivered logistics booking "+(p.bookingNo||"")+ ".");
      p.consumed=true;p.consumedAt=new Date().toISOString();save(HANDOFF_KEY,p);
    },50);
  }

  if(page==="easy-sales-order.html")installSalesOrder();
  if(page==="easy-logistics.html")installLogistics();
  if(page==="easy-invoice.html")installInvoice();
})();