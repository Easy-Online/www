# Easy Agent sales-operations integration contract

## Canonical lifecycle
Agent -> CRM lead/customer -> Opportunity -> Quote -> Sales Order -> Invoice -> Receipt/payment -> Commission qualification -> Easy Commissions.

## Source-of-truth boundaries
- Easy Agent owns agent identity, lifecycle, onboarding, team, territory, targets and eligibility.
- Easy CRM owns customer/contact relationship data.
- Sales documents own their transaction documents.
- The sales-operations attribution ledger owns the cross-module agent-to-sale relationship.
- Easy Commissions will own commission plans, approvals, adjustments, clawbacks and payout status.

## Local-first keys
- `easyfile.agent.agents.v1`
- `easyfile.agent.assignments.v1`
- `easyfile.salesOps.attribution.v1`
- `easyfile.salesOps.handoffs.v1`
- `easyfile.salesOps.events.v1`
- existing CRM key: `crm`

## Handoff contract
Cross-module navigation creates an opaque `efContext` token and carries non-sensitive convenience parameters for agent, assignment, customer, opportunity, amount and currency.

Target modules load:
1. `assets/js/easyfile-sales-ops-integration.js`
2. `assets/js/easyfile-sales-ops-receiver.js`

The receiver does not overwrite populated fields. It emits `easyfile:salesops:context` for module-specific integrations.

## Commission qualification
Easy Agent may estimate commission. A receipt saved from an attributed handoff marks the associated attribution as `qualified`. Approval and payout remain responsibilities of the future Easy Commissions module.

## Backend migration
Preserve IDs, event types and handoff semantics when moving from localStorage to Dataverse, PostgreSQL, Supabase or an API service. Replace persistence adapters rather than rewriting business contracts.
