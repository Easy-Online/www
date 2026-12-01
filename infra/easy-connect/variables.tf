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
