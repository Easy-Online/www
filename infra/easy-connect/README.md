# Easy Connect Azure foundation

Production infrastructure scaffold for the EasyFile Easy Connect adapter.

## Architecture

- Azure Container Apps — public HTTPS adapter runtime.
- User-assigned managed identity — Azure-native authentication without embedded Azure credentials.
- Azure Key Vault — Shopify, Microsoft Entra and adapter API secrets.
- Azure Service Bus Standard — durable integration event queue with duplicate detection and dead-lettering.
- Azure Cosmos DB serverless — durable idempotency, entity-link and event state.
- Azure Container Registry — private adapter image registry.
- Log Analytics — Container Apps platform and application diagnostics.

## Two-phase deployment

The Terraform intentionally defaults to `deploy_container_app = false`.

### Phase 1 — foundation

Creates the resource group, identity, ACR, Key Vault, Service Bus, Cosmos DB, Log Analytics and Container Apps environment.

No external integration secret values are stored in Terraform.

### Phase 2 — runtime

Before enabling the Container App:

1. Build and push an immutable Easy Connect adapter image to ACR.
2. Seed these Key Vault secrets using an approved secret-management process:
   - `easy-connect-api-key`
   - `easy-connect-operator-token`
   - `easy-connect-projection-token`
   - `shopify-access-token`
   - `shopify-webhook-secret`
   - `microsoft-tenant-id`
   - `microsoft-client-id`
   - `microsoft-client-secret`
3. Set `deploy_container_app = true`.
4. Set `container_image` to the immutable ACR image tag or digest.
5. Set real Shopify, Dataverse, Business Central and allowed-origin values.
6. Review the plan.
7. Apply only after approval.

The Container App references Key Vault values by unversioned secret URI so rotations can be picked up without embedding secret material in Terraform state.

## Security controls

- ACR admin authentication is disabled.
- Service Bus local/SAS authentication is disabled.
- Cosmos DB local key authentication is disabled.
- Azure-native access uses a user-assigned managed identity and RBAC.
- Key Vault uses Azure RBAC, purge protection and soft delete.
- Container App external credentials remain Key Vault references.
- Terraform CI is validation-only by default; it never runs `terraform apply`.

Microsoft recommends managed identity for Container Apps access to Azure resources and Key Vault references instead of embedding production secrets in app configuration.

## Validation

From the repository root:

```bash
terraform -chdir=infra/easy-connect init -backend=false
terraform -chdir=infra/easy-connect fmt -check
terraform -chdir=infra/easy-connect validate
```

A real Azure plan requires authenticated Azure context and environment-specific variables. Do not commit production `.tfvars` files or credentials.

## Current application boundary

The existing adapter currently validates Shopify webhooks and provider connectivity. The Service Bus and Cosmos resources are provisioned as the next durable persistence layer; wiring the runtime to those resources is the subsequent application change.


## Orchestration worker topology

When `deploy_container_app=true`, Terraform defines two independent Container Apps from the same immutable image:

1. **Adapter** — external HTTPS ingress for signed Shopify webhook intake.
2. **Worker** — no ingress; consumes the Service Bus queue and writes projections/mapping state to Cosmos DB.

Both apps use the same user-assigned managed identity. The worker has Service Bus receiver and Cosmos DB data access but no public endpoint.

Provider mutation switches default to false. Terraform also blocks enabling Dataverse writes without the configured entity set and alternate-key column, and blocks Business Central writes without a company ID.


### Operator access

The public adapter references `easy-connect-operator-token` from Key Vault separately from the service API key. Use it only as a short-lived operator credential for the Easy Connect control plane. It is not injected into the worker Container App.


### EasyFile projection sync

The adapter also references `easy-connect-projection-token` from Key Vault. The browser uses this long-lived secret only once to obtain a short-lived HMAC sync ticket tied to a per-tab EasyFile session ID. The long-lived token is cleared from the input immediately and is not stored in localStorage or sessionStorage.

Projection claims use a 15-minute lease by default. Sync tickets default to 60 minutes. Both durations are configurable through environment variables.
