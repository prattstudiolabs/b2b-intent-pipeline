# IntentPipe — Local Python (FastAPI) + SQLite Prototype

A single-project, zero-cost B2B buyer-intent integration pipeline that converts storefront spec-view webhooks into enriched sales rep tasks using local SQLite and JSON/JSONL output artifacts.

## What Gets Created Locally

- `python_fastapi/data/pipeline.db` — SQLite database containing `erp_accounts`, `erp_skus`, `processed_events`, `spec_view_events`, `rep_tasks`, `review_queue`, and `audit_log`.
- `python_fastapi/data/tasks_output.json` — JSON export synced whenever a rep task is generated.
- `python_fastapi/data/audit_log.jsonl` — Append-only decision log (`triggered`, `ignored`, `duplicate`, `fallback`).

## Quick Start

```bash
cd python_fastapi
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 seed.py
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

Interactive OpenAPI docs are available at `http://127.0.0.1:8000/docs`.

## Seeded ERP Fixtures

`seed.py` loads `../data/seed_fixtures.json`:
- **5 B2B Accounts** (`ACC-1001` through `ACC-1005`) with pricing tiers, discounts, and assigned sales reps.
- **10 Industrial SKUs**, including low-stock items (`IND-VALVE-440` with 4 units, `IND-PUMP-910` with 2 units, `IND-PLC-770` with 6 units) that trigger `urgency: "HIGH"` tasks.
- **Missing SKU Test Case**: `SKU-UNKNOWN-999` is intentionally absent to verify fallback routing.

## Verification `curl` Commands

### 1. Normal single view (no task yet — HTTP 200, decision: `ignored`)
```bash
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt-1001",
    "account_id": "ACC-1001",
    "sku": "IND-BRG-205",
    "timestamp": "2026-12-24T10:00:00Z"
  }' | jq .
```

### 2. Repeat view within 24h (triggers rep task — HTTP 201, decision: `triggered`)
```bash
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt-1002",
    "account_id": "ACC-1001",
    "sku": "IND-BRG-205",
    "timestamp": "2026-12-24T12:15:00Z"
  }' | jq .
```

### 3. Duplicate `event_id` delivery (idempotency check — HTTP 200, decision: `duplicate`)
```bash
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt-1002",
    "account_id": "ACC-1001",
    "sku": "IND-BRG-205",
    "timestamp": "2026-12-24T12:15:00Z"
  }' | jq .
```

### 4. Unknown SKU (fallback review queue — HTTP 202, decision: `fallback`)
```bash
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt-1003",
    "account_id": "ACC-1001",
    "sku": "SKU-UNKNOWN-999",
    "timestamp": "2026-12-24T12:30:00Z"
  }' | jq .
```

### 5. Low-stock repeat views (triggers `HIGH` urgency rep task)
```bash
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt-2001",
    "account_id": "ACC-1002",
    "sku": "IND-VALVE-440",
    "timestamp": "2026-12-24T13:00:00Z"
  }' | jq .

curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{
    "event_id": "evt-2002",
    "account_id": "ACC-1002",
    "sku": "IND-VALVE-440",
    "timestamp": "2026-12-24T14:20:00Z"
  }' | jq .
```

### 6. Inspect created rep tasks, review queue, and audit log
```bash
curl -s http://127.0.0.1:8000/tasks | jq .
curl -s http://127.0.0.1:8000/review-queue | jq .
curl -s http://127.0.0.1:8000/audit-log | jq .
```
