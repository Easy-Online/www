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


## Orchestration worker

The production image now has two entry points:

- `npm start` — public HTTPS adapter for health checks and signed Shopify webhook ingestion.
- `npm run worker` — internal Service Bus consumer for projection, mapping and downstream orchestration.

The worker uses PeekLock message settlement with `autoCompleteMessages=false`:

- successful or intentionally ignored events are explicitly completed;
- retryable failures are abandoned for broker redelivery;
- permanent failures or events that reach the configured application retry threshold are explicitly dead-lettered.

This follows the Azure Service Bus settlement model and keeps message ownership inside the live receiver session.

### EasyFile projections

EasyFile remains local-first in the browser. The worker therefore does not attempt to mutate another user's browser storage. Instead, it persists canonical server-side projections:

| Shopify entity | EasyFile projection |
| --- | --- |
| Customer | CRM contact |
| Order | Sales order |
| Product | Inventory item |

A future authenticated EasyFile sync client can claim these projections and write them into the relevant local module with explicit user/session context.

### Downstream write safety

Dataverse and Business Central writes are **off by default**.

Dataverse writes require all of the following:

- `EASY_CONNECT_ENABLE_D365_WRITES=true`;
- an approved Dataverse entity set;
- an approved alternate-key column;
- the alternate key to exist in Dataverse.

The worker uses Web API `PATCH` upsert semantics only after those controls are configured.

Business Central writes require:

- `EASY_CONNECT_ENABLE_BC_WRITES=true`;
- `BC_COMPANY_ID`;
- an existing Business Central customer mapping on the Easy Connect entity link.

An order is never created in Business Central by guessing a customer.


## Operator control plane

The adapter exposes a separate operator surface:

- `GET /control-plane` — reconciliation snapshot with mappings, projections and processing exceptions.
- `POST /control-plane/mappings` — approve, correct or clear a target mapping.
- `POST /control-plane/retry` — retry only failed, retrying or dead-lettered events.

Operator endpoints require `EASY_CONNECT_OPERATOR_TOKEN`. The long-lived service API key is not accepted for control-plane access.

The Easy Connect browser UI keeps the operator token in memory only. It is not stored in localStorage and is omitted from exported configuration.

Mapping approval changes reconciliation state only. It does **not** enable Dataverse or Business Central writes; those remain controlled independently by the worker write switches.

Manual retries use a distinct Service Bus `messageId` so an operator-approved replay is not suppressed by the queue's duplicate-detection window. The original event correlation ID is retained for traceability.
