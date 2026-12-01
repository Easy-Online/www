output "resource_group_name" {
  value = azurerm_resource_group.main.name
}

output "container_registry_login_server" {
  value = azurerm_container_registry.main.login_server
}

output "container_app_environment_name" {
  value = azurerm_container_app_environment.main.name
}

output "container_app_fqdn" {
  value = var.deploy_container_app ? azurerm_container_app.adapter[0].latest_revision_fqdn : null
}

output "key_vault_name" {
  value = azurerm_key_vault.main.name
}

output "service_bus_namespace" {
  value = azurerm_servicebus_namespace.main.name
}

output "service_bus_queue" {
  value = azurerm_servicebus_queue.events.name
}

output "cosmos_endpoint" {
  value = azurerm_cosmosdb_account.main.endpoint
}

output "managed_identity_client_id" {
  value = azurerm_user_assigned_identity.adapter.client_id
}

output "worker_container_app_name" {
  value = var.deploy_container_app ? azurerm_container_app.worker[0].name : null
}
