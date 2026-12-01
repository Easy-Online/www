variable "subscription_id" {
  description = "Azure subscription ID used for Easy Connect."
  type        = string
  default     = ""
}

variable "location" {
  description = "Primary Azure region."
  type        = string
  default     = "southafricanorth"
}

variable "resource_group_name" {
  description = "Resource group name. Leave empty to derive from the prefix."
  type        = string
  default     = ""
}

variable "name_prefix" {
  description = "Short lowercase prefix used for Easy Connect resources."
  type        = string
  default     = "easyconnect"

  validation {
    condition     = can(regex("^[a-z0-9-]{3,18}$", var.name_prefix))
    error_message = "name_prefix must be 3-18 lowercase letters, numbers or hyphens."
  }
}

variable "environment" {
  description = "Deployment environment."
  type        = string
  default     = "prod"

  validation {
    condition     = contains(["dev", "test", "staging", "prod"], var.environment)
    error_message = "environment must be dev, test, staging or prod."
  }
}

variable "container_image" {
  description = "Immutable Easy Connect adapter image reference. Required when deploy_container_app=true."
  type        = string
  default     = ""
}

variable "deploy_container_app" {
  description = "Create the Container App only after secrets have been seeded in Key Vault and an image exists."
  type        = bool
  default     = false
}

variable "shopify_api_version" {
  description = "Pinned Shopify Admin API version."
  type        = string
  default     = "2026-10"
}

variable "shopify_shop_domain" {
  description = "Shopify myshopify.com domain. Not a secret."
  type        = string
  default     = ""
}

variable "d365_environment_url" {
  description = "Dynamics 365 / Dataverse environment URL. Not a secret."
  type        = string
  default     = ""
}

variable "bc_environment" {
  description = "Business Central environment name."
  type        = string
  default     = "Production"
}

variable "bc_company_id" {
  description = "Business Central company ID. Not a secret."
  type        = string
  default     = ""
}

variable "allowed_origins" {
  description = "Origins allowed to call the adapter."
  type        = list(string)
  default     = []
}

variable "tags" {
  description = "Additional Azure tags."
  type        = map(string)
  default     = {}
}

variable "worker_concurrency" {
  description = "Maximum concurrent Service Bus messages processed by the Easy Connect worker."
  type        = number
  default     = 4

  validation {
    condition     = var.worker_concurrency >= 1 && var.worker_concurrency <= 32
    error_message = "worker_concurrency must be between 1 and 32."
  }
}

variable "worker_max_deliveries" {
  description = "Application-level delivery threshold before the worker explicitly dead-letters a message."
  type        = number
  default     = 5

  validation {
    condition     = var.worker_max_deliveries >= 1 && var.worker_max_deliveries <= 10
    error_message = "worker_max_deliveries must be between 1 and 10."
  }
}

variable "enable_d365_writes" {
  description = "Allow the worker to mutate Dataverse. Keep false until alternate keys and mappings are approved."
  type        = bool
  default     = false
}

variable "enable_bc_writes" {
  description = "Allow the worker to create Business Central records. Keep false until customer/item mappings are approved."
  type        = bool
  default     = false
}

variable "d365_customer_entity_set" {
  description = "Dataverse entity set used for customer/contact upserts."
  type        = string
  default     = ""
}

variable "d365_external_key_column" {
  description = "Dataverse alternate-key column containing the Easy Connect source key."
  type        = string
  default     = ""
}
