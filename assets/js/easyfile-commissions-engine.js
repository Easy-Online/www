(function(global){
"use strict";
const KEYS=Object.freeze({
  plans:"easyfile.commissions.plans.v1",
  ledger:"easyfile.commissions.ledger.v1",
  payouts:"easyfile.commissions.payouts.v1",
  adjustments:"easyfile.commissions.adjustments.v1",
  audit:"easyfile.commissions.audit.v1",
  disputes:"easyfile.commissions.disputes.v1",
  recurring:"easyfile.commissions.recurring.v1",
  approvalPolicies:"easyfile.commissions.approvalPolicies.v1",
  periods:"easyfile.commissions.periods.v1",
  evidence:"easyfile.commissions.evidence.v1",
  taxProfiles:"easyfile.commissions.taxProfiles.v1",
  reconciliations:"easyfile.commissions.reconciliations.v1",
  accountingMappings:"easyfile.commissions.accountingMappings.v1",
  financeHandoffs:"easyfile.commissions.financeHandoffs.v1",
  beneficiaries:"easyfile.commissions.beneficiaries.v1",
  paymentRuns:"easyfile.commissions.paymentRuns.v1",
  paymentResults:"easyfile.commissions.paymentResults.v1"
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
function disputes(){return load(KEYS.disputes,[])}
function recurring(){return load(KEYS.recurring,[])}
function approvalPolicies(){return load(KEYS.approvalPolicies,[])}
function periods(){return load(KEYS.periods,[])}
function evidence(){return load(KEYS.evidence,[])}
function taxProfiles(){return load(KEYS.taxProfiles,[])}
function reconciliations(){return load(KEYS.reconciliations,[])}
function accountingMappings(){return load(KEYS.accountingMappings,[])}
function financeHandoffs(){return load(KEYS.financeHandoffs,[])}
function beneficiaries(){return load(KEYS.beneficiaries,[])}
function paymentRuns(){return load(KEYS.paymentRuns,[])}
function paymentResults(){return load(KEYS.paymentResults,[])}



function saveBeneficiary(profile={}){
  const rows=beneficiaries(),agentId=text(profile.agentId),i=rows.findIndex(x=>x.agentId===agentId);
  const rec={agentId,accountHolder:text(profile.accountHolder),bankName:text(profile.bankName),accountNumber:text(profile.accountNumber),branchCode:text(profile.branchCode),accountType:text(profile.accountType)||"Cheque",reference:text(profile.reference),verified:!!profile.verified,verifiedAt:profile.verified?text(profile.verifiedAt)||now():null,updatedAt:now()};
  if(i>=0)rows[i]=rec;else rows.push(rec);save(KEYS.beneficiaries,rows);audit("beneficiary.saved",{agentId,verified:rec.verified});return rec;
}
function beneficiaryFor(agentId){return beneficiaries().find(x=>x.agentId===agentId)||null}
function validateBeneficiary(agentId){
  const b=beneficiaryFor(agentId),errors=[];
  if(!b)errors.push("missing_beneficiary");
  else{
    if(!b.accountHolder)errors.push("missing_account_holder");
    if(!b.bankName)errors.push("missing_bank");
    if(!b.accountNumber)errors.push("missing_account_number");
    if(!b.branchCode)errors.push("missing_branch_code");
    if(!b.verified)errors.push("beneficiary_not_verified");
  }
  return {valid:errors.length===0,errors,beneficiary:b};
}
function duplicatePaymentRisk({agentId,amount,paymentReference,periodId}={}){
  const amt=num(amount),ref=text(paymentReference);
  const matches=payouts().filter(p=>!p.reversed&&(p.paymentReference===ref||((p.items||[]).some(i=>i.agentId===agentId&&Math.abs(num(i.amount)-amt)<0.01)&&(!periodId||(p.items||[]).some(i=>{const r=ledger().find(x=>x.id===i.commissionId);return r?.periodId===periodId})))));
  return {duplicate:matches.length>0,matches:matches.map(x=>x.id)};
}
function validatePaymentRun({payoutIds=[]}={}){
  const ps=payouts().filter(p=>!p.reversed&&(!payoutIds.length||payoutIds.includes(p.id))),errors=[],warnings=[];
  const seenRefs=new Set();
  for(const p of ps){
    if(!p.paymentReference)errors.push({payoutId:p.id,error:"missing_payment_reference"});
    if(p.paymentReference&&seenRefs.has(p.paymentReference))errors.push({payoutId:p.id,error:"duplicate_reference_in_run"});
    if(p.paymentReference)seenRefs.add(p.paymentReference);
    for(const item of (p.items||[])){
      const v=validateBeneficiary(item.agentId);
      if(!v.valid)errors.push({payoutId:p.id,agentId:item.agentId,error:"beneficiary_invalid",details:v.errors});
      const row=ledger().find(x=>x.id===item.commissionId);
      const risk=duplicatePaymentRisk({agentId:item.agentId,amount:item.amount,paymentReference:p.paymentReference,periodId:row?.periodId});
      if(risk.duplicate&&risk.matches.some(id=>id!==p.id))warnings.push({payoutId:p.id,agentId:item.agentId,warning:"possible_duplicate_payment",matches:risk.matches.filter(id=>id!==p.id)});
    }
  }
  return {valid:errors.length===0,errors,warnings,count:ps.length};
}
function createPaymentRun(payoutIds=[],createdBy="finance-local"){
  const selected=payouts().filter(p=>!p.reversed&&payoutIds.includes(p.id));
  const validation=validatePaymentRun({payoutIds});
  if(!selected.length)return null;
  if(!validation.valid)return {error:"validation_failed",validation};
  const run={id:uid("RUN"),createdAt:now(),createdBy:text(createdBy),status:"Pending Approval",payoutIds:selected.map(x=>x.id),amount:selected.reduce((s,x)=>s+num(x.amount),0),approvedAt:null,approvedBy:null,exportedAt:null,validation};
  const rows=paymentRuns();rows.push(run);save(KEYS.paymentRuns,rows);audit("paymentRun.created",{paymentRunId:run.id,count:run.payoutIds.length,amount:run.amount});return run;
}
function approvePaymentRun(runId,approvedBy="finance-approver"){
  const rows=paymentRuns(),run=rows.find(x=>x.id===runId);if(!run)return null;
  if(run.createdBy===approvedBy)return {error:"segregation_of_duties",run};
  run.status="Approved";run.approvedAt=now();run.approvedBy=text(approvedBy);save(KEYS.paymentRuns,rows);audit("paymentRun.approved",{paymentRunId:runId,approvedBy});return run;
}
function exportPaymentRunRows(runId){
  const run=paymentRuns().find(x=>x.id===runId);if(!run||run.status!=="Approved")return [];
  const ps=payouts().filter(p=>run.payoutIds.includes(p.id)),rows=ledger(),out=[];
  for(const p of ps){
    for(const item of (p.items||[])){
      const b=beneficiaryFor(item.agentId),r=rows.find(x=>x.id===item.commissionId);
      out.push({paymentRunId:run.id,payoutId:p.id,paymentReference:p.paymentReference||p.reference,agentId:item.agentId,beneficiary:b?.accountHolder||"",bank:b?.bankName||"",accountNumber:b?.accountNumber||"",branchCode:b?.branchCode||"",accountType:b?.accountType||"",amount:num(item.amount),currency:p.currency||"ZAR",periodId:r?.periodId||""});
    }
  }
  return out;
}
function markPaymentRunExported(runId){
  const rows=paymentRuns(),run=rows.find(x=>x.id===runId);if(!run||run.status!=="Approved")return null;
  run.status="Exported";run.exportedAt=now();save(KEYS.paymentRuns,rows);audit("paymentRun.exported",{paymentRunId:runId});return run;
}
function importPaymentResults(results=[]){
  const rows=paymentResults(),ps=payouts(),recs=[];
  for(const x of results){
    const payout=ps.find(p=>p.id===x.payoutId||p.paymentReference===x.paymentReference);
    const rec={id:uid("PRS"),payoutId:payout?.id||text(x.payoutId),paymentReference:text(x.paymentReference),status:text(x.status)||"Unknown",bankReference:text(x.bankReference),amount:num(x.amount),message:text(x.message),receivedAt:now()};
    rows.push(rec);recs.push(rec);
    if(payout){
      if(rec.status.toLowerCase()==="paid"||rec.status.toLowerCase()==="successful"){payout.bankStatus="Paid";payout.bankReference=rec.bankReference;payout.bankConfirmedAt=now();}
      else if(rec.status.toLowerCase()==="failed"||rec.status.toLowerCase()==="rejected"){payout.bankStatus="Failed";payout.bankFailureReason=rec.message;}
    }
  }
  save(KEYS.paymentResults,rows);save(KEYS.payouts,ps);audit("paymentResults.imported",{count:recs.length});return recs;
}
function defaultAccountingMapping(){
  return {id:"MAP-DEFAULT",name:"Standard commission posting",commissionExpenseGL:"6100",commissionPayableGL:"2200",vatInputGL:"1410",withholdingPayableGL:"2250",costCentre:"SALES",payrollEarningCode:"COMMISSION",expenseCategory:"Sales Commission",active:true,createdAt:now(),updatedAt:now()};
}
function ensureDefaultAccountingMapping(){const rows=accountingMappings();if(rows.length)return rows;save(KEYS.accountingMappings,[defaultAccountingMapping()]);audit("accountingMapping.seeded",{mappingId:"MAP-DEFAULT"});return accountingMappings()}
function activeAccountingMapping(){const rows=ensureDefaultAccountingMapping();return rows.find(x=>x.active)||rows[0]||defaultAccountingMapping()}
function saveAccountingMapping(mapping={}){
  const rows=accountingMappings(),id=text(mapping.id)||uid("MAP"),i=rows.findIndex(x=>x.id===id);
  const rec={id,name:text(mapping.name)||"Commission Posting",commissionExpenseGL:text(mapping.commissionExpenseGL),commissionPayableGL:text(mapping.commissionPayableGL),vatInputGL:text(mapping.vatInputGL),withholdingPayableGL:text(mapping.withholdingPayableGL),costCentre:text(mapping.costCentre),payrollEarningCode:text(mapping.payrollEarningCode)||"COMMISSION",expenseCategory:text(mapping.expenseCategory)||"Sales Commission",active:mapping.active!==false,createdAt:i>=0?rows[i].createdAt:now(),updatedAt:now()};
  if(i>=0)rows[i]=rec;else rows.push(rec);save(KEYS.accountingMappings,rows);audit("accountingMapping.saved",{mappingId:id});return rec;
}
function journalRows({periodId=null,statuses=["Approved","Paid","Partially Paid"]}={}){
  const map=activeAccountingMapping(),rows=ledger().filter(r=>(!periodId||r.periodId===periodId)&&statuses.includes(r.status)),out=[];
  for(const r of rows){
    const t=taxBreakdown(r),ref=r.id,desc="Sales commission - "+(r.agentName||r.agentId);
    if(num(r.net))out.push({date:(r.approvedAt||r.qualifiedAt||r.createdAt||now()).slice(0,10),reference:ref,description:desc,glCode:map.commissionExpenseGL,costCentre:map.costCentre,debit:num(r.net),credit:0,currency:r.currency||"ZAR",agentId:r.agentId});
    if(num(t.vat))out.push({date:(r.approvedAt||r.qualifiedAt||r.createdAt||now()).slice(0,10),reference:ref,description:"VAT on "+desc,glCode:map.vatInputGL,costCentre:map.costCentre,debit:num(t.vat),credit:0,currency:r.currency||"ZAR",agentId:r.agentId});
    if(num(t.withholding))out.push({date:(r.approvedAt||r.qualifiedAt||r.createdAt||now()).slice(0,10),reference:ref,description:"Withholding - "+desc,glCode:map.withholdingPayableGL,costCentre:map.costCentre,debit:0,credit:num(t.withholding),currency:r.currency||"ZAR",agentId:r.agentId});
    if(num(t.payable))out.push({date:(r.approvedAt||r.qualifiedAt||r.createdAt||now()).slice(0,10),reference:ref,description:"Commission payable - "+(r.agentName||r.agentId),glCode:map.commissionPayableGL,costCentre:map.costCentre,debit:0,credit:num(t.payable),currency:r.currency||"ZAR",agentId:r.agentId});
  }
  return out;
}
function createFinanceHandoff({destination,commissionIds=[],agentId="",periodId="",reference=""}={}){
  const map=activeAccountingMapping(),rows=ledger().filter(r=>commissionIds.includes(r.id)||(!commissionIds.length&&agentId&&r.agentId===agentId&&["Approved","Partially Paid","Paid"].includes(r.status)));
  if(!rows.length)return null;
  const total=rows.reduce((s,r)=>s+taxBreakdown(r).payable,0);
  const item={id:uid("FHO"),destination:text(destination),commissionIds:rows.map(r=>r.id),agentId:text(agentId)||text(rows[0]?.agentId),periodId:text(periodId)||text(rows[0]?.periodId),reference:text(reference)||"COMM-"+Date.now(),amount:total,currency:"ZAR",mapping:map,createdAt:now(),consumedAt:null};
  const all=financeHandoffs();all.unshift(item);save(KEYS.financeHandoffs,all.slice(0,500));audit("financeHandoff.created",{handoffId:item.id,destination:item.destination,amount:item.amount});return item;
}
function financeHandoffUrl(handoff){
  const paths={payroll:"easy-payroll.html",expenses:"easy-expenses.html"};
  const path=paths[handoff.destination]||"index.html";
  return path+"?commissionHandoff="+encodeURIComponent(handoff.id);
}
function consumeFinanceHandoff(id){
  const rows=financeHandoffs(),row=rows.find(x=>x.id===id);if(!row)return null;
  if(!row.consumedAt){row.consumedAt=now();save(KEYS.financeHandoffs,rows);audit("financeHandoff.consumed",{handoffId:id,destination:row.destination})}
  return row;
}
function paymentFileRows(payoutIds=[]){
  const selected=payouts().filter(p=>!p.reversed&&(!payoutIds.length||payoutIds.includes(p.id))),rows=ledger(),out=[];
  for(const p of selected){
    for(const item of (p.items||[])){
      const row=rows.find(x=>x.id===item.commissionId),tax=row?taxBreakdown(row):null;
      out.push({payoutId:p.id,paymentReference:p.paymentReference||p.reference,agentId:item.agentId,agentName:row?.agentName||item.agentId,amount:num(item.amount),currency:p.currency||"ZAR",bankReference:p.paymentReference||p.reference,periodId:row?.periodId||"",vat:tax?.vat||0,withholding:tax?.withholding||0});
    }
  }
  return out;
}
function defaultApprovalPolicy(){
  return {id:"APPROVAL-DEFAULT",name:"Standard two-stage approval",active:true,managerLimit:25000,financeRequiredAbove:0,requireSeparateApprovers:true,createdAt:now(),updatedAt:now()};
}
function ensureDefaultApprovalPolicy(){const rows=approvalPolicies();if(rows.length)return rows;save(KEYS.approvalPolicies,[defaultApprovalPolicy()]);audit("approvalPolicy.seeded",{policyId:"APPROVAL-DEFAULT"});return approvalPolicies()}
function saveApprovalPolicy(policy={}){
  const rows=approvalPolicies(),id=text(policy.id)||uid("APR"),i=rows.findIndex(x=>x.id===id);
  const rec={id,name:text(policy.name)||"Approval Policy",active:policy.active!==false,managerLimit:num(policy.managerLimit),financeRequiredAbove:num(policy.financeRequiredAbove),requireSeparateApprovers:policy.requireSeparateApprovers!==false,createdAt:i>=0?rows[i].createdAt:now(),updatedAt:now()};
  if(i>=0)rows[i]=rec;else rows.push(rec);save(KEYS.approvalPolicies,rows);audit("approvalPolicy.saved",{policyId:id});return rec;
}
function activeApprovalPolicy(){const rows=ensureDefaultApprovalPolicy();return rows.find(x=>x.active)||rows[0]||defaultApprovalPolicy()}
function approvalRequirement(row){
  const p=activeApprovalPolicy(),amount=num(row.net);
  const needsFinance=amount>num(p.managerLimit)||amount>=num(p.financeRequiredAbove);
  return {policyId:p.id,manager:true,finance:needsFinance,separate:p.requireSeparateApprovers};
}
function approveCommission(id,{role="manager",approverId="local-user",note=""}={}){
  const rows=ledger(),row=rows.find(x=>x.id===id);if(!row)return null;
  if(row.periodId&&isPeriodLocked(row.periodId))return {error:"period_locked",row};
  const req=approvalRequirement(row);
  row.approvals=Array.isArray(row.approvals)?row.approvals:[];
  if(req.separate&&row.approvals.some(a=>a.approverId===approverId&&a.role!==role))return {error:"segregation_of_duties",row};
  if(!row.approvals.some(a=>a.role===role)){
    row.approvals.push({role,approverId:text(approverId),note:text(note),approvedAt:now()});
  }
  const managerOk=row.approvals.some(a=>a.role==="manager");
  const financeOk=!req.finance||row.approvals.some(a=>a.role==="finance");
  row.status=managerOk&&financeOk?"Approved":"Pending Approval";
  row.updatedAt=now();if(row.status==="Approved")row.approvedAt=now();
  save(KEYS.ledger,rows);audit("commission.approved",{commissionId:id,role,approverId,rowStatus:row.status,requirement:req});return row;
}
function periodIdFor(dateValue){const d=dateValue?new Date(dateValue):new Date();return d.getFullYear()+"-"+String(d.getMonth()+1).padStart(2,"0")}
function ensurePeriod(id=periodIdFor()){
  const rows=periods();let row=rows.find(x=>x.id===id);
  if(!row){row={id,status:"Open",createdAt:now(),lockedAt:null,lockedBy:null};rows.push(row);save(KEYS.periods,rows)}
  return row;
}
function isPeriodLocked(id){return periods().some(x=>x.id===id&&x.status==="Locked")}
function lockPeriod(id=periodIdFor(),lockedBy="local-user"){
  const rows=periods();let row=rows.find(x=>x.id===id);if(!row){row={id,status:"Open",createdAt:now()};rows.push(row)}
  row.status="Locked";row.lockedAt=now();row.lockedBy=text(lockedBy);save(KEYS.periods,rows);audit("period.locked",{periodId:id,lockedBy});return row;
}
function unlockPeriod(id=periodIdFor(),unlockedBy="local-user"){
  const rows=periods(),row=rows.find(x=>x.id===id);if(!row)return null;
  row.status="Open";row.unlockedAt=now();row.unlockedBy=text(unlockedBy);save(KEYS.periods,rows);audit("period.unlocked",{periodId:id,unlockedBy});return row;
}
function reverseCommission(id,{reason="",actorId="local-user"}={}){
  const rows=ledger(),row=rows.find(x=>x.id===id);if(!row)return null;
  if(row.periodId&&isPeriodLocked(row.periodId))return {error:"period_locked",row};
  if(row.status==="Reversed")return row;
  row.previousStatus=row.status;row.status="Reversed";row.reversedAt=now();row.reversalReason=text(reason)||"Manual reversal";row.reversedBy=text(actorId);row.updatedAt=now();
  save(KEYS.ledger,rows);audit("commission.reversed",{commissionId:id,reason:row.reversalReason,actorId});return row;
}
function addEvidence(commissionId,{name="",type="note",value=""}={}){
  const item={id:uid("EVD"),commissionId:text(commissionId),name:text(name)||"Evidence",type:text(type),value:text(value),createdAt:now()};
  const rows=evidence();rows.push(item);save(KEYS.evidence,rows);audit("evidence.added",{evidenceId:item.id,commissionId:item.commissionId});return item;
}
function saveTaxProfile(profile={}){
  const rows=taxProfiles(),agentId=text(profile.agentId),i=rows.findIndex(x=>x.agentId===agentId);
  const rec={agentId,vatRegistered:!!profile.vatRegistered,vatNumber:text(profile.vatNumber),vatRate:num(profile.vatRate)||15,withholdingRate:num(profile.withholdingRate),taxNote:text(profile.taxNote),updatedAt:now()};
  if(i>=0)rows[i]=rec;else rows.push(rec);save(KEYS.taxProfiles,rows);audit("taxProfile.saved",{agentId});return rec;
}
function taxBreakdown(row){
  const p=taxProfiles().find(x=>x.agentId===row.agentId)||{vatRegistered:false,vatRate:15,withholdingRate:0};
  const net=num(row.net),vat=p.vatRegistered?net*num(p.vatRate)/100:0,withholding=net*num(p.withholdingRate)/100;
  return {commission:net,vat,withholding,payable:net+vat-withholding,profile:p};
}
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
  let rate=tierRate(plan,amount)||fallbackRate;
  const product=text(attribution.product||attribution.metadata?.product).toLowerCase();
  const productRule=(Array.isArray(plan.productRules)?plan.productRules:[]).find(r=>text(r.product).toLowerCase()===product);
  if(productRule&&num(productRule.rate)>0) rate=num(productRule.rate);
  const acceleratorThreshold=num(plan.acceleratorThreshold);
  const acceleratorRate=num(plan.acceleratorRate);
  if(acceleratorThreshold>0&&amount>=acceleratorThreshold&&acceleratorRate>0) rate=acceleratorRate;
  return {base:amount,rate,gross:amount*rate/100,formula:productRule?"product-rate":acceleratorThreshold>0&&amount>=acceleratorThreshold?"accelerated-percentage":plan.tiers?.length?"tiered-percentage":"percentage"};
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
      row={id:uid("COM"),attributionId:a.id,assignmentId:a.assignmentId,agentId:a.agentId,agentName:a.agentName||agent?.name||"",customer:a.customer,opportunity:a.opportunity,sourceAmount:num(a.amount),currency:a.currency||"ZAR",planId:plan.id,planName:plan.name,base:calc.base,rate:calc.rate,gross:calc.gross,status:"Pending Approval",qualifiedAt:a.qualifiedAt||now(),periodId:periodIdFor(a.qualifiedAt||now()),createdAt:now(),updatedAt:now(),approvals:[],splits:[],adjustmentTotal:0,net:calc.gross};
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
function createPayout(ids,reference="",options={}){
  const rows=ledger(),selected=rows.filter(x=>ids.includes(x.id)&&x.status==="Approved"&&!(x.periodId&&isPeriodLocked(x.periodId)));
  if(!selected.length)return null;
  const paymentReference=text(options.paymentReference)||text(reference)||"PAYOUT-"+new Date().toISOString().slice(0,10);
  const requestedAmount=options.amount==null?null:num(options.amount);
  const byAgent={};
  selected.forEach(x=>{const t=taxBreakdown(x);(byAgent[x.agentId]??=[]).push({row:x,payable:t.payable})});
  const payoutItems=[];
  let remaining=requestedAmount==null?Infinity:Math.max(0,requestedAmount);
  for(const [agentId,items] of Object.entries(byAgent)){
    for(const item of items){
      if(remaining<=0)break;
      const already=num(item.row.paidAmount);
      const due=Math.max(0,item.payable-already);
      const paid=Math.min(due,remaining);
      if(paid<=0)continue;
      payoutItems.push({commissionId:item.row.id,agentId,amount:paid,payable:item.payable});
      item.row.paidAmount=already+paid;
      item.row.paymentReference=paymentReference;
      item.row.updatedAt=now();
      item.row.status=item.row.paidAmount+0.005>=item.payable?"Paid":"Partially Paid";
      if(item.row.status==="Paid")item.row.paidAt=now();
      remaining-=paid;
    }
  }
  if(!payoutItems.length)return null;
  const payout={id:uid("PAY"),reference:text(reference)||paymentReference,paymentReference,createdAt:now(),currency:"ZAR",commissionIds:[...new Set(payoutItems.map(x=>x.commissionId))],items:payoutItems,amount:payoutItems.reduce((s,x)=>s+x.amount,0),status:"Paid",taxIncluded:true,reversed:false,reconciled:false};
  const ps=payouts();ps.push(payout);save(KEYS.payouts,ps);save(KEYS.ledger,rows);
  audit("payout.created",{payoutId:payout.id,amount:payout.amount,count:payoutItems.length,paymentReference});return payout;
}

function createAgentPayoutBatch(agentId,{reference="",paymentReference="",amount=null}={}){
  const ids=ledger().filter(x=>x.agentId===agentId&&x.status==="Approved").map(x=>x.id);
  return createPayout(ids,reference,{paymentReference,amount});
}
function reversePayout(payoutId,{reason="",actorId="finance-local"}={}){
  const ps=payouts(),p=ps.find(x=>x.id===payoutId);if(!p||p.reversed)return p||null;
  const rows=ledger();
  for(const item of (p.items||[])){
    const row=rows.find(x=>x.id===item.commissionId);if(!row)continue;
    row.paidAmount=Math.max(0,num(row.paidAmount)-num(item.amount));
    const payable=taxBreakdown(row).payable;
    row.status=row.paidAmount<=0?"Approved":row.paidAmount+0.005>=payable?"Paid":"Partially Paid";
    if(row.status!=="Paid")delete row.paidAt;
    row.updatedAt=now();
  }
  p.reversed=true;p.status="Reversed";p.reversedAt=now();p.reversalReason=text(reason)||"Payout reversal";p.reversedBy=text(actorId);
  save(KEYS.payouts,ps);save(KEYS.ledger,rows);audit("payout.reversed",{payoutId,reason:p.reversalReason,actorId});return p;
}
function reconcilePayout(payoutId,{source="manual",externalReference="",amount=null,note=""}={}){
  const ps=payouts(),p=ps.find(x=>x.id===payoutId);if(!p)return null;
  const rec={id:uid("RCN"),payoutId,source:text(source),externalReference:text(externalReference),expectedAmount:num(p.amount),actualAmount:amount==null?num(p.amount):num(amount),difference:(amount==null?num(p.amount):num(amount))-num(p.amount),note:text(note),createdAt:now(),status:"Reconciled"};
  const all=reconciliations();all.push(rec);save(KEYS.reconciliations,all);p.reconciled=true;p.reconciledAt=now();p.reconciliationId=rec.id;save(KEYS.payouts,ps);audit("payout.reconciled",{payoutId,reconciliationId:rec.id,difference:rec.difference,source:rec.source});return rec;
}
function periodCloseReport(periodId){
  const rows=ledger().filter(x=>x.periodId===periodId),ps=payouts().filter(p=>(p.items||[]).some(i=>rows.some(r=>r.id===i.commissionId)));
  const tax=rows.map(r=>taxBreakdown(r));
  return {
    periodId,status:ensurePeriod(periodId).status,count:rows.length,
    gross:rows.reduce((s,x)=>s+num(x.gross),0),adjustments:rows.reduce((s,x)=>s+num(x.adjustmentTotal),0),net:rows.reduce((s,x)=>s+num(x.net),0),
    vat:tax.reduce((s,x)=>s+x.vat,0),withholding:tax.reduce((s,x)=>s+x.withholding,0),payable:tax.reduce((s,x)=>s+x.payable,0),
    paid:ps.filter(p=>!p.reversed).reduce((s,p)=>s+num(p.amount),0),reversedPayouts:ps.filter(p=>p.reversed).reduce((s,p)=>s+num(p.amount),0),
    unreconciledPayouts:ps.filter(p=>!p.reversed&&!p.reconciled).length,generatedAt:now()
  };
}
function remittanceStatement(payoutId){
  const p=payouts().find(x=>x.id===payoutId);if(!p)return null;
  const rows=ledger(),items=(p.items||[]).map(i=>{const row=rows.find(x=>x.id===i.commissionId);return {...i,agentName:row?.agentName||i.agentId,customer:row?.customer||"",opportunity:row?.opportunity||"",periodId:row?.periodId||"",paymentReference:p.paymentReference}});
  return {payout:p,items,total:p.amount,currency:p.currency||"ZAR",generatedAt:now()};
}
function savePlan(plan){
  const rows=plans(),id=text(plan.id)||uid("PLAN"),i=rows.findIndex(x=>x.id===id);
  const rec={id,name:text(plan.name)||"Commission Plan",active:plan.active!==false,basis:text(plan.basis)||"revenue",type:text(plan.type)||"percentage",rate:num(plan.rate),flatAmount:num(plan.flatAmount),tiers:Array.isArray(plan.tiers)?plan.tiers:[],productRules:Array.isArray(plan.productRules)?plan.productRules:[],acceleratorThreshold:num(plan.acceleratorThreshold),acceleratorRate:num(plan.acceleratorRate),agentIds:Array.isArray(plan.agentIds)?plan.agentIds:[],currency:text(plan.currency)||"ZAR",qualification:text(plan.qualification)||"receipt",createdAt:i>=0?rows[i].createdAt:now(),updatedAt:now()};
  if(i>=0)rows[i]=rec;else rows.push(rec);save(KEYS.plans,rows);audit("plan.saved",{planId:id});return rec;
}

function openDispute(commissionId,{reason="",details=""}={}){
  const rows=ledger(),row=rows.find(x=>x.id===commissionId);if(!row)return null;
  const item={id:uid("DSP"),commissionId,agentId:row.agentId,reason:text(reason)||"Commission dispute",details:text(details),status:"Open",createdAt:now(),updatedAt:now()};
  const all=disputes();all.push(item);save(KEYS.disputes,all);
  row.status="On Hold";row.statusReason="Dispute "+item.id;row.updatedAt=now();save(KEYS.ledger,rows);
  audit("dispute.opened",{disputeId:item.id,commissionId});return item;
}
function resolveDispute(disputeId,{resolution="",status="Resolved"}={}){
  const all=disputes(),item=all.find(x=>x.id===disputeId);if(!item)return null;
  item.status=status;item.resolution=text(resolution);item.updatedAt=now();item.resolvedAt=now();save(KEYS.disputes,all);
  audit("dispute.resolved",{disputeId,status});return item;
}
function createRecurring({agentId,customer,description,amount,rate,frequency="monthly",startDate,endDate}={}){
  const item={id:uid("REC"),agentId:text(agentId),customer:text(customer),description:text(description),amount:num(amount),rate:num(rate),frequency:text(frequency)||"monthly",startDate:text(startDate)||new Date().toISOString().slice(0,10),endDate:text(endDate),active:true,createdAt:now(),lastGeneratedAt:null};
  const all=recurring();all.push(item);save(KEYS.recurring,all);audit("recurring.created",{recurringId:item.id,agentId:item.agentId});return item;
}
function generateRecurring(asOf=new Date()){
  const date=asOf instanceof Date?asOf:new Date(asOf), rows=ledger(), agents=global.EasyFileSalesOps?.getAgents?.()||[], generated=[];
  for(const r of recurring().filter(x=>x.active)){
    const start=new Date(r.startDate+"T00:00:00"), end=r.endDate?new Date(r.endDate+"T23:59:59"):null;
    if(date<start||(end&&date>end))continue;
    const period=r.frequency==="quarterly"?date.getFullYear()+"-Q"+(Math.floor(date.getMonth()/3)+1):r.frequency==="annual"?String(date.getFullYear()):date.toISOString().slice(0,7);
    if(rows.some(x=>x.recurringId===r.id&&x.recurringPeriod===period))continue;
    const agent=agents.find(a=>String(a.id)===String(r.agentId));
    const gross=num(r.amount)*num(r.rate)/100;
    const row={id:uid("COM"),recurringId:r.id,recurringPeriod:period,agentId:r.agentId,agentName:agent?.name||r.agentId,customer:r.customer,opportunity:r.description,sourceAmount:num(r.amount),currency:"ZAR",planId:"RECURRING",planName:"Recurring commission",base:num(r.amount),rate:num(r.rate),gross,status:"Pending Approval",qualifiedAt:now(),periodId:periodIdFor(),createdAt:now(),updatedAt:now(),approvals:[],splits:[],adjustmentTotal:0,net:gross};
    rows.push(row);generated.push(row);r.lastGeneratedAt=now();
  }
  save(KEYS.ledger,rows);save(KEYS.recurring,recurring());if(generated.length)audit("recurring.generated",{count:generated.length,asOf:date.toISOString()});return generated;
}
function exportRows(){
  return ledger().map(r=>{const tax=taxBreakdown(r);return {commissionId:r.id,agentId:r.agentId,agentName:r.agentName,customer:r.customer,opportunity:r.opportunity,sourceAmount:r.sourceAmount,rate:r.rate,gross:r.gross,adjustments:r.adjustmentTotal,net:r.net,vat:tax.vat,withholding:tax.withholding,payable:tax.payable,status:r.status,plan:r.planName,periodId:r.periodId,qualifiedAt:r.qualifiedAt,approvedAt:r.approvedAt,paidAt:r.paidAt,payoutId:r.payoutId}});
}

function summary(){
  const rows=ledger();
  return {count:rows.length,pending:rows.filter(x=>x.status==="Pending Approval").reduce((s,x)=>s+num(x.net),0),approved:rows.filter(x=>x.status==="Approved").reduce((s,x)=>s+num(x.net),0),partial:rows.filter(x=>x.status==="Partially Paid").reduce((s,x)=>s+num(x.paidAmount),0),paid:rows.filter(x=>x.status==="Paid").reduce((s,x)=>s+num(x.paidAmount||taxBreakdown(x).payable),0),clawedBack:adjustments().filter(x=>x.type==="Clawback").reduce((s,x)=>s+Math.abs(Math.min(0,num(x.amount))),0),unreconciled:payouts().filter(p=>!p.reversed&&!p.reconciled).length};
}
global.EasyFileCommissions=Object.freeze({KEYS,load,plans,ledger,payouts,adjustments,disputes,recurring,approvalPolicies,periods,evidence,taxProfiles,reconciliations,accountingMappings,financeHandoffs,beneficiaries,paymentRuns,paymentResults,saveBeneficiary,beneficiaryFor,validateBeneficiary,duplicatePaymentRisk,validatePaymentRun,createPaymentRun,approvePaymentRun,exportPaymentRunRows,markPaymentRunExported,importPaymentResults,ensureDefaultPlan,ensureDefaultAccountingMapping,activeAccountingMapping,saveAccountingMapping,journalRows,createFinanceHandoff,financeHandoffUrl,consumeFinanceHandoff,paymentFileRows,ensureDefaultApprovalPolicy,saveApprovalPolicy,activeApprovalPolicy,approvalRequirement,approveCommission,periodIdFor,ensurePeriod,isPeriodLocked,lockPeriod,unlockPeriod,reverseCommission,addEvidence,saveTaxProfile,taxBreakdown,effectivePlan,calculate,splitGross,syncQualified,setStatus,addAdjustment,setSplits,createPayout,createAgentPayoutBatch,reversePayout,reconcilePayout,periodCloseReport,remittanceStatement,savePlan,openDispute,resolveDispute,createRecurring,generateRecurring,exportRows,summary});
})(window);