(function(){
"use strict";
function boot(){
  const api=window.EasyFileSalesOps;if(!api)return;
  api.syncAttributions();

  const hero=document.querySelector(".ea-actions");
  if(hero&&!document.getElementById("btnIntegrationHub")){
    const a=document.createElement("a");
    a.id="btnIntegrationHub";a.className="ea-btn ea-btn-secondary";a.href="easy-agent-integrations.html";
    a.innerHTML='<i class="fa-solid fa-diagram-project"></i>Integration hub';
    hero.insertBefore(a,hero.firstChild);
  }

  const body=document.getElementById("assignmentsBody");
  if(!body)return;

  function enhance(){
    const assignments=api.getAssignments();
    body.querySelectorAll("tr").forEach(row=>{
      const del=row.querySelector("[data-del-assign]");
      if(!del)return;
      const id=del.getAttribute("data-del-assign");
      if(row.querySelector("[data-salesops-actions]"))return;
      const a=assignments.find(x=>String(x.id)===String(id));if(!a)return;
      const cell=del.closest("td");if(!cell)return;
      const wrap=document.createElement("div");
      wrap.dataset.salesopsActions="1";wrap.className="flex flex-wrap gap-1 mt-2";
      [["crm","CRM"],["quote","Quote"],["salesOrder","Order"],["invoice","Invoice"],["receipt","Receipt"]].forEach(([module,label])=>{
        const b=document.createElement("button");b.type="button";b.className="ea-btn ea-btn-secondary";b.style.cssText="min-height:2rem;padding:.35rem .55rem;font-size:.72rem";
        b.textContent=label;
        b.addEventListener("click",()=>{
          api.syncAttributions();
          const h=api.createHandoff({module,agentId:a.agentId,assignmentId:a.id,customer:a.customer||a.account,opportunity:a.opportunity||a.account,amount:a.value,currency:a.currency||"ZAR"});
          location.href=api.handoffUrl(h);
        });
        wrap.appendChild(b);
      });
      cell.appendChild(wrap);
    });
  }
  const obs=new MutationObserver(()=>requestAnimationFrame(enhance));obs.observe(body,{childList:true,subtree:true});enhance();
  window.addEventListener("storage",e=>{if([api.KEYS.assignments,api.KEYS.agents].includes(e.key)){api.syncAttributions();enhance()}});
}
if(document.readyState==="loading")document.addEventListener("DOMContentLoaded",boot,{once:true});else boot();
})();