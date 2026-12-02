(function () {
  "use strict";

  const TICKET_KEY = "easy.connect.sync.ticket";
  const SESSION_KEY = "easy.connect.sync.session";
  const BASE_KEY = "easy.connect.sync.base";
  const PENDING_KEY = "easy.connect.pendingProjection";
  const current = (location.pathname.split("/").pop() || "").toLowerCase();
  const supported = new Set(["easy-crm.html","easy-sales-order.html","easy-inventory.html"]);
  if (!supported.has(current)) return;

  const params = new URLSearchParams(location.search);
  const requestedId = params.get("easyConnectProjection");
  if (!requestedId) return;

  const pendingRaw = sessionStorage.getItem(PENDING_KEY);
  if (!pendingRaw) return;

  let pending;
  try { pending = JSON.parse(pendingRaw); }
  catch { return; }

  let projection = pending?.projection;
  if (!projection || projection.id !== requestedId) return;

  const ticket = sessionStorage.getItem(TICKET_KEY) || "";
  const sessionId = sessionStorage.getItem(SESSION_KEY) || "";
  const base = String(pending.adapterBase || sessionStorage.getItem(BASE_KEY) || "").replace(/\/+$/, "");
  if (!ticket || !sessionId || !base) {
    notify("Easy Connect sync session is missing or expired. Return to Easy Connect and authenticate again.");
    return;
  }

  setTimeout(runImport, 50);

  async function runImport() {
    let existing = findExistingLocal(projection);
    if (!existing) {
      const label = projectionLabel(projection);
      const approved = confirm("Import " + label + " into " + moduleLabel(current) + "?\n\nThis writes only to this browser's EasyFile storage.");
      if (!approved) {
        await release().catch(() => {});
        clearPending();
        removeProjectionQuery();
        return;
      }
    }

    let localWriteOccurred = false;
    try {
      const renewed = await renewClaim();
      projection = renewed.projection;
      pending.projection = projection;
      sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));

      existing = findExistingLocal(projection);
      const result = existing || importProjection(projection);
      localWriteOccurred = !existing;
      await complete(result.id, result.module);
      clearPending();
      notify("Easy Connect import completed: " + result.id);
      removeProjectionQuery(true);
    } catch (error) {
      console.error("Easy Connect projection import failed", error);
      notify("Easy Connect import was not completed: " + error.message);
      if (localWriteOccurred) {
        sessionStorage.setItem(PENDING_KEY, JSON.stringify(pending));
        removeProjectionQuery(true);
      }
    }
  }

  function importProjection(item) {
    if (current === "easy-crm.html" && item.projectionType === "crm-contact") return importCRM(item);
    if (current === "easy-sales-order.html" && item.projectionType === "sales-order") return importSalesOrder(item);
    if (current === "easy-inventory.html" && item.projectionType === "inventory-item") return importInventory(item);
    throw new Error("This projection does not match the current EasyFile module.");
  }

  function findExistingLocal(item) {
    if (current === "easy-crm.html") {
      const contacts = readJson("easy.crm.v2", []);
      const found = contacts.find(record => record.easyConnectProjectionId === item.id);
      return found ? { id:String(found.id), module:"easy-crm" } : null;
    }

    if (current === "easy-sales-order.html") {
      const history = readJson("easy.salesorder.history.v3", []);
      const found = history.find(record => record.easyConnectProjectionId === item.id);
      return found ? { id:String(found.fields?.orderNumber || item.id), module:"easy-sales-order" } : null;
    }

    if (current === "easy-inventory.html") {
      const inventory = readJson("easy.inventory.v2", []);
      const found = inventory.find(record => record.easyConnectProjectionId === item.id);
      return found ? { id:String(found.easyConnectGroupId || item.id), module:"easy-inventory" } : null;
    }
    return null;
  }

  function importCRM(item) {
    const contacts = readJson("easy.crm.v2", []);
    const data = item.data || {};
    const now = new Date().toISOString();
    let id = Date.now();
    const used = new Set(contacts.map(contact => Number(contact.id)));
    while (used.has(id)) id += 1;

    const name = String(data.displayName || [data.firstName, data.lastName].filter(Boolean).join(" ") || data.email || "Shopify customer").trim();
    const contact = {
      id,
      name,
      company:"Shopify",
      email:String(data.email || "").trim(),
      phone:String(data.phone || "").trim(),
      status:"Lead",
      stage:"New lead",
      followup:"",
      revenue:0,
      probability:10,
      tags:["Shopify","Easy Connect"],
      notes:"Imported from Shopify via Easy Connect. Source: " + String(data.externalCustomerId || item.source?.id || ""),
      updatedAt:now,
      createdAt:now,
      easyConnectProjectionId:item.id,
      easyConnectSource:item.source || null
    };
    contacts.unshift(contact);
    writeJson("easy.crm.v2", contacts);

    const activity = readJson("easy.crm.activity.v1", []);
    activity.unshift({
      ts:now,
      contactId:id,
      contactName:name,
      event:"Imported",
      note:"Imported from Shopify via Easy Connect"
    });
    writeJson("easy.crm.activity.v1", activity.slice(0,30));

    return { id:String(id), module:"easy-crm" };
  }

  function importSalesOrder(item) {
    const data = item.data || {};
    const sourceCurrency = String(data.currency || "ZAR").trim().toUpperCase();
    if (!["ZAR","USD","EUR","GBP"].includes(sourceCurrency)) {
      throw new Error("Easy Sales Order does not support Shopify currency " + sourceCurrency + ". Map or convert the currency before importing.");
    }
    const history = readJson("easy.salesorder.history.v3", []);
    const existing = history.find(record => record.easyConnectProjectionId === item.id);
    if (existing) return { id:String(existing.fields?.orderNumber || item.id), module:"easy-sales-order" };

    const orderNumber = uniqueOrderNumber(String(data.orderNumber || ""), history, item);
    const now = new Date().toISOString();
    const today = localDate();
    const baseItems = Array.isArray(data.items) ? data.items.map(line => ({
      sku:String(line.sku || "").trim(),
      desc:String(line.title || line.sku || "Shopify item").trim(),
      qty:Math.max(Number(line.quantity || 0), 0),
      unit:"ea",
      price:Math.max(Number(line.price || 0), 0),
      disc:discountPercent(line)
    })) : [];

    if (!baseItems.length) throw new Error("Shopify sales-order projection has no line items.");

    const sourceSubtotal = numericOr(data.subtotal, NaN);
    const sourceTax = Math.max(numericOr(data.tax, 0), 0);
    const sourceTotal = numericOr(data.total, NaN);
    const lineNet = baseItems.reduce((sum, line) => sum + line.qty * line.price * (1 - line.disc / 100), 0);
    const resolvedSubtotal = Number.isFinite(sourceSubtotal) ? Math.max(sourceSubtotal, 0) : lineNet;
    const overallDiscount = lineNet > 0 ? Math.max(0, Math.min(100, (lineNet - resolvedSubtotal) / lineNet * 100)) : 0;
    const effectiveVat = resolvedSubtotal > 0 ? Math.max(0, Math.min(100, sourceTax / resolvedSubtotal * 100)) : 0;
    const derivedShipping = Number.isFinite(sourceTotal) ? Math.max(0, sourceTotal - resolvedSubtotal - sourceTax) : 0;
    const shipping = Math.max(numericOr(data.shipping, derivedShipping), 0);
    const items = baseItems.map(line => ({ ...line, vat:effectiveVat }));

    const fields = {
      customerCompany:String(data.customerEmail || "Shopify customer"),
      customerContact:String(data.customerEmail || ""),
      customerEmail:String(data.customerEmail || ""),
      customerPhone:"",
      billingAddress:"",
      customerVat:"",
      deliveryAddress:"",
      deliveryMethod:"Courier",
      trackingNumber:"",
      sameAsBilling:true,
      orderNumber,
      customerReference:String(data.externalOrderId || item.source?.id || ""),
      salesperson:"",
      orderDate:today,
      deliveryDate:today,
      orderStatus:"Draft",
      currency:sourceCurrency,
      paymentTerms:"",
      priceList:"",
      notes:[
        "Imported from Shopify via Easy Connect.",
        "Shopify financial status: " + String(data.financialStatus || "unknown"),
        "Shopify fulfilment status: " + String(data.fulfilmentStatus || "unknown"),
        "Shopify subtotal: " + String(data.subtotal || ""),
        "Shopify tax: " + String(data.tax || ""),
        "Shopify shipping: " + String(data.shipping || shipping),
        "Shopify total: " + String(data.total || "")
      ].join("\n"),
      terms:"",
      overallDiscount:String(overallDiscount),
      shipping:String(shipping),
      defaultVat:String(effectiveVat)
    };

    const record = {
      version:3,
      savedAt:now,
      fields,
      items,
      totals:projectionTotals(data, items),
      easyConnectProjectionId:item.id,
      easyConnectSource:item.source || null
    };

    history.unshift(record);
    writeJson("easy.salesorder.history.v3", history.slice(0,75));
    writeJson("easy.salesorder.draft.v3", record);
    return { id:orderNumber, module:"easy-sales-order" };
  }

  function importInventory(item) {
    const data = item.data || {};
    const inventory = readJson("easy.inventory.v2", []);
    const groupId = "ECI-" + String(item.id).replace(/[^a-z0-9]/gi,"").slice(-16).toUpperCase();
    const existing = inventory.find(record => record.easyConnectProjectionId === item.id);
    if (existing) return { id:String(existing.easyConnectGroupId || groupId), module:"easy-inventory" };

    const variants = Array.isArray(data.variants) && data.variants.length ? data.variants : [{
      id:String(data.externalProductId || item.source?.id || ""),
      sku:"",
      title:data.title || "Default",
      price:"0",
      inventoryQuantity:0
    }];

    const reservedSkus = new Set(inventory.map(record => String(record.sku || "").trim().toUpperCase()).filter(Boolean));
    const additions = variants.map((variant, index) => {
      const sku = chooseSku(variant, data, item, index, reservedSkus, variants.length);
      reservedSkus.add(sku);
      return {
        sku,
        name:String(data.title || "Shopify product") + (variant.title && variant.title !== "Default Title" ? " — " + String(variant.title) : ""),
        category:String(data.productType || data.vendor || "Shopify"),
        cost:0,
        price:Math.max(Number(variant.price || 0), 0),
        stock:Math.max(Math.floor(Number(variant.inventoryQuantity || 0)), 0),
        reorder:5,
        easyConnectProjectionId:item.id,
        easyConnectGroupId:groupId,
        easyConnectVariantId:String(variant.id || ""),
        easyConnectSource:item.source || null
      };
    });

    inventory.push(...additions);
    writeJson("easy.inventory.v2", inventory);
    return { id:groupId, module:"easy-inventory" };
  }

  function chooseSku(variant, data, item, index, reservedSkus, variantCount) {
    const explicit = String(variant.sku || "").trim().toUpperCase();
    const handle = String(data.handle || "").trim().toUpperCase().replace(/[^A-Z0-9_-]+/g,"-");
    const sourceTail = String(item.source?.id || item.id).split("/").pop().replace(/[^A-Z0-9]+/gi,"").toUpperCase();
    const base = explicit || (handle ? handle + (variantCount > 1 ? "-" + (index + 1) : "") : "") ||
      ("SHOPIFY-" + sourceTail + (index ? "-" + (index + 1) : ""));

    let sku = base || ("SHOPIFY-" + Date.now() + "-" + (index + 1));
    let suffix = 2;
    while (reservedSkus.has(sku)) {
      sku = base + "-EC" + suffix;
      suffix += 1;
      if (suffix > 1000) throw new Error("Unable to allocate a unique inventory SKU for variant " + (index + 1));
    }
    return sku;
  }

  function uniqueOrderNumber(preferred, history, item) {
    const base = preferred.trim() || ("SHOP-" + String(item.source?.id || item.id).split("/").pop());
    const takenByOther = value => history.some(record =>
      String(record.fields?.orderNumber || "") === value && record.easyConnectProjectionId !== item.id
    );
    if (!takenByOther(base)) return base;
    let index = 1;
    while (takenByOther(base + "-EC" + index)) index += 1;
    return base + "-EC" + index;
  }

  function discountPercent(line) {
    const qty = Math.max(Number(line.quantity || 0), 0);
    const price = Math.max(Number(line.price || 0), 0);
    const discount = Math.max(Number(line.totalDiscount || 0), 0);
    const gross = qty * price;
    return gross > 0 ? Math.min(100, discount / gross * 100) : 0;
  }

  function projectionTotals(data, items) {
    const gross = items.reduce((sum, line) => sum + line.qty * line.price, 0);
    const lineDiscount = items.reduce((sum, line) => sum + (line.qty * line.price * line.disc / 100), 0);
    const subtotal = numericOr(data.subtotal, gross - lineDiscount);
    const vat = numericOr(data.tax, 0);
    const grand = numericOr(data.total, subtotal + vat);
    return { gross, lineDiscount, overallDiscount:0, subtotal, vat, shipping:Math.max(0, grand - subtotal - vat), grand };
  }

  async function renewClaim() {
    const response = await fetch(base + "/projections/claim", {
      method:"POST",
      headers:{
        accept:"application/json",
        "content-type":"application/json",
        "x-easyfile-session-id":sessionId,
        "x-easyfile-sync-ticket":ticket
      },
      body:JSON.stringify({ id:projection.id, partitionKey:projection.partitionKey })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.projection) {
      throw new Error(body.message || body.error || "Projection claim could not be renewed.");
    }
    return body;
  }

  async function complete(easyFileId, module) {
    const response = await fetch(base + "/projections/complete", {
      method:"POST",
      headers:{
        accept:"application/json",
        "content-type":"application/json",
        "x-easyfile-session-id":sessionId,
        "x-easyfile-sync-ticket":ticket
      },
      body:JSON.stringify({
        id:projection.id,
        partitionKey:projection.partitionKey,
        easyFileId,
        module
      })
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || body.error || ("HTTP " + response.status));
    return body;
  }

  async function release() {
    const response = await fetch(base + "/projections/release", {
      method:"POST",
      headers:{
        accept:"application/json",
        "content-type":"application/json",
        "x-easyfile-session-id":sessionId,
        "x-easyfile-sync-ticket":ticket
      },
      body:JSON.stringify({ id:projection.id, partitionKey:projection.partitionKey })
    });
    if (!response.ok) throw new Error("Projection release failed");
  }

  function clearPending() {
    sessionStorage.removeItem(PENDING_KEY);
  }

  function removeProjectionQuery(reload = false) {
    const url = new URL(location.href);
    url.searchParams.delete("easyConnectProjection");
    if (reload) location.replace(url.pathname + (url.search ? url.search : "") + (url.hash || ""));
    else history.replaceState({}, "", url.pathname + (url.search ? url.search : "") + (url.hash || ""));
  }

  function readJson(key, fallback) {
    try {
      const value = JSON.parse(localStorage.getItem(key) || JSON.stringify(fallback));
      return value ?? fallback;
    } catch {
      return fallback;
    }
  }

  function writeJson(key, value) {
    localStorage.setItem(key, JSON.stringify(value));
  }

  function projectionLabel(item) {
    const data = item.data || {};
    if (item.projectionType === "crm-contact") return "Shopify customer " + (data.displayName || data.email || "");
    if (item.projectionType === "sales-order") return "Shopify order " + (data.orderNumber || "");
    if (item.projectionType === "inventory-item") return "Shopify product " + (data.title || "");
    return "Easy Connect projection";
  }

  function moduleLabel(page) {
    if (page === "easy-crm.html") return "Easy CRM";
    if (page === "easy-sales-order.html") return "Easy Sales Order";
    if (page === "easy-inventory.html") return "Easy Inventory";
    return "EasyFile";
  }

  function numericOr(value, fallback) {
    const number = Number(value);
    return Number.isFinite(number) ? number : fallback;
  }

  function localDate() {
    const date = new Date();
    const local = new Date(date.getTime() - date.getTimezoneOffset() * 60000);
    return local.toISOString().slice(0,10);
  }

  function notify(message) {
    if (typeof window.toast === "function") {
      try { window.toast("Easy Connect", message); return; } catch {}
    }
    alert(message);
  }
})();