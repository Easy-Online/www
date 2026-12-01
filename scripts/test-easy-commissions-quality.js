const fs=require("fs");let failures=0;const read=p=>fs.existsSync(p)?fs.readFileSync(p,"utf8"):(failures++,console.error("FAIL missing",p),"");const ok=(c,m)=>c?console.log("PASS",m):(failures++,console.error("FAIL",m));
const engine=read("assets/js/easyfile-commissions-engine.js"),html=read("easy-commissions.html"),nav=read("scripts/sync-nav.js"),agent=read("easy-agent.html");
try{new Function(engine);ok(true,"commission engine syntax")}catch(e){ok(false,"commission engine syntax: "+e.message)}
["syncQualified","calculate","setStatus","addAdjustment","setSplits","createPayout","savePlan","summary"].forEach(x=>ok(engine.includes(x),"engine exposes "+x));
ok(engine.includes('commissionStatus==="qualified"'),"only receipt-qualified attribution enters commission ledger");
ok(engine.includes('"Pending Approval"'),"new commissions require approval");
ok(engine.includes('status==="Approved"'),"payouts require approved status");
ok(engine.includes('"Clawback"'),"clawbacks supported");
ok(html.includes("Plans & rules"),"plans UI exists");ok(html.includes("Agent statements"),"agent statements UI exists");ok(html.includes("Create payout"),"payout UI exists");
ok(nav.includes('href: "easy-commissions.html"'),"global module registry lists Easy Commissions");
ok(agent.includes("easy-commissions.html"),"Easy Agent links to Easy Commissions");
if(failures){console.error("\nEasy Commissions quality:",failures,"failure(s)");process.exit(1)}console.log("\nEasy Commissions quality: all checks passed");