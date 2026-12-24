# b2b-intent-pipeline

Lightweight, zero-cost B2B backend integration pipeline that ingests storefront buyer-intent webhooks, enriches events with local ERP stock and tier data, and generates idempotent sales rep tasks with audit logging.

No external cloud dependencies, Docker, or paid SaaS sandboxes required.

## Architecture Overview

```text
POST /events/spec-view
        │
        ▼
[1. Idempotency Check] ──(duplicate event_id)──▶ Audit Log (ignored)
        │
        ▼
[2. ERP Enrichment]    ──(missing account/SKU)─▶ Review Queue + Audit Log (fallback)
        │
        ▼
[3. Rule Evaluation]   ──(views < 2 in 24h)────▶ Audit Log (below_threshold)
        │
  (2+ views in 24h)
        ▼
[4. Task Generation]   ────────────────────────▶ rep_tasks (SQLite / tasks_output.json)
                                                 + Audit Log (triggered)
