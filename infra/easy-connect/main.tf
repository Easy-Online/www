locals {
  suffix              = random_string.suffix.result
  rg_name             = var.resource_group_name != "" ? var.resource_group_name : "rg-${var.name_prefix}-${var.environment}"
  base_name           = "${var.name_prefix}-${var.environment}-${local.suffix}"
  compact_name        = replace(local.base_name, "-", "")
  servicebus_queue    = "easy-connect-events"
  cosmos_database     = "easyconnect"
  cosmos_container    = "events"
  adapter_base_path   = "/api/easy-connect"
  allowed_origins_csv = join(",", var.allowed_origins)

  common_tags = merge({
    application = "EasyFile Easy Connect"
    environment = var.environment
    managed-by  = "terraform"
    workload    = "integration"
  }, var.tags)

  key_vault_secret_uris = {
    easy_connect_api_key    = "https://${azurerm_key_vault.main.name}.vault.azure.net/secrets/easy-connect-api-key"
    operator_token          = "https://${azurerm_key_vault.main.name}.vault.azure.net/secrets/easy-connect-operator-token"
    projection_token        = "https://${azurerm_key_vault.main.name}.vault.azure.net/secrets/easy-connect-projection-token"
    shopify_access_token    = "https://${azurerm_key_vault.main.name}.vault.azure.net/secrets/shopify-access-token"
    shopify_webhook_secret  = "https://${azurerm_key_vault.main.name}.vault.azure.net/secrets/shopify-webhook-secret"
    microsoft_tenant_id     = "https://${azurerm_key_vault.main.name}.vault.azure.net/secrets/microsoft-tenant-id"
    microsoft_client_id     = "https://${azurerm_key_vault.main.name}.vault.azure.net/secrets/microsoft-client-id"
    microsoft_client_secret = "https://${azurerm_key_vault.main.name}.vault.azure.net/secrets/microsoft-client-secret"
  }
}

resource "random_string" "suffix" {
  length  = 6
  upper   = false
  special = false
}

resource "azurerm_resource_group" "main" {
  name     = local.rg_name
  location = var.location
  tags     = local.common_tags
}

resource "azurerm_log_analytics_workspace" "main" {
  name                = "log-${local.base_name}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "PerGB2018"
  retention_in_days   = 30
  tags                = local.common_tags
}

resource "azurerm_container_app_environment" "main" {
  name                       = "cae-${local.base_name}"
  location                   = azurerm_resource_group.main.location
  resource_group_name        = azurerm_resource_group.main.name
  log_analytics_workspace_id = azurerm_log_analytics_workspace.main.id
  tags                       = local.common_tags
}

resource "azurerm_user_assigned_identity" "adapter" {
  name                = "id-${local.base_name}-adapter"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  tags                = local.common_tags
}

resource "azurerm_container_registry" "main" {
  name                          = substr("acr${local.compact_name}", 0, 50)
  resource_group_name           = azurerm_resource_group.main.name
  location                      = azurerm_resource_group.main.location
  sku                           = "Basic"
  admin_enabled                 = false
  public_network_access_enabled = true
  tags                          = local.common_tags
}

resource "azurerm_role_assignment" "acr_pull" {
  scope                = azurerm_container_registry.main.id
  role_definition_name = "AcrPull"
  principal_id         = azurerm_user_assigned_identity.adapter.principal_id
}

resource "azurerm_key_vault" "main" {
  name                          = substr("kv-${local.base_name}", 0, 24)
  location                      = azurerm_resource_group.main.location
  resource_group_name           = azurerm_resource_group.main.name
  tenant_id                     = data.azurerm_client_config.current.tenant_id
  sku_name                      = "standard"
  enable_rbac_authorization     = true
  purge_protection_enabled      = true
  soft_delete_retention_days    = 30
  public_network_access_enabled = true
  tags                          = local.common_tags
}

data "azurerm_client_config" "current" {}

resource "azurerm_role_assignment" "key_vault_secrets_user" {
  scope                = azurerm_key_vault.main.id
  role_definition_name = "Key Vault Secrets User"
  principal_id         = azurerm_user_assigned_identity.adapter.principal_id
}

resource "azurerm_servicebus_namespace" "main" {
  name                = "sb-${local.base_name}"
  location            = azurerm_resource_group.main.location
  resource_group_name = azurerm_resource_group.main.name
  sku                 = "Standard"
  local_auth_enabled  = false
  tags                = local.common_tags
}

resource "azurerm_servicebus_queue" "events" {
  name                                    = local.servicebus_queue
  namespace_id                            = azurerm_servicebus_namespace.main.id
  max_delivery_count                      = 10
  dead_lettering_on_message_expiration    = true
  requires_duplicate_detection            = true
  duplicate_detection_history_time_window = "PT1H"
  lock_duration                           = "PT1M"
}

resource "azurerm_role_assignment" "servicebus_sender" {
  scope                = azurerm_servicebus_namespace.main.id
  role_definition_name = "Azure Service Bus Data Sender"
  principal_id         = azurerm_user_assigned_identity.adapter.principal_id
}

resource "azurerm_role_assignment" "servicebus_receiver" {
  scope                = azurerm_servicebus_namespace.main.id
  role_definition_name = "Azure Service Bus Data Receiver"
  principal_id         = azurerm_user_assigned_identity.adapter.principal_id
}

resource "azurerm_cosmosdb_account" "main" {
  name                          = "cosmos-${local.base_name}"
  location                      = azurerm_resource_group.main.location
  resource_group_name           = azurerm_resource_group.main.name
  offer_type                    = "Standard"
  kind                          = "GlobalDocumentDB"
  public_network_access_enabled = true
  local_authentication_disabled = true

  consistency_policy {
    consistency_level = "Session"
  }

  geo_location {
    location          = azurerm_resource_group.main.location
    failover_priority = 0
  }

  capabilities {
    name = "EnableServerless"
  }

  tags = local.common_tags
}

resource "azurerm_cosmosdb_sql_database" "main" {
  name                = local.cosmos_database
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
}

resource "azurerm_cosmosdb_sql_container" "events" {
  name                  = local.cosmos_container
  resource_group_name   = azurerm_resource_group.main.name
  account_name          = azurerm_cosmosdb_account.main.name
  database_name         = azurerm_cosmosdb_sql_database.main.name
  partition_key_paths   = ["/partitionKey"]
  partition_key_version = 2
}

resource "azurerm_cosmosdb_sql_role_assignment" "adapter_data_contributor" {
  resource_group_name = azurerm_resource_group.main.name
  account_name        = azurerm_cosmosdb_account.main.name
  role_definition_id  = "${azurerm_cosmosdb_account.main.id}/sqlRoleDefinitions/00000000-0000-0000-0000-000000000002"
  principal_id        = azurerm_user_assigned_identity.adapter.principal_id
  scope               = azurerm_cosmosdb_account.main.id
}

resource "azurerm_container_app" "adapter" {
  count                        = var.deploy_container_app ? 1 : 0
  name                         = "ca-${local.base_name}"
  container_app_environment_id = azurerm_container_app_environment.main.id
  resource_group_name          = azurerm_resource_group.main.name
  revision_mode                = "Single"
  tags                         = local.common_tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.adapter.id]
  }

  registry {
    server   = azurerm_container_registry.main.login_server
    identity = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "easy-connect-api-key"
    key_vault_secret_id = local.key_vault_secret_uris.easy_connect_api_key
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "easy-connect-operator-token"
    key_vault_secret_id = local.key_vault_secret_uris.operator_token
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "easy-connect-projection-token"
    key_vault_secret_id = local.key_vault_secret_uris.projection_token
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "shopify-access-token"
    key_vault_secret_id = local.key_vault_secret_uris.shopify_access_token
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "shopify-webhook-secret"
    key_vault_secret_id = local.key_vault_secret_uris.shopify_webhook_secret
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "microsoft-tenant-id"
    key_vault_secret_id = local.key_vault_secret_uris.microsoft_tenant_id
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "microsoft-client-id"
    key_vault_secret_id = local.key_vault_secret_uris.microsoft_client_id
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "microsoft-client-secret"
    key_vault_secret_id = local.key_vault_secret_uris.microsoft_client_secret
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  template {
    min_replicas = 1
    max_replicas = 3

    container {
      name   = "easy-connect-adapter"
      image  = var.container_image
      cpu    = 0.5
      memory = "1Gi"

      env {
        name  = "PORT"
        value = "8787"
      }
      env {
        name  = "EASY_CONNECT_BASE_PATH"
        value = local.adapter_base_path
      }
      env {
        name  = "EASY_CONNECT_ALLOWED_ORIGINS"
        value = local.allowed_origins_csv
      }
      env {
        name        = "EASY_CONNECT_API_KEY"
        secret_name = "easy-connect-api-key"
      }

      env {
        name        = "EASY_CONNECT_OPERATOR_TOKEN"
        secret_name = "easy-connect-operator-token"
      }
      env {
        name        = "EASY_CONNECT_PROJECTION_TOKEN"
        secret_name = "easy-connect-projection-token"
      }
      env {
        name  = "EASY_CONNECT_PROJECTION_LEASE_MINUTES"
        value = "15"
      }
      env {
        name  = "EASY_CONNECT_PROJECTION_SESSION_MINUTES"
        value = "60"
      }
      env {
        name  = "SHOPIFY_API_VERSION"
        value = var.shopify_api_version
      }
      env {
        name  = "SHOPIFY_SHOP_DOMAIN"
        value = var.shopify_shop_domain
      }
      env {
        name        = "SHOPIFY_ACCESS_TOKEN"
        secret_name = "shopify-access-token"
      }
      env {
        name        = "SHOPIFY_WEBHOOK_SECRET"
        secret_name = "shopify-webhook-secret"
      }
      env {
        name        = "MICROSOFT_TENANT_ID"
        secret_name = "microsoft-tenant-id"
      }
      env {
        name        = "MICROSOFT_CLIENT_ID"
        secret_name = "microsoft-client-id"
      }
      env {
        name        = "MICROSOFT_CLIENT_SECRET"
        secret_name = "microsoft-client-secret"
      }
      env {
        name  = "D365_ENVIRONMENT_URL"
        value = var.d365_environment_url
      }
      env {
        name  = "BC_ENVIRONMENT"
        value = var.bc_environment
      }
      env {
        name  = "BC_COMPANY_ID"
        value = var.bc_company_id
      }
      env {
        name  = "AZURE_SERVICEBUS_NAMESPACE"
        value = azurerm_servicebus_namespace.main.name
      }
      env {
        name  = "AZURE_SERVICEBUS_QUEUE"
        value = azurerm_servicebus_queue.events.name
      }
      env {
        name  = "AZURE_COSMOS_ENDPOINT"
        value = azurerm_cosmosdb_account.main.endpoint
      }
      env {
        name  = "AZURE_COSMOS_DATABASE"
        value = azurerm_cosmosdb_sql_database.main.name
      }
      env {
        name  = "AZURE_COSMOS_CONTAINER"
        value = azurerm_cosmosdb_sql_container.events.name
      }
      env {
        name  = "AZURE_CLIENT_ID"
        value = azurerm_user_assigned_identity.adapter.client_id
      }
    }
  }

  ingress {
    external_enabled = true
    target_port      = 8787
    transport        = "auto"

    traffic_weight {
      latest_revision = true
      percentage      = 100
    }
  }

  lifecycle {
    precondition {
      condition     = trimspace(var.container_image) != ""
      error_message = "container_image must be set when deploy_container_app=true."
    }
    precondition {
      condition     = length(var.allowed_origins) > 0
      error_message = "At least one allowed origin is required when deploy_container_app=true."
    }
  }

  depends_on = [
    azurerm_role_assignment.acr_pull,
    azurerm_role_assignment.key_vault_secrets_user,
    azurerm_role_assignment.servicebus_sender,
    azurerm_role_assignment.servicebus_receiver,
    azurerm_cosmosdb_sql_role_assignment.adapter_data_contributor
  ]
}


resource "azurerm_container_app" "worker" {
  count                        = var.deploy_container_app ? 1 : 0
  name                         = "ca-${local.base_name}-worker"
  container_app_environment_id = azurerm_container_app_environment.main.id
  resource_group_name          = azurerm_resource_group.main.name
  revision_mode                = "Single"
  tags                         = local.common_tags

  identity {
    type         = "UserAssigned"
    identity_ids = [azurerm_user_assigned_identity.adapter.id]
  }

  registry {
    server   = azurerm_container_registry.main.login_server
    identity = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "microsoft-tenant-id"
    key_vault_secret_id = local.key_vault_secret_uris.microsoft_tenant_id
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "microsoft-client-id"
    key_vault_secret_id = local.key_vault_secret_uris.microsoft_client_id
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  secret {
    name                = "microsoft-client-secret"
    key_vault_secret_id = local.key_vault_secret_uris.microsoft_client_secret
    identity            = azurerm_user_assigned_identity.adapter.id
  }

  template {
    min_replicas = 1
    max_replicas = 3

    container {
      name    = "easy-connect-worker"
      image   = var.container_image
      command = ["node", "src/worker.mjs"]
      cpu     = 0.5
      memory  = "1Gi"

      env {
        name  = "AZURE_SERVICEBUS_NAMESPACE"
        value = azurerm_servicebus_namespace.main.name
      }
      env {
        name  = "AZURE_SERVICEBUS_QUEUE"
        value = azurerm_servicebus_queue.events.name
      }
      env {
        name  = "AZURE_COSMOS_ENDPOINT"
        value = azurerm_cosmosdb_account.main.endpoint
      }
      env {
        name  = "AZURE_COSMOS_DATABASE"
        value = azurerm_cosmosdb_sql_database.main.name
      }
      env {
        name  = "AZURE_COSMOS_CONTAINER"
        value = azurerm_cosmosdb_sql_container.events.name
      }
      env {
        name  = "AZURE_CLIENT_ID"
        value = azurerm_user_assigned_identity.adapter.client_id
      }
      env {
        name  = "EASY_CONNECT_WORKER_CONCURRENCY"
        value = tostring(var.worker_concurrency)
      }
      env {
        name  = "EASY_CONNECT_WORKER_MAX_DELIVERIES"
        value = tostring(var.worker_max_deliveries)
      }
      env {
        name  = "EASY_CONNECT_ENABLE_D365_WRITES"
        value = tostring(var.enable_d365_writes)
      }
      env {
        name  = "EASY_CONNECT_ENABLE_BC_WRITES"
        value = tostring(var.enable_bc_writes)
      }
      env {
        name  = "D365_CUSTOMER_ENTITY_SET"
        value = var.d365_customer_entity_set
      }
      env {
        name  = "D365_EXTERNAL_KEY_COLUMN"
        value = var.d365_external_key_column
      }
      env {
        name        = "MICROSOFT_TENANT_ID"
        secret_name = "microsoft-tenant-id"
      }
      env {
        name        = "MICROSOFT_CLIENT_ID"
        secret_name = "microsoft-client-id"
      }
      env {
        name        = "MICROSOFT_CLIENT_SECRET"
        secret_name = "microsoft-client-secret"
      }
      env {
        name  = "D365_ENVIRONMENT_URL"
        value = var.d365_environment_url
      }
      env {
        name  = "BC_ENVIRONMENT"
        value = var.bc_environment
      }
      env {
        name  = "BC_COMPANY_ID"
        value = var.bc_company_id
      }
    }
  }

  lifecycle {
    precondition {
      condition     = trimspace(var.container_image) != ""
      error_message = "container_image must be set when deploy_container_app=true."
    }
    precondition {
      condition     = !var.enable_d365_writes || (trimspace(var.d365_customer_entity_set) != "" && trimspace(var.d365_external_key_column) != "")
      error_message = "Dataverse writes require d365_customer_entity_set and d365_external_key_column."
    }
    precondition {
      condition     = !var.enable_bc_writes || trimspace(var.bc_company_id) != ""
      error_message = "Business Central writes require bc_company_id."
    }
  }

  depends_on = [
    azurerm_role_assignment.acr_pull,
    azurerm_role_assignment.key_vault_secrets_user,
    azurerm_role_assignment.servicebus_receiver,
    azurerm_cosmosdb_sql_role_assignment.adapter_data_contributor
  ]
}
