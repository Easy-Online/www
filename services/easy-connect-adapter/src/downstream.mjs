import { microsoftToken } from "./providers.mjs";

export function buildDataverseCustomerPlan(event, entityLink, config) {
  if (event.entity !== "Customer") return null;
  const entitySet = String(config.worker.d365CustomerEntitySet || "").trim();
  if (!entitySet) {
    return {
      provider: "d365",
      action: "upsert-customer",
      enabled: false,
      blockedReason: "Dataverse entity set is not configured"
    };
  }

  const approvedTarget = entityLink.approvals?.dynamics365?.status === "approved"
    ? entityLink.targets?.dynamics365?.id
    : null;
  const recordId = approvedTarget ? dataverseGuidFromValue(approvedTarget) : "";
  if (approvedTarget && !recordId) {
    return {
      provider: "d365",
      action: "update-approved-customer",
      enabled: false,
      blockedReason: "Approved Dynamics 365 target must contain a valid Dataverse GUID"
    };
  }

  const keyColumn = String(config.worker.d365ExternalKeyColumn || "").trim();
  if (!recordId && !keyColumn) {
    return {
      provider: "d365",
      action: "upsert-customer",
      enabled: false,
      blockedReason: "Dataverse alternate key column is not configured"
    };
  }

  const sourceKey = entityLink.sourceKey;
  const summary = event.summary || {};
  const body = {
    firstname: summary.firstName || undefined,
    lastname: summary.lastName || undefined,
    emailaddress1: summary.email || undefined,
    telephone1: summary.phone || undefined
  };
  removeUndefined(body);

  return {
    provider: "d365",
    action: recordId ? "update-approved-customer" : "upsert-customer",
    enabled: Boolean(config.worker.enableD365Writes),
    targetMode: recordId ? "record-id" : "alternate-key",
    recordId: recordId || undefined,
    key: recordId ? undefined : sourceKey,
    entitySet,
    keyColumn: recordId ? undefined : keyColumn,
    body
  };
}

export function buildBusinessCentralOrderPlan(event, entityLink, config) {
  if (event.entity !== "Order") return null;
  const customerTarget = entityLink.targets?.businessCentralCustomer || null;
  if (!customerTarget) {
    return {
      provider: "business-central",
      action: "create-sales-order",
      enabled: false,
      blockedReason: "Business Central customer mapping is required before an order can be created"
    };
  }

  const summary = event.summary || {};
  return {
    provider: "business-central",
    action: "create-sales-order",
    enabled: Boolean(config.worker.enableBusinessCentralWrites),
    companyId: config.microsoft.bcCompanyId || "",
    body: {
      customerId: customerTarget.id || undefined,
      customerNumber: customerTarget.number || undefined,
      currencyCode: summary.currency || undefined,
      externalDocumentNumber: summary.name || String(event.sourceId || event.id || "")
    }
  };
}

export async function executeDataverseCustomerPlan(plan, config, fetchImpl = fetch) {
  if (!plan?.enabled) return { executed: false, plan };
  const environment = config.microsoft.d365EnvironmentUrl;
  if (!environment) throw permanent("D365_ENVIRONMENT_URL is not configured");
  const token = await microsoftToken(config, environment + "/.default", fetchImpl);
  const targetSelector = plan.targetMode === "record-id"
    ? plan.recordId
    : encodeURIComponent(plan.keyColumn) + "='" + escapeODataString(plan.key) + "'";
  const url = environment + "/api/data/v9.2/" +
    encodeURIComponent(plan.entitySet) + "(" + targetSelector + ")";

  const response = await fetchImpl(url, {
    method: "PATCH",
    headers: {
      authorization: "Bearer " + token,
      accept: "application/json",
      "content-type": "application/json",
      prefer: "return=representation"
    },
    body: JSON.stringify(plan.body)
  });
  if (!response.ok) throw providerError("Dataverse customer upsert failed", response.status);
  const body = await response.json().catch(() => ({}));
  return {
    executed: true,
    provider: "d365",
    id: primaryGuid(body) || plan.recordId || dataverseGuidFromValue(response.headers.get("odata-entityid")) || ""
  };
}

export async function executeBusinessCentralOrderPlan(plan, config, fetchImpl = fetch) {
  if (!plan?.enabled) return { executed: false, plan };
  if (!plan.companyId) throw permanent("BC_COMPANY_ID is not configured");
  const token = await microsoftToken(config, "https://api.businesscentral.dynamics.com/.default", fetchImpl);
  const environment = encodeURIComponent(config.microsoft.bcEnvironment || "Production");
  const url = `https://api.businesscentral.dynamics.com/v2.0/${encodeURIComponent(config.microsoft.tenantId)}/${environment}/api/v2.0/companies(${encodeURIComponent(plan.companyId)})/salesOrders`;

  const response = await fetchImpl(url, {
    method: "POST",
    headers: {
      authorization: "Bearer " + token,
      accept: "application/json",
      "content-type": "application/json"
    },
    body: JSON.stringify(plan.body)
  });
  if (!response.ok) throw providerError("Business Central sales order create failed", response.status);
  const body = await response.json().catch(() => ({}));
  return {
    executed: true,
    provider: "business-central",
    id: body.id || "",
    number: body.number || ""
  };
}

function providerError(message, status) {
  const error = new Error(message + " (HTTP " + status + ")");
  error.statusCode = status;
  error.permanent = status >= 400 && status < 500 && status !== 408 && status !== 429;
  return error;
}

function permanent(message) {
  const error = new Error(message);
  error.permanent = true;
  return error;
}

function escapeODataString(value) {
  return encodeURIComponent(String(value || "").replaceAll("'", "''"));
}

function dataverseGuidFromValue(value) {
  const match = String(value || "").match(/[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/i);
  return match ? match[0].toLowerCase() : "";
}

function primaryGuid(body) {
  if (!body || typeof body !== "object") return "";
  const key = Object.keys(body).find(name => /id$/i.test(name) && typeof body[name] === "string");
  return key ? body[key] : "";
}

function removeUndefined(object) {
  for (const key of Object.keys(object)) {
    if (object[key] === undefined || object[key] === "") delete object[key];
  }
}
