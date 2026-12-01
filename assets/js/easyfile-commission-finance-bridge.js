(function(){
"use strict";
const KEY="easyfile.commissions.financeHandoffs.v1";
function load(){try{return JSON.parse(localStorage.getItem(KEY)||"[]")}catch{return[]}}
function save(v){localStorage.setItem(KEY,JSON.stringify(v))}
function query(){return new URLSearchParams(location.search).get("commissionHandoff")}
function get(id){return load().find(x=>x.id===id)||null}
function consume(id){const rows=load(),row=rows.find(x=>x.id===id);if(!row)return null;if(!row.consumedAt){row.consumedAt=new Date().toISOString();save(rows)}return row}
function setValue(id,value){const el=document.getElementById(id);if(!el||value===undefined||value===null||value==="")return false;if("value" in el&&!el.value){el.value=value;el.dispatchEvent(new Event("input",{bubbles:true}));el.dispatchEvent(new Event("change",{bubbles:true}));return true}return false}
function boot(){
 const id=query();if(!id)return;const h=consume(id);if(!h)return;
 const page=(location.pathname.split("/").pop()||"").toLowerCase();
 if(page==="easy-payroll.html"){
   const agents=JSON.parse(localStorage.getItem("easyfile.agent.agents.v1")||"[]"),agent=agents.find(a=>String(a.id)===String(h.agentId));
   setValue("employeeName",agent?.name||h.agentId);setValue("employeeId",h.agentId);setValue("payPeriod",h.periodId);
   const body=document.getElementById("earningsBody");
   if(body&&typeof window.addEarning==="function"){window.addEarning("Sales commission "+h.reference,h.amount,true,true)}
   else localStorage.setItem("easyfile.commissions.pendingPayrollEarning.v1",JSON.stringify({handoffId:h.id,description:"Sales commission "+h.reference,amount:h.amount,agentId:h.agentId,periodId:h.periodId}));
 }
 if(page==="easy-expenses.html"){
   setValue("date",new Date().toISOString().slice(0,10));setValue("supplier",h.agentId);setValue("category",h.mapping?.expenseCategory||"Sales Commission");setValue("amountExcl",h.amount);setValue("vatPct",0);setValue("reference",h.reference);setValue("notes","Commission payout handoff "+h.id+" · Cost centre "+(h.mapping?.costCentre||""));
   document.getElementById("amountExcl")?.dispatchEvent(new Event("input",{bubbles:true}));
 }
 window.dispatchEvent(new CustomEvent("easyfile:commission-finance-handoff",{detail:h}));
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();