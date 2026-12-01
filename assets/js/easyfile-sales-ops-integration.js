(function(global){
"use strict";
const VERSION=1;
const KEYS=Object.freeze({
  agents:"easyfile.agent.agents.v1",
  assignments:"easyfile.agent.assignments.v1",
  attributions:"easyfile.salesOps.attribution.v1",
  handoffs:"easyfile.salesOps.handoffs.v1",
  events:"easyfile.salesOps.events.v1",
  crm:"crm"
});
const MODULE_PATHS=Object.freeze({
  crm:"easy-crm.html",
  quote:"easy-quote.html",
  salesOrder:"easy-sales-order.html",
  invoice:"easy-invoice.html",
  receipt:"easy-receipt.html",
  commissions:"easy-commissions.html"
});
function parse(key,fallback=[]){try{const raw=localStorage.getItem(key);if(raw==null)return fallback;const v=JSON.parse(raw);return v??fallback}catch{return fallback}}
function write(key,value){localStorage.setItem(key,JSON.stringify(value));return value}
function uid(prefix){return prefix+"-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8)}
function now(){return new Date().toISOString()}
function txt(v){return String(v??"").trim()}
function num(v){const n=Number(v);return Number.isFinite(n)?n:0}
function emit(type,payload={}){
  const rows=parse(KEYS.events,[]);
  const row={id:uid("EVT"),type,occurredAt:now(),source:"easyfile-sales-ops",version:VERSION,payload};
  rows.unshift(row);write(KEYS.events,rows.slice(0,1000));
  try{global.dispatchEvent(new CustomEvent("easyfile:salesops:event",{detail:row}))}catch{}
  return row;
}
function getAgents(){return parse(KEYS.agents,[])}
function getAssignments(){return parse(KEYS.assignments,[])}
function getCrmContacts(){
  const data=parse(KEYS.crm,[]);
  if(Array.isArray(data))return data;
  if(data&&Array.isArray(data.contacts))return data.contacts;
  return [];
}
function getAgent(agentId){return getAgents().find(a=>String(a.id)===String(agentId))||null}
function getAttributions(){return parse(KEYS.attributions,[])}
function syncAttributions(){
  const rows=getAttributions(),byAssignment=new Map(rows.map(x=>[String(x.assignmentId),x]));
  for(const a of getAssignments()){
    const agent=getAgent(a.agentId);
    const current=byAssignment.get(String(a.id));
    const next={
      agentId:txt(a.agentId),
      agentName:txt(agent?.name),
      assignmentId:txt(a.id),
      customer:txt(a.customer||a.account),
      opportunity:txt(a.opportunity||a.account),
      amount:num(a.value),
      currency:txt(a.currency||"ZAR"),
      stage:txt(a.status||"Discovery"),
      sourceModule:"easy-agent",
      updatedAt:now(),
      metadata:{team:txt(agent?.team),territory:txt(agent?.territory)}
    };
    if(current)Object.assign(current,next);
    else rows.push({id:uid("ATR"),createdAt:txt(a.date)||now(),commissionStatus:"unqualified",...next});
  }
  write(KEYS.attributions,rows);
  emit("attribution.sync",{count:rows.length});
  return rows;
}
function updateAttributionByAssignment(assignmentId,patch={}){
  const rows=getAttributions();
  let row=rows.find(x=>String(x.assignmentId)===String(assignmentId));
  if(!row){syncAttributions();row=getAttributions().find(x=>String(x.assignmentId)===String(assignmentId))}
  if(!row)return null;
  Object.assign(row,patch,{updatedAt:now()});
  write(KEYS.attributions,rows);
  emit("attribution.updated",{attributionId:row.id,assignmentId:String(assignmentId),patch});
  return row;
}
function qualifyByAssignment(assignmentId,reason="payment-confirmed"){
  const row=updateAttributionByAssignment(assignmentId,{commissionStatus:"qualified",qualifiedAt:now(),qualificationReason:reason,stage:"Paid"});
  if(row)emit("commission.qualified",{attributionId:row.id,assignmentId:String(assignmentId),reason});
  return row;
}
function createHandoff({module,agentId,assignmentId,customer,opportunity,amount,currency="ZAR",source="easy-agent"}){
  const row={id:uid("HOF"),module,agentId:txt(agentId),assignmentId:txt(assignmentId),customer:txt(customer),opportunity:txt(opportunity),amount:num(amount),currency:txt(currency||"ZAR"),source:txt(source),createdAt:now(),consumedAt:null};
  const rows=parse(KEYS.handoffs,[]);rows.unshift(row);write(KEYS.handoffs,rows.slice(0,500));
  emit("handoff.created",{handoffId:row.id,module,agentId:row.agentId,assignmentId:row.assignmentId});
  return row;
}
function handoffUrl(row){
  const path=MODULE_PATHS[row.module]||row.module||"index.html";
  const q=new URLSearchParams({efContext:row.id});
  if(row.agentId)q.set("agentId",row.agentId);
  if(row.assignmentId)q.set("assignmentId",row.assignmentId);
  if(row.customer)q.set("customer",row.customer);
  if(row.opportunity)q.set("opportunity",row.opportunity);
  if(row.amount)q.set("amount",String(row.amount));
  q.set("currency",row.currency||"ZAR");
  return path+"?"+q.toString();
}
function getContextFromUrl(){
  const q=new URLSearchParams(location.search),token=q.get("efContext");
  if(!token)return null;
  return parse(KEYS.handoffs,[]).find(x=>x.id===token)||null;
}
function consumeContext(){
  const ctx=getContextFromUrl();if(!ctx)return null;
  const rows=parse(KEYS.handoffs,[]),row=rows.find(x=>x.id===ctx.id);
  if(row&&!row.consumedAt){row.consumedAt=now();write(KEYS.handoffs,rows);emit("handoff.consumed",{handoffId:row.id,module:row.module})}
  return row||ctx;
}
function integrationSummary(){
  const attrs=getAttributions(),handoffs=parse(KEYS.handoffs,[]),events=parse(KEYS.events,[]);
  return {version:VERSION,agents:getAgents().length,assignments:getAssignments().length,crmContacts:getCrmContacts().length,attributions:attrs.length,qualifiedAttributions:attrs.filter(x=>x.commissionStatus==="qualified").length,pendingHandoffs:handoffs.filter(x=>!x.consumedAt).length,events:events.length};
}
global.EasyFileSalesOps=Object.freeze({VERSION,KEYS,MODULE_PATHS,getAgents,getAssignments,getCrmContacts,getAgent,getAttributions,emit,syncAttributions,updateAttributionByAssignment,qualifyByAssignment,createHandoff,handoffUrl,getContextFromUrl,consumeContext,integrationSummary});
})(window);