# Easy Logistics production backend

## Purpose

Easy Logistics is transitioning from device-local browser storage to a shared Azure Functions API without breaking the existing local-first workflows.

The backend is hosted in the existing EasyFile Function App deployment unit under `referral-api`.

## GitHub Actions → Azure OIDC

The current GitHub repository uses GitHub's immutable OIDC subject format.

Expected production subject:

```text
repo:Easy-Online@248540324/www@1168144816:ref:refs/heads/main
```

Issuer:

```text
https://token.actions.githubusercontent.com
```

Audience:

```text
api://AzureADTokenExchange
```

The Azure federated identity credential must match all three values.

Use:

```powershell
./scripts/Repair-EasyFileAzureOidc.ps1 `
  -ClientId $env:AZURE_CLIENT_ID `
  -SubscriptionId $env:AZURE_SUBSCRIPTION_ID
```

Run with `-WhatIf` first if validating interactively.

The script supports either a Microsoft Entra app registration or a user-assigned managed identity used as the GitHub deployment principal.

It does not delete older federated credentials. Remove obsolete credentials only after the immutable subject has been verified in a successful production deployment.

## Required Function App settings

Configure these as Azure Function App application settings. Do not put production secrets into browser JavaScript or the repository.

```text
EASYFILE_LOGISTICS_STORAGE
EASYFILE_LOGISTICS_BOOKING_TABLE=EasyFileLogisticsBookings
EASYFILE_LOGISTICS_TOKEN_TABLE=EasyFileLogisticsTokens
EASYFILE_LOGISTICS_MANIFEST_TABLE=EasyFileLogisticsManifests
EASYFILE_LOGISTICS_EXECUTION_TABLE=EasyFileLogisticsExecution
EASYFILE_LOGISTICS_OPERATOR_TOKEN=<random secret, minimum 24 characters>
EASYFILE_LOGISTICS_DRIVER_TOKEN_SECRET=<random secret, minimum 32 characters>
EASYFILE_LOGISTICS_ALLOWED_ORIGINS=https://www.easyfile.co.za,https://easyfile.co.za
```

`EASYFILE_LOGISTICS_STORAGE` can reuse the existing EasyFile Azure Storage connection if the same operational boundary is intended. Separate storage can be supplied if stronger data isolation is required.

## Public and privileged surfaces

Public:

- `GET /api/easy-logistics/health`
- `GET /api/easy-logistics/track/{token}`

Operator authenticated:

- bookings CRUD
- tracking-token creation
- manifests CRUD
- execution/POD writes
- driver-session issuance

Driver authenticated:

- assigned manifests
- assigned manifest execution

The browser must never embed `EASYFILE_LOGISTICS_OPERATOR_TOKEN`.

## Tracking token design

Customer tracking links use a random opaque token. The plaintext token is returned once when created, and only its SHA-256 hash is stored in Azure Table Storage.

Public tracking excludes carrier cost, customer charge, operational settlement data, internal notes, operator credentials and driver credentials.

## Offline-first sync

The browser client remains usable without the shared backend. Current local stores remain available while the API migration is commissioned:

```text
easy.logistics.bookings.v1
easy.logistics.manifests.v1
easy.logistics.execution.v1
```

The sync adapter uses:

```text
easy.logistics.sync.queue.v1
easy.logistics.sync.state.v1
```

Failed writes are queued locally and can be retried after connectivity returns.

Production operator write synchronisation must remain disabled until a secure operator-session mechanism is implemented. A static operator secret must not be placed in `assets/js/easyfile-logistics-api-config.js`.

## Deployment validation

The GitHub Actions deployment workflow now requires the logistics health endpoint to return:

```json
{
  "status": "ok",
  "issues": []
}
```

Default endpoint:

```text
https://<AZURE_FUNCTIONAPP_NAME>.azurewebsites.net/api/easy-logistics/health
```

Optional GitHub repository variable:

```text
EASYFILE_LOGISTICS_HEALTH_URL
```

## Production acceptance criteria

1. GitHub Actions Azure OIDC login succeeds.
2. Azure Functions regression tests pass.
3. The Function App deploy completes successfully.
4. `/api/easy-logistics/health` returns HTTP 200 with zero issues.
5. An operator can create a test booking through the API.
6. An operator can issue a secure tracking token.
7. The public tracking URL returns only the restricted shipment projection.
8. A driver session can read only manifests assigned to that driver.
9. Driver execution updates persist across devices.
10. Existing local Easy Logistics workflows still function when the API is unreachable.
11. No operator secret is exposed in page source, static JavaScript, logs or tracking URLs.

## Rollback

If the shared API is unavailable:

- keep the browser's local Easy Logistics stores intact;
- do not clear the offline queue;
- disable shared writes until the backend is healthy;
- redeploy the last known-good Function App package if a backend regression is confirmed.

The migration is designed so the logistics UI does not require a destructive data-model cutover.
