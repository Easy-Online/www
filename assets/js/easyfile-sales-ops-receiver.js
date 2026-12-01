(function(){
"use strict";
function page(){return (location.pathname.split("/").pop()||"").toLowerCase()}
function setFirst(selectors,value){
  if(value===undefined||value===null||value==="")return false;
  for(const sel of selectors){
    const el=document.querySelector(sel);
    if(!el||!("value" in el)||el.value)return false;
    el.value=value;
    el.dispatchEvent(new Event("input",{bubbles:true}));
    el.dispatchEvent(new Event("change",{bubbles:true}));
    return true;
  }
  return false;
}
function stageFor(p){return p==="easy-crm.html"?"CRM":p==="easy-quote.html"?"Quote":p==="easy-sales-order.html"?"Sales Order":p==="easy-invoice.html"?"Invoice":p==="easy-receipt.html"?"Receipt":""}
function boot(){
  const api=window.EasyFileSalesOps;if(!api)return;
  const ctx=api.consumeContext();if(!ctx)return;
  const p=page(),stage=stageFor(p);
  setFirst(['[name="customer"]','#customer','#clientName','#customerName','[name="clientName"]','#receivedFrom'],ctx.customer);
  setFirst(['[name="opportunity"]','#opportunity','#reference','#description','[name="reference"]'],ctx.opportunity);
  setFirst(['[name="amount"]','#amount','#total','#subtotal'],ctx.amount?String(ctx.amount):"");
  document.documentElement.dataset.easyfileAgentId=ctx.agentId||"";
  document.documentElement.dataset.easyfileAssignmentId=ctx.assignmentId||"";
  if(ctx.assignmentId&&stage)api.updateAttributionByAssignment(ctx.assignmentId,{stage,lastModule:p,lastHandoffId:ctx.id});
  if(p==="easy-receipt.html"&&ctx.assignmentId){
    const save=document.getElementById("btnSave");
    if(save&&!save.dataset.salesOpsBound){
      save.dataset.salesOpsBound="1";
      save.addEventListener("click",()=>setTimeout(()=>api.qualifyByAssignment(ctx.assignmentId,"receipt-saved"),250));
    }
  }
  try{window.dispatchEvent(new CustomEvent("easyfile:salesops:context",{detail:ctx}))}catch{}
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();