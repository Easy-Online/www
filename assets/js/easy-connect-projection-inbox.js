(function () {
  "use strict";

  const TOKEN_KEY = "easy.connect.sync.ticket";
  const SESSION_KEY = "easy.connect.sync.session";
  const BASE_KEY = "easy.connect.sync.base";
  const PENDING_KEY = "easy.connect.pendingProjection";

  const tokenInput = document.getElementById("projectionSyncToken");
  const authButton = document.getElementById("btnProjectionAuth");
  const refreshButton = document.getElementById("btnProjectionRefresh");
  const statusNode = document.getElementById("projectionSyncStatus");
  const rows = document.getElementById("projectionRows");
  const countNode = document.getElementById("projectionReadyCount");

  if (!tokenInput || !authButton || !refreshButton || !statusNode || !rows) return;

  function sessionId() {
    let value = sessionStorage.getItem(SESSION_KEY);
    if (!value) {
      if (!globalThis.crypto?.getRandomValues) throw new Error("Secure browser randomness is required for EasyFile sync.");
      if (globalThis.crypto.randomUUID) value = globalThis.crypto.randomUUID();
      else {
        const bytes = new Uint8Array(16);
        globalThis.crypto.getRandomValues(bytes);
        value = "session-" + Array.from(bytes, byte => byte.toString(16).padStart(2, "0")).join("");
      }
      sessionStorage.setItem(SESSION_KEY, value);
    }
    return value;
  }

  function adapterBase() {
    const ids = ["shopifyApiBase", "d365ApiBase", "bcApiBase"];
    for (const id of ids) {
      const value = String(document.getElementById(id)?.value || "").trim().replace(/\/+$/, "");
      if (value) return value;
    }
    try {
      const state = JSON.parse(localStorage.getItem("easyfile.easyconnect.v1") || "{}");
      return String(state.shopifyApiBase || state.d365ApiBase || state.bcApiBase || "").trim().replace(/\/+$/, "");
    } catch {
      return "";
    }
  }

  async function authenticate() {
    const base = adapterBase();
    const rawToken = tokenInput.value.trim();
    if (!base) throw new Error("Configure a secure adapter endpoint first.");
    if (!rawToken) throw new Error("Enter the EasyFile sync access token.");

    setStatus("Authenticating…", "status-warn");
    const response = await fetch(base + "/projection-session", {
      method:"POST",
      headers:{
        accept:"application/json",
        authorization:"Bearer " + rawToken,
        "x-easyfile-session-id":sessionId()
      }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok || !body.ticket) throw new Error(body.message || body.error || "Projection session authentication failed");

    sessionStorage.setItem(TOKEN_KEY, body.ticket);
    sessionStorage.setItem(BASE_KEY, base);
    tokenInput.value = "";
    setStatus("Authenticated", "status-on");
    await load();
  }

  function headers(json = false) {
    const ticket = sessionStorage.getItem(TOKEN_KEY) || "";
    const result = {
      accept:"application/json",
      "x-easyfile-session-id":sessionId(),
      "x-easyfile-sync-ticket":ticket
    };
    if (json) result["content-type"] = "application/json";
    return result;
  }

  async function api(path, options = {}) {
    const base = adapterBase() || sessionStorage.getItem(BASE_KEY) || "";
    if (!base) throw new Error("Configure a secure adapter endpoint first.");
    if (!sessionStorage.getItem(TOKEN_KEY)) throw new Error("Authenticate this EasyFile sync session first.");

    const response = await fetch(base + path, {
      ...options,
      headers:{ ...headers(Boolean(options.body)), ...(options.headers || {}) }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) {
      if (response.status === 401) {
        sessionStorage.removeItem(TOKEN_KEY);
        setStatus("Session expired", "status-error");
      }
      throw new Error(body.message || body.error || ("HTTP " + response.status));
    }
    return body;
  }

  async function load() {
    setStatus("Loading…", "status-warn");
    try {
      const body = await api("/projections?limit=100");
      const projections = Array.isArray(body.projections) ? body.projections : [];
      render(projections);
      setStatus("Connected", "status-on");
    } catch (error) {
      setStatus("Unavailable", "status-error");
      rows.innerHTML = '<tr><td colspan="6" class="text-center text-gray-500">' + esc(error.message) + '</td></tr>';
    }
  }

  function render(projections) {
    if (countNode) countNode.textContent = String(projections.length);
    rows.innerHTML = projections.length ? projections.map(projection => {
      const target = targetFor(projection.projectionType);
      const claimed = projection.status === "claimed" && projection.claim?.sessionId === sessionId();
      return '<tr>' +
        '<td><strong>' + esc(labelFor(projection.projectionType)) + '</strong><br><span class="text-xs text-gray-500">' + esc(projection.source?.tenant || "") + '</span></td>' +
        '<td class="font-mono text-xs">' + esc(shortId(projection.source?.id || "")) + '</td>' +
        '<td>' + summary(projection) + '</td>' +
        '<td><span class="ec-status ' + (claimed ? "status-warn" : "status-on") + '">' + (claimed ? "Claimed here" : "Ready") + '</span></td>' +
        '<td>' + esc(dateText(projection.updatedAt || projection.createdAt)) + '</td>' +
        '<td><button type="button" class="ec-btn ec-btn-primary" data-projection-id="' + escAttr(projection.id) + '" data-partition-key="' + escAttr(projection.partitionKey || "") + '" data-target="' + escAttr(target) + '">' + (claimed ? "Resume" : "Claim & open") + '</button></td>' +
        '</tr>';
    }).join("") : '<tr><td colspan="6" class="text-center text-gray-500">No ready projections.</td></tr>';

    rows.querySelectorAll("[data-projection-id]").forEach(button => {
      button.addEventListener("click", () => claimAndOpen(button));
    });
  }

  async function claimAndOpen(button) {
    const id = button.dataset.projectionId || "";
    const partitionKey = button.dataset.partitionKey || "";
    const target = button.dataset.target || "";
    if (!target) {
      setStatus("Unsupported projection type", "status-error");
      return;
    }
    button.disabled = true;
    setStatus("Claiming…", "status-warn");
    try {
      const body = await api("/projections/claim", {
        method:"POST",
        body:JSON.stringify({ id, partitionKey })
      });
      sessionStorage.setItem(PENDING_KEY, JSON.stringify({
        projection:body.projection,
        adapterBase:adapterBase() || sessionStorage.getItem(BASE_KEY) || ""
      }));
      sessionStorage.setItem(BASE_KEY, adapterBase() || sessionStorage.getItem(BASE_KEY) || "");
      location.href = target + "?easyConnectProjection=" + encodeURIComponent(id);
    } catch (error) {
      button.disabled = false;
      setStatus(error.message, "status-error");
    }
  }

  function targetFor(type) {
    if (type === "crm-contact") return "easy-crm.html";
    if (type === "sales-order") return "easy-sales-order.html";
    if (type === "inventory-item") return "easy-inventory.html";
    return "";
  }

  function labelFor(type) {
    if (type === "crm-contact") return "CRM contact";
    if (type === "sales-order") return "Sales order";
    if (type === "inventory-item") return "Inventory item";
    return type || "Projection";
  }

  function summary(projection) {
    const data = projection.data || {};
    if (projection.projectionType === "crm-contact") return esc(data.displayName || data.email || "Shopify customer");
    if (projection.projectionType === "sales-order") return esc((data.orderNumber || "Shopify order") + " · " + (data.currency || "") + " " + (data.total || ""));
    if (projection.projectionType === "inventory-item") return esc(data.title || "Shopify product");
    return "";
  }

  function setStatus(text, className) {
    statusNode.className = "ec-status " + className;
    statusNode.textContent = text;
  }

  function dateText(value) {
    const date = new Date(value || "");
    return Number.isNaN(date.getTime()) ? String(value || "") : date.toLocaleString();
  }

  function shortId(value) {
    const text = String(value || "");
    return text.length > 40 ? text.slice(0, 17) + "…" + text.slice(-15) : text;
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
    }[character]));
  }

  function escAttr(value) {
    return esc(value);
  }

  authButton.addEventListener("click", () => authenticate().catch(error => setStatus(error.message, "status-error")));
  refreshButton.addEventListener("click", load);

  if (sessionStorage.getItem(TOKEN_KEY)) {
    setStatus("Session available", "status-on");
    load();
  }
})();