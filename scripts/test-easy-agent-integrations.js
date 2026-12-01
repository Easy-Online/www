const fs = require("fs");
const path = require("path");

const ROOT = path.resolve(__dirname, "..");
let failures = 0;

function read(file) {
  const p = path.join(ROOT, file);
  if (!fs.existsSync(p)) {
    console.error("FAIL missing:", file);
    failures++;
    return "";
  }
  return fs.readFileSync(p, "utf8");
}
function ok(condition, message) {
  if (condition) console.log("PASS", message);
  else { console.error("FAIL", message); failures++; }
}
function parseJs(file) {
  const source = read(file);
  if (!source) return;
  try { new Function(source); console.log("PASS JS syntax", file); }
  catch (e) { console.error("FAIL JS syntax", file, e.message); failures++; }
}

const integration = read("assets/js/easyfile-sales-ops-integration.js");
const receiver = read("assets/js/easyfile-sales-ops-receiver.js");
const agentBridge = read("assets/js/easyfile-agent-integration-bridge.js");
const agent = read("easy-agent.html");
const hub = read("easy-agent-integrations.html");

parseJs("assets/js/easyfile-sales-ops-integration.js");
parseJs("assets/js/easyfile-sales-ops-receiver.js");
parseJs("assets/js/easyfile-agent-integration-bridge.js");

[
  "easy-agent.html",
  "easy-crm.html",
  "easy-quote.html",
  "easy-sales-order.html",
  "easy-invoice.html",
  "easy-receipt.html"
].forEach((file) => {
  const html = read(file);
  ok(html.includes('assets/js/easyfile-sales-ops-integration.js'), file + " loads sales-ops contract");
});

["easy-crm.html","easy-quote.html","easy-sales-order.html","easy-invoice.html","easy-receipt.html"].forEach((file) => {
  const html = read(file);
  ok(html.includes('assets/js/easyfile-sales-ops-receiver.js'), file + " loads context receiver");
});

ok(agent.includes('assets/js/easyfile-agent-integration-bridge.js'), "Easy Agent loads integration bridge");
ok((agent.match(/<div class="easyfile-nav no-print">/g) || []).length === 1, "Easy Agent has one global-nav placeholder");
ok(agentBridge.includes("easy-agent-integrations.html"), "Easy Agent exposes Integration Hub");
ok(agentBridge.includes('"quote","Quote"') && agentBridge.includes('"receipt","Receipt"'), "Easy Agent offers quote-to-receipt handoffs");

[
  "syncAttributions",
  "updateAttributionByAssignment",
  "qualifyByAssignment",
  "createHandoff",
  "handoffUrl",
  "consumeContext",
  "integrationSummary"
].forEach((api) => ok(integration.includes(api), "contract exposes " + api));

ok(receiver.includes('p==="easy-receipt.html"'), "receipt-specific bridge is present");
ok(receiver.includes('qualifyByAssignment(ctx.assignmentId,"receipt-saved")'), "receipt save qualifies attributed commission");
ok(receiver.includes("if(!el||!(\"value\" in el)||el.value)"), "handoff does not overwrite populated form values");

ok(hub.includes("Sales attribution chain"), "Integration Hub renders attribution chain");
ok(hub.includes("Pending handoffs"), "Integration Hub exposes handoff health");
ok(hub.includes("Commission ready"), "Integration Hub exposes commission readiness");

const doc = read("docs/easy-agent-sales-ops-integration.md");
ok(doc.includes("Agent -> CRM lead/customer -> Opportunity -> Quote -> Sales Order -> Invoice -> Receipt/payment"), "architecture documentation preserves canonical flow");

if (failures) {
  console.error("\nEasy Agent integration quality: " + failures + " failure(s)");
  process.exit(1);
}
console.log("\nEasy Agent integration quality: all checks passed");
