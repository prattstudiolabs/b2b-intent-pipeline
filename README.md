# IntentPipe — B2B Buyer-Intent Integration Prototype

A minimal, local, zero-cost B2B backend integration pipeline that converts storefront buyer-intent events (`POST /events/spec-view`) into enriched sales rep tasks using local SQLite, JSON/JSONL artifacts, and zero external cloud dependencies.

This repository includes:
1. **Standalone Python (FastAPI) + SQLite service** (`python_fastapi/`) — a single runnable backend project with zero paid APIs, Docker, or hosted databases.
2. **Interactive Workbench + Live Local API** (`server.ts`, `server/pipeline.ts`, `src/`) — a React + Express + built-in Node `node:sqlite` dashboard on port `3000` implementing the exact same SQLite schema, rule engine, and HTTP endpoints for visual testing.

---

## Project File Structure

```text
.
├── data/
│   ├── seed_fixtures.json       # 5 mock B2B accounts, 10 industrial SKUs, missing-SKU test case
│   ├── pipeline.db              # Auto-generated local SQLite database
│   ├── tasks_output.json        # Auto-synced JSON export of rep_tasks
│   └── audit_log.jsonl          # Append-only newline-delimited audit log
├── python_fastapi/
│   ├── main.py                  # Standalone FastAPI app + SQLite pipeline engine
│   ├── seed.py                  # Standalone SQLite seeder reading data/seed_fixtures.json
│   ├── requirements.txt         # Minimal Python deps (fastapi, uvicorn, pydantic)
│   └── README.md                # FastAPI-specific quick start & curl guide
├── server/
│   └── pipeline.ts              # Node 22 node:sqlite pipeline implementation (mirrors FastAPI)
├── server.ts                    # Express API + Vite dev middleware on port 3000
├── src/
│   ├── api/client.ts            # Typed frontend API client
│   ├── components/
│   │   ├── WebhookSimulator.tsx # One-click test scenarios, payload editor, curl generator
│   │   ├── RepTasksView.tsx     # Searchable rep_tasks table + tasks_output.json viewer
│   │   ├── ErpCatalogView.tsx   # Seeded B2B accounts & industrial SKU inventory
│   │   ├── AuditFallbackView.tsx# Decision audit log & fallback review queue
│   │   └── FastApiSourceView.tsx# In-app browser for python_fastapi/ source files
│   ├── types/pipeline.ts        # Shared TypeScript interfaces
│   └── App.tsx                  # Main workspace shell
└── package.json
```

---

## Core Workflow & Reliability

1. **Webhook Trigger (`POST /events/spec-view`)**
   Accepts `{ event_id, account_id, sku, timestamp }` (strictly validated; ISO-8601 UTC/offset timestamp required).
2. **Idempotency**
   Every `event_id` is checked against `processed_events`. Duplicate deliveries return `HTTP 200` (`status: "duplicate"`) and never create duplicate tasks.
3. **ERP Enrichment Lookup & Fallback**
   Queries local SQLite `erp_accounts` and `erp_skus` for account name, pricing tier/discount, assigned sales rep, current stock quantity, reorder threshold, and unit price.
   - If the account or SKU is missing, a warning is logged, a `pending_review` record is inserted into `review_queue`, an audit record (`decision: "fallback"`) is written, and the API returns `HTTP 202 Accepted` instead of throwing a `500` error.
4. **24-Hour Rolling Window Rule (`intent-24h-v1.0`)**
   - Fires a structured sales rep task only when the same `account_id` + `sku` has **2 or more views within a 24-hour window**.
   - Computes tier-discounted unit pricing, flags `urgency: "HIGH"` and `low_stock_flag: true` when `stock_quantity <= reorder_threshold`, and generates a tailored outreach note.
   - Persists tasks to SQLite `rep_tasks`, syncs `data/tasks_output.json`, and exposes `GET /tasks`.
5. **Audit Log**
   Appends every decision (`triggered`, `ignored`, `duplicate`, `fallback`) with UTC timestamp and reason to SQLite `audit_log` and local `data/audit_log.jsonl`.

---

## Seeded Mock ERP Fixtures (`data/seed_fixtures.json`)

- **5 B2B Accounts**: `ACC-1001` (Apex Precision Hydraulics — Enterprise), `ACC-1002` (Meridian Heavy Fabrication — Strategic), `ACC-1003` (Cascade Automated Packaging — Preferred), `ACC-1004` (Redstone Energy Systems — Enterprise), `ACC-1005` (Boreal Mining Equipment — Standard).
- **10 Industrial SKUs**: Includes healthy-stock SKUs (`IND-BRG-205`, `IND-MTR-315`, `IND-SENS-108`, `IND-GEAR-602`, `IND-SEAL-504`, `IND-CONV-820`, `IND-FILT-330`) and **low-stock SKUs** (`IND-VALVE-440` with 4/15 stock, `IND-PUMP-910` with 2/8 stock, `IND-PLC-770` with 6/12 stock).
- **Missing SKU Case**: `SKU-UNKNOWN-999` is intentionally omitted from `erp_skus` to verify fallback review routing.

---

## Running Locally

### Option A: Standalone Python (FastAPI) + SQLite (Port 8000)

```bash
cd python_fastapi
python3 -m venv .venv
source .venv/bin/activate
pip install -r requirements.txt
python3 seed.py
uvicorn main:app --host 127.0.0.1 --port 8000 --reload
```

### Option B: Interactive Workbench + Node SQLite Server (Port 3000)

Requires Node.js 22+ (uses built-in `node:sqlite`):

```bash
npm install
npm run dev
```

Open `http://127.0.0.1:3000` to use the interactive simulator, inspect SQLite tables, view `tasks_output.json`, or reset seeded state.

---

## API Endpoints

| Method | Path | Description |
| :--- | :--- | :--- |
| `POST` | `/events/spec-view` | Ingest buyer-intent spec-view webhook event |
| `GET` | `/tasks` | List generated sales rep tasks (optional `?urgency=HIGH\|NORMAL`) |
| `GET` | `/review-queue` | List fallback review records for missing ERP accounts/SKUs |
| `GET` | `/audit-log` | List decision audit entries (optional `?decision=triggered\|ignored\|duplicate\|fallback`) |
| `GET` | `/erp/catalog` | *(Workbench server)* Inspect seeded ERP accounts and SKUs |
| `POST` | `/admin/reset` | *(Workbench server)* Clear events/tasks/logs and re-seed fixtures |

---

## Verification `curl` Commands

Replace `http://127.0.0.1:8000` with `http://127.0.0.1:3000` if testing against the Node workbench server.

```bash
# 1. Normal single view (no task yet — HTTP 200, decision: ignored)
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{"event_id":"evt-1001","account_id":"ACC-1001","sku":"IND-BRG-205","timestamp":"2026-12-24T10:00:00Z"}'

# 2. Repeat view within 24h (triggers rep task — HTTP 201, decision: triggered)
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{"event_id":"evt-1002","account_id":"ACC-1001","sku":"IND-BRG-205","timestamp":"2026-12-24T12:15:00Z"}'

# 3. Duplicate event_id (idempotency check — HTTP 200, decision: duplicate)
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{"event_id":"evt-1002","account_id":"ACC-1001","sku":"IND-BRG-205","timestamp":"2026-12-24T12:15:00Z"}'

# 4. Unknown SKU (fallback review queue — HTTP 202, decision: fallback)
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{"event_id":"evt-1003","account_id":"ACC-1001","sku":"SKU-UNKNOWN-999","timestamp":"2026-12-24T12:30:00Z"}'

# 5. Low-stock repeat views (triggers HIGH urgency task for IND-VALVE-440, stock=4)
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{"event_id":"evt-2001","account_id":"ACC-1002","sku":"IND-VALVE-440","timestamp":"2026-12-24T13:00:00Z"}'
curl -s -X POST http://127.0.0.1:8000/events/spec-view \
  -H "Content-Type: application/json" \
  -d '{"event_id":"evt-2002","account_id":"ACC-1002","sku":"IND-VALVE-440","timestamp":"2026-12-24T14:20:00Z"}'

# 6. Inspect generated tasks, fallback review queue, and audit log
curl -s http://127.0.0.1:8000/tasks
curl -s http://127.0.0.1:8000/review-queue
curl -s http://127.0.0.1:8000/audit-log
```
