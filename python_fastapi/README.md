# IntentPipe — Local Python (FastAPI) + SQLite Prototype

A single-project, zero-cost B2B buyer-intent integration pipeline that converts storefront spec-view webhooks into enriched sales rep tasks.

## Quick Start

```bash
cd python_fastapi
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 seed.py
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

## Verification `curl` Commands

### 1. Normal single view (no task yet — decision: `ignored`)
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

### 2. Repeat view within 24h (triggers rep task — decision: `triggered`)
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

### 3. Duplicate `event_id` delivery (idempotency check — decision: `duplicate`)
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

### 5. Inspect created rep tasks, review queue, and audit log
```bash
curl -s http://127.0.0.1:8000/tasks | jq .
curl -s http://127.0.0.1:8000/review-queue | jq .
curl -s http://127.0.0.1:8000/audit-log | jq .
```
