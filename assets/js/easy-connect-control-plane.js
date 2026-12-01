(function () {
  "use strict";

  const tokenInput = document.getElementById("operatorToken");
  const refreshButton = document.getElementById("btnControlRefresh");
  const status = document.getElementById("controlPlaneStatus");
  const mappingRows = document.getElementById("controlMappingRows");
  const exceptionRows = document.getElementById("controlExceptionRows");
  const mappingForm = document.getElementById("mappingForm");
  const selectedMapping = document.getElementById("selectedMapping");
  const mappingProvider = document.getElementById("mappingProvider");
  const mappingTargetId = document.getElementById("mappingTargetId");
  const mappingTargetNumber = document.getElementById("mappingTargetNumber");

  if (!tokenInput || !refreshButton || !mappingRows || !exceptionRows || !mappingForm) return;

  let snapshot = null;
  let activeMapping = null;

  function adapterBase() {
    const ids = ["shopifyApiBase", "d365ApiBase", "bcApiBase"];
    for (const id of ids) {
      const value = String(document.getElementById(id)?.value || "").trim().replace(/\/+$/, "");
      if (value) return value;
    }
    return "";
  }

  function authHeaders(json = false) {
    const token = tokenInput.value.trim();
    const headers = { accept: "application/json" };
    if (token) headers.authorization = "Bearer " + token;
    if (json) headers["content-type"] = "application/json";
    return headers;
  }

  async function api(path, options = {}) {
    const base = adapterBase();
    if (!base) throw new Error("Configure a secure adapter endpoint first.");
    if (!tokenInput.value.trim()) throw new Error("Enter an operator access token for this session.");
    const response = await fetch(base + path, {
      ...options,
      headers: { ...authHeaders(Boolean(options.body)), ...(options.headers || {}) }
    });
    const body = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(body.message || body.error || ("HTTP " + response.status));
    return body;
  }

  async function load() {
    setStatus("Loading…", "status-warn");
    try {
      snapshot = await api("/control-plane");
      render(snapshot);
      setStatus("Connected", "status-on");
    } catch (error) {
      setStatus("Unavailable", "status-error");
      setEmpty(mappingRows, 6, error.message);
      setEmpty(exceptionRows, 6, error.message);
    }
  }

  function render(data) {
    const counts = data.counts || {};
    setText("controlMappings", counts.mappings || 0);
    setText("controlUnresolved", counts.unresolved || 0);
    setText("controlProjections", counts.projections || 0);
    setText("controlExceptions", (counts.failed || 0) + (counts.deadLettered || 0) + (counts.retrying || 0));

    const mappings = Array.isArray(data.mappings) ? data.mappings : [];
    mappingRows.innerHTML = mappings.length ? mappings.map(renderMapping).join("") :
      '<tr><td colspan="6" class="text-center text-gray-500">No entity mappings yet.</td></tr>';

    const exceptions = Array.isArray(data.exceptions) ? data.exceptions : [];
    exceptionRows.innerHTML = exceptions.length ? exceptions.map(renderException).join("") :
      '<tr><td colspan="6" class="text-center text-gray-500">No failed, retrying or dead-lettered events.</td></tr>';

    mappingRows.querySelectorAll("[data-map-id]").forEach(button => {
      button.addEventListener("click", () => chooseMapping(button.dataset.mapId));
    });
    exceptionRows.querySelectorAll("[data-retry-id]").forEach(button => {
      button.addEventListener("click", () => retryEvent(button.dataset.retryId, button.dataset.partitionKey));
    });
  }

  function renderMapping(link) {
    const source = link.source || {};
    const targets = link.targets || {};
    const type = String(source.entityType || "").toLowerCase();
    const targetText = [
      targetLabel("EasyFile", targets.easyFile),
      targetLabel("D365", targets.dynamics365),
      targetLabel(type === "customer" ? "BC customer" : "BC", type === "customer" ? targets.businessCentralCustomer : targets.businessCentral)
    ].join("<br>");
    const resolved = isMappingResolved(link);
    return '<tr>' +
      '<td><strong>' + esc(source.entityType || "entity") + '</strong><br><span class="text-xs text-gray-500">' + esc(source.tenant || "") + '</span></td>' +
      '<td class="font-mono text-xs">' + esc(shortId(source.id || "")) + '</td>' +
      '<td>' + targetText + '</td>' +
      '<td><span class="ec-status ' + (resolved ? "status-on" : "status-warn") + '">' + (resolved ? "Resolved" : "Needs mapping") + '</span></td>' +
      '<td>' + esc(dateText(link.updatedAt)) + '</td>' +
      '<td><button type="button" class="ec-btn ec-btn-outline" data-map-id="' + escAttr(link.id) + '">Map</button></td>' +
      '</tr>';
  }

  function renderException(event) {
    const processing = event.processing || {};
    return '<tr>' +
      '<td><strong>' + esc(event.entity || "Event") + '</strong><br><span class="text-xs text-gray-500">' + esc(event.topic || "") + '</span></td>' +
      '<td class="font-mono text-xs">' + esc(shortId(event.sourceId || event.id || "")) + '</td>' +
      '<td><span class="ec-status ' + exceptionClass(event.status) + '">' + esc(event.status || "unknown") + '</span></td>' +
      '<td>' + esc(processing.reason || event.error?.name || "") + '</td>' +
      '<td>' + esc(dateText(event.updated)) + '</td>' +
      '<td><button type="button" class="ec-btn ec-btn-outline" data-retry-id="' + escAttr(event.id || "") + '" data-partition-key="' + escAttr(event.partitionKey || "") + '">Retry</button></td>' +
      '</tr>';
  }

  function chooseMapping(id) {
    activeMapping = (snapshot?.mappings || []).find(item => item.id === id) || null;
    if (!activeMapping) return;
    const source = activeMapping.source || {};
    selectedMapping.textContent = (source.entityType || "entity") + " · " + shortId(source.id || "");
    mappingTargetId.value = "";
    mappingTargetNumber.value = "";
    mappingTargetId.focus();
  }

  async function submitMapping(event) {
    event.preventDefault();
    if (!activeMapping) {
      setStatus("Select a mapping first", "status-warn");
      return;
    }
    const provider = mappingProvider.value;
    const targetId = mappingTargetId.value.trim();
    const number = mappingTargetNumber.value.trim();
    setStatus("Saving mapping…", "status-warn");
    try {
      await api("/control-plane/mappings", {
        method: "POST",
        body: JSON.stringify({
          id: activeMapping.id,
          partitionKey: activeMapping.partitionKey,
          provider,
          target: targetId ? { id: targetId, ...(number ? { number } : {}) } : null
        })
      });
      mappingTargetId.value = "";
      mappingTargetNumber.value = "";
      await load();
    } catch (error) {
      setStatus(error.message, "status-error");
    }
  }

  async function retryEvent(id, partitionKey) {
    setStatus("Queueing retry…", "status-warn");
    try {
      await api("/control-plane/retry", {
        method: "POST",
        body: JSON.stringify({ id, partitionKey })
      });
      await load();
    } catch (error) {
      setStatus(error.message, "status-error");
    }
  }

  function isMappingResolved(link) {
    const targets = link?.targets || {};
    const type = String(link?.source?.entityType || "").toLowerCase();
    if (type === "customer") return Boolean(targets.easyFile && targets.dynamics365 && targets.businessCentralCustomer);
    if (type === "order") return Boolean(targets.easyFile && targets.businessCentral);
    if (type === "product") return Boolean(targets.easyFile && targets.businessCentral);
    return Boolean(targets.easyFile);
  }

  function targetLabel(label, target) {
    return '<span class="text-xs"><strong>' + label + ':</strong> ' +
      (target?.id ? esc(shortId(target.id)) : '<span class="text-gray-500">unmapped</span>') + '</span>';
  }

  function exceptionClass(value) {
    if (value === "dead-lettered" || value === "failed") return "status-error";
    if (value === "retrying") return "status-warn";
    return "status-off";
  }

  function setStatus(text, className) {
    status.className = "ec-status " + className;
    status.textContent = text;
  }

  function setText(id, value) {
    const node = document.getElementById(id);
    if (node) node.textContent = String(value);
  }

  function setEmpty(node, columns, message) {
    node.innerHTML = '<tr><td colspan="' + columns + '" class="text-center text-gray-500">' + esc(message) + '</td></tr>';
  }

  function dateText(value) {
    if (!value) return "";
    const date = new Date(value);
    return Number.isNaN(date.getTime()) ? String(value) : date.toLocaleString();
  }

  function shortId(value) {
    const text = String(value || "");
    return text.length > 42 ? text.slice(0, 18) + "…" + text.slice(-16) : text;
  }

  function esc(value) {
    return String(value ?? "").replace(/[&<>"']/g, character => ({
      "&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#039;"
    }[character]));
  }

  function escAttr(value) {
    return esc(value);
  }

  refreshButton.addEventListener("click", load);
  mappingForm.addEventListener("submit", submitMapping);
  tokenInput.addEventListener("keydown", event => {
    if (event.key === "Enter") {
      event.preventDefault();
      load();
    }
  });
})();