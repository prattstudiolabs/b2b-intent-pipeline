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
```

### Core Guarantees
* **Idempotency:** Duplicate `event_id` deliveries are safely ignored so webhook retries never produce duplicate rep tasks.
* **Graceful Fallback:** Missing or stale ERP records route to a review queue with a clean warning instead of throwing 500 errors.
* **Auditability:** Every decision (`triggered`, `ignored`, `duplicate`, `fallback`) is appended with a timestamp, rule version, and reason.

## Project Structure

```text
b2b-intent-pipeline/
├── src/                  # Minimal API entry point & pipeline logic
├── data/
│   ├── fixtures.json     # Mock B2B accounts & industrial SKUs (includes low-stock & missing cases)
│   ├── pipeline.db       # Local SQLite database (auto-created on startup)
│   └── audit.log         # Append-only decision log
├── README.md
└── .gitignore
```

## Quick Start

1. **Install dependencies & seed mock data**
   *(Replace with your chosen runtime—e.g., `dotnet restore` or `pip install -r requirements.txt`)*
   ```bash
   # Example: start the local service
   dotnet run
   # or: uvicorn src.main:app --reload
   ```

2. **Inspect generated tasks**
   ```bash
   curl http://localhost:8000/tasks
   ```

## Local Test Commands

Run these in order against a running local server (adjust the port if using .NET's default port).

### 1. Single view (below threshold — no task yet)
```bash
curl -X POST http://localhost:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt_001",
    "account_id": "ACCT-101",
    "sku": "BRG-440-HD",
    "timestamp": "2026-12-24T18:00:00Z"
  }'
```

### 2. Repeat view within 24h (triggers rep task)
```bash
curl -X POST http://localhost:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt_002",
    "account_id": "ACCT-101",
    "sku": "BRG-440-HD",
    "timestamp": "2026-12-24T18:15:00Z"
  }'
```

### 3. Duplicate `event_id` (idempotency check)
```bash
curl -X POST http://localhost:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt_002",
    "account_id": "ACCT-101",
    "sku": "BRG-440-HD",
    "timestamp": "2026-12-24T18:16:00Z"
  }'
```

### 4. Unknown SKU (fallback check)
```bash
curl -X POST http://localhost:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt_003",
    "account_id": "ACCT-101",
    "sku": "SKU-DOES-NOT-EXIST",
    "timestamp": "2026-12-24T18:20:00Z"
  }'
```

### 5. Verify output
```bash
curl http://localhost:8000/tasks
```

## License

Private / Reference Implementation
