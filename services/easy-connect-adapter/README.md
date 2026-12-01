# Easy Connect Adapter

Server-side integration boundary for the EasyFile **Easy Connect** module.

## Responsibilities

- Shopify Admin GraphQL health checks using the pinned `2026-10` API version.
- Shopify HTTPS webhook HMAC verification against the **raw request bytes**.
- Deduplication using `X-Shopify-Webhook-Id` (falling back to `X-Shopify-Event-Id`).
- Normalisation of Shopify orders, customers, products, fulfilments and refunds into Easy Connect queue records.
- Microsoft Entra client-credentials token acquisition.
- Dynamics 365 / Dataverse `WhoAmI` connectivity test.
- Dynamics 365 Business Central companies API connectivity test.
- CORS allow-listing, constant-time adapter API-key validation and server-side-only credential handling.

## Run locally

1. Copy `.env.example` values into your runtime environment.
2. Run:

```bash
npm test
npm start
```

Default base URL:

```text
http://localhost:8787/api/easy-connect
```

## Endpoints

| Method | Endpoint | Purpose |
| --- | --- | --- |
| GET | `/health?provider=shopify` | Verify Shopify Admin GraphQL connectivity |
| GET | `/health?provider=d365` | Verify Dataverse connectivity |
| GET | `/health?provider=business-central` | Verify Business Central connectivity |
| GET | `/sync/status` | Return normalised event queue |
| POST | `/sync` | Accept an orchestration request |
| POST | `/webhooks/shopify/<topic>` | Receive signed Shopify HTTPS webhooks |

## Security boundary

Secrets belong in the adapter runtime, not in `easy-connect.html`, localStorage, source control or client-side JavaScript.\n\nOperational endpoints (`/health`, `/sync`, `/sync/status`) fail closed unless `EASY_CONNECT_API_KEY` is configured and supplied as `Authorization: Bearer <key>` or `X-Easy-Connect-Key`. Shopify webhook endpoints use Shopify HMAC verification instead. In the final web architecture, terminate end-user identity/session authentication at a trusted gateway rather than embedding this service credential in the static page.

Use a secrets manager in production. Rotate Shopify and Entra credentials and scope access to the minimum required permissions.

## Persistence

`EASY_CONNECT_STORE_FILE` enables an atomic local JSON event store suitable for a single-instance pilot. Without it, the service uses an in-memory store for tests and local development.

**Before horizontal scaling or production transaction processing**, replace the file store with a durable shared data store / queue (for example Azure Service Bus + Cosmos DB or a transactional database). The `EventStore` API is deliberately small so the backing implementation can be replaced without changing HTTP routes.

## Current boundary

This phase safely receives and validates Shopify events and proves provider connectivity. It does **not** yet post financial documents into Business Central or mutate Dataverse records. Those writes should be added only after entity mapping, tenant isolation, permission scopes, reconciliation and rollback rules are approved.
