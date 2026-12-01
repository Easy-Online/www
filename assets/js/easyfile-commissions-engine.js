(function(global){
"use strict";
const KEYS=Object.freeze({
  plans:"easyfile.commissions.plans.v1",
  ledger:"easyfile.commissions.ledger.v1",
  payouts:"easyfile.commissions.payouts.v1",
  adjustments:"easyfile.commissions.adjustments.v1",
  audit:"easyfile.commissions.audit.v1"
});
function load(key,fallback=[]){try{const v=JSON.parse(localStorage.getItem(key));return v??fallback}catch{return fallback}}
function save(key,value){localStorage.setItem(key,JSON.stringify(value));return value}
function now(){return new Date().toISOString()}
function uid(prefix){return prefix+"-"+Date.now().toString(36)+"-"+Math.random().toString(36).slice(2,8)}
function num(v){const n=Number(v);return Number.isFinite(n)?n:0}
function text(v){return String(v??"").trim()}
function audit(type,payload={}){const rows=load(KEYS.audit,[]);const row={id:uid("CAU"),type,at:now(),payload};rows.unshift(row);save(KEYS.audit,rows.slice(0,1000));return row}
function plans(){return load(KEYS.plans,[])}
function ledger(){return load(KEYS.ledger,[])}
function payouts(){return load(KEYS.payouts,[])}
function adjustments(){return load(KEYS.adjustments,[])}
function defaultPlan(){
  return {id:"PLAN-DEFAULT",name:"Standard Sales Commission",active:true,basis:"revenue",type:"percentage",rate:5,tiers:[],currency:"ZAR",qualification:"receipt",createdAt:now(),updatedAt:now()};
}
function ensureDefaultPlan(){const rows=plans();if(rows.length)return rows;save(KEYS.plans,[defaultPlan()]);audit("plan.seeded",{planId:"PLAN-DEFAULT"});return plans()}
function effectivePlan(agentId){
  const rows=ensureDefaultPlan();
  return rows.find(p=>p.active&&Array.isArray(p.agentIds)&&p.agentIds.includes(agentId))||rows.find(p=>p.active&&p.id==="PLAN-DEFAULT")||rows.find(p=>p.active)||rows[0]||defaultPlan();
}
function tierRate(plan,amount){
  const tiers=Array.isArray(plan.tiers)?plan.tiers.slice().sort((a,b)=>num(a.min)-num(b.min)):[];
  let rate=num(plan.rate);
  for(const t of tiers) if(amount>=num(t.min)) rate=num(t.rate);
  return rate;
}
function calculate(plan,attribution,agent){
  const amount=num(attribution.amount);
  if(plan.type==="flat") return {base:amount,rate:0,gross:num(plan.flatAmount),formula:"flat"};
  const fallbackRate=num(agent?.rate);
  const rate=tierRate(plan,amount)||fallbackRate;
  return {base:amount,rate,gross:amount*rate/100,formula:plan.tiers?.length?"tiered-percentage":"percentage"};
}
function splitGross(gross,splits){
  const rows=(Array.isArray(splits)?splits:[]).filter(s=>num(s.percent)>0);
  if(!rows.length)return [];
  const total=rows.reduce((s,x)=>s+num(x.percent),0);
  return rows.map(s=>({...s,amount:gross*(num(s.percent)/total)}));
}
function syncQualified(){
  const sales=global.EasyFileSalesOps;
  if(!sales)return ledger();
  sales.syncAttributions();
  const attrs=sales.getAttributions().filter(a=>a.commissionStatus==="qualified");
  const agents=sales.getAgents();
  const rows=ledger();
  for(const a of attrs){
    let row=rows.find(x=>x.attributionId===a.id);
    const agent=agents.find(x=>String(x.id)===String(a.agentId));
    const plan=effectivePlan(a.agentId);
    const calc=calculate(plan,a,agent);
    if(!row){
      row={id:uid("COM"),attributionId:a.id,assignmentId:a.assignmentId,agentId:a.agentId,agentName:a.agentName||agent?.name||"",customer:a.customer,opportunity:a.opportunity,sourceAmount:num(a.amount),currency:a.currency||"ZAR",planId:plan.id,planName:plan.name,base:calc.base,rate:calc.rate,gross:calc.gross,status:"Pending Approval",qualifiedAt:a.qualifiedAt||now(),createdAt:now(),updatedAt:now(),splits:[],adjustmentTotal:0,net:calc.gross};
      rows.push(row);audit("commission.created",{commissionId:row.id,attributionId:a.id,agentId:a.agentId,gross:row.gross});
    }else if(!["Paid","Approved"].includes(row.status)){
      Object.assign(row,{agentName:a.agentName||agent?.name||row.agentName,customer:a.customer,opportunity:a.opportunity,sourceAmount:num(a.amount),currency:a.currency||row.currency,planId:plan.id,planName:plan.name,base:calc.base,rate:calc.rate,gross:calc.gross,net:calc.gross+num(row.adjustmentTotal),updatedAt:now()});
    }
  }
  save(KEYS.ledger,rows);return rows;
}
function setStatus(id,status,reason=""){
  const rows=ledger(),row=rows.find(x=>x.id===id);if(!row)return null;
  row.status=status;row.statusReason=text(reason);row.updatedAt=now();
  if(status==="Approved")row.approvedAt=now();
  if(status==="Paid")row.paidAt=now();
  save(KEYS.ledger,rows);audit("commission.status",{commissionId:id,status,reason});return row;
}
function addAdjustment(id,{type="Adjustment",amount=0,note=""}={}){
  const rows=ledger(),row=rows.find(x=>x.id===id);if(!row)return null;
  const adj={id:uid("ADJ"),commissionId:id,type:text(type),amount:num(amount),note:text(note),createdAt:now()};
  const all=adjustments();all.push(adj);save(KEYS.adjustments,all);
  row.adjustmentTotal=num(row.adjustmentTotal)+adj.amount;row.net=num(row.gross)+row.adjustmentTotal;row.updatedAt=now();save(KEYS.ledger,rows);
  audit("commission.adjusted",{commissionId:id,adjustmentId:adj.id,amount:adj.amount,type:adj.type});return adj;
}
function setSplits(id,splits=[]){
  const rows=ledger(),row=rows.find(x=>x.id===id);if(!row)return null;
  row.splits=splitGross(num(row.gross),splits);row.updatedAt=now();save(KEYS.ledger,rows);audit("commission.split",{commissionId:id,splits:row.splits});return row;
}
function createPayout(ids,reference=""){
  const rows=ledger(),selected=rows.filter(x=>ids.includes(x.id)&&x.status==="Approved");
  if(!selected.length)return null;
  const payout={id:uid("PAY"),reference:text(reference)||"PAYOUT-"+new Date().toISOString().slice(0,10),createdAt:now(),currency:"ZAR",commissionIds:selected.map(x=>x.id),amount:selected.reduce((s,x)=>s+num(x.net),0),status:"Paid"};
  const ps=payouts();ps.push(payout);save(KEYS.payouts,ps);
  selected.forEach(x=>{x.status="Paid";x.payoutId=payout.id;x.paidAt=now();x.updatedAt=now()});save(KEYS.ledger,rows);
  audit("payout.created",{payoutId:payout.id,amount:payout.amount,count:selected.length});return payout;
}
function savePlan(plan){
  const rows=plans(),id=text(plan.id)||uid("PLAN"),i=rows.findIndex(x=>x.id===id);
  const rec={id,name:text(plan.name)||"Commission Plan",active:plan.active!==false,basis:text(plan.basis)||"revenue",type:text(plan.type)||"percentage",rate:num(plan.rate),flatAmount:num(plan.flatAmount),tiers:Array.isArray(plan.tiers)?plan.tiers:[],agentIds:Array.isArray(plan.agentIds)?plan.agentIds:[],currency:text(plan.currency)||"ZAR",qualification:text(plan.qualification)||"receipt",createdAt:i>=0?rows[i].createdAt:now(),updatedAt:now()};
  if(i>=0)rows[i]=rec;else rows.push(rec);save(KEYS.plans,rows);audit("plan.saved",{planId:id});return rec;
}
function summary(){
  const rows=ledger();
  return {count:rows.length,pending:rows.filter(x=>x.status==="Pending Approval").reduce((s,x)=>s+num(x.net),0),approved:rows.filter(x=>x.status==="Approved").reduce((s,x)=>s+num(x.net),0),paid:rows.filter(x=>x.status==="Paid").reduce((s,x)=>s+num(x.net),0),clawedBack:adjustments().filter(x=>x.type==="Clawback").reduce((s,x)=>s+Math.abs(Math.min(0,num(x.amount))),0)};
}
global.EasyFileCommissions=Object.freeze({KEYS,load,plans,ledger,payouts,adjustments,ensureDefaultPlan,effectivePlan,calculate,splitGross,syncQualified,setStatus,addAdjustment,setSplits,createPayout,savePlan,summary});
})(window);