"""
IntentPipe B2B Buyer-Intent Integration Pipeline (Python FastAPI + SQLite)
Zero-cost, single-project local prototype converting storefront spec-view webhooks
into enriched sales rep tasks with idempotency, fallback queueing, and audit logging.
"""

from __future__ import annotations

import json
import logging
import sqlite3
import uuid
from contextlib import contextmanager
from datetime import datetime, timedelta, timezone
from pathlib import Path
from typing import Iterator, Literal

from fastapi import FastAPI, HTTPException, Query
from fastapi.responses import JSONResponse
from pydantic import BaseModel, Field, field_validator

RULE_VERSION = "intent-24h-v1.0"
WINDOW_HOURS = 24
MIN_VIEWS_TO_TRIGGER = 2

BASE_DIR = Path(__file__).resolve().parent
DATA_DIR = BASE_DIR / "data"
DB_PATH = DATA_DIR / "pipeline.db"
TASKS_JSON_PATH = DATA_DIR / "tasks_output.json"
AUDIT_LOG_PATH = DATA_DIR / "audit_log.jsonl"
FIXTURES_PATH = BASE_DIR.parent / "data" / "seed_fixtures.json"

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s [intent-pipeline] %(message)s",
)
logger = logging.getLogger("intent-pipeline")

app = FastAPI(
    title="IntentPipe B2B Integration Pipeline",
    description="Converts storefront buyer-intent spec views into enriched sales rep tasks.",
    version="1.0.0",
)


class SpecViewEvent(BaseModel):
    event_id: str = Field(..., min_length=1, max_length=128)
    account_id: str = Field(..., min_length=1, max_length=64)
    sku: str = Field(..., min_length=1, max_length=64)
    timestamp: str = Field(..., min_length=10, max_length=64)

    @field_validator("event_id", "account_id", "sku")
    @classmethod
    def strip_non_empty(cls, value: str) -> str:
        cleaned = value.strip()
        if not cleaned:
            raise ValueError("Field cannot be blank")
        return cleaned

    @field_validator("timestamp")
    @classmethod
    def validate_iso_timestamp(cls, value: str) -> str:
        parse_iso_utc(value)
        return value.strip()


def parse_iso_utc(raw: str) -> datetime:
    normalized = raw.strip()
    if normalized.endswith("Z"):
        normalized = normalized[:-1] + "+00:00"
    try:
        dt = datetime.fromisoformat(normalized)
    except ValueError as exc:
        raise ValueError(f"Invalid ISO-8601 timestamp: {raw}") from exc
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(timezone.utc)


def utc_now_iso() -> str:
    return datetime.now(timezone.utc).replace(microsecond=0).isoformat().replace("+00:00", "Z")


@contextmanager
def get_conn(db_path: Path = DB_PATH) -> Iterator[sqlite3.Connection]:
    db_path.parent.mkdir(parents=True, exist_ok=True)
    conn = sqlite3.connect(str(db_path))
    conn.row_factory = sqlite3.Row
    try:
        yield conn
        conn.commit()
    except Exception:
        conn.rollback()
        raise
    finally:
        conn.close()


def init_schema(conn: sqlite3.Connection) -> None:
    conn.executescript(
        """
        CREATE TABLE IF NOT EXISTS erp_accounts (
            account_id TEXT PRIMARY KEY,
            account_name TEXT NOT NULL,
            pricing_tier TEXT NOT NULL,
            discount_pct REAL NOT NULL DEFAULT 0.0,
            assigned_rep TEXT NOT NULL,
            rep_email TEXT NOT NULL,
            region TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS erp_skus (
            sku TEXT PRIMARY KEY,
            product_name TEXT NOT NULL,
            category TEXT NOT NULL,
            stock_quantity INTEGER NOT NULL,
            reorder_threshold INTEGER NOT NULL,
            unit_price_usd REAL NOT NULL,
            warehouse_code TEXT NOT NULL,
            last_synced_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS processed_events (
            event_id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            sku TEXT NOT NULL,
            event_timestamp TEXT NOT NULL,
            event_timestamp_ms INTEGER NOT NULL,
            outcome TEXT NOT NULL,
            received_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS spec_view_events (
            event_id TEXT PRIMARY KEY,
            account_id TEXT NOT NULL,
            sku TEXT NOT NULL,
            event_timestamp TEXT NOT NULL,
            event_timestamp_ms INTEGER NOT NULL,
            received_at TEXT NOT NULL
        );

        CREATE INDEX IF NOT EXISTS idx_spec_views_acct_sku_ts
            ON spec_view_events (account_id, sku, event_timestamp_ms);

        CREATE TABLE IF NOT EXISTS rep_tasks (
            task_id TEXT PRIMARY KEY,
            triggering_event_id TEXT NOT NULL,
            account_id TEXT NOT NULL,
            account_name TEXT NOT NULL,
            pricing_tier TEXT NOT NULL,
            assigned_rep TEXT NOT NULL,
            rep_email TEXT NOT NULL,
            sku TEXT NOT NULL,
            product_name TEXT NOT NULL,
            stock_quantity INTEGER NOT NULL,
            reorder_threshold INTEGER NOT NULL,
            unit_price_usd REAL NOT NULL,
            tier_unit_price_usd REAL NOT NULL,
            low_stock_flag INTEGER NOT NULL,
            urgency TEXT NOT NULL,
            views_in_24h INTEGER NOT NULL,
            suggested_outreach_note TEXT NOT NULL,
            rule_version TEXT NOT NULL,
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS review_queue (
            review_id TEXT PRIMARY KEY,
            event_id TEXT NOT NULL,
            account_id TEXT NOT NULL,
            sku TEXT NOT NULL,
            issue_type TEXT NOT NULL,
            detail TEXT NOT NULL,
            status TEXT NOT NULL DEFAULT 'pending_review',
            created_at TEXT NOT NULL
        );

        CREATE TABLE IF NOT EXISTS audit_log (
            id INTEGER PRIMARY KEY AUTOINCREMENT,
            timestamp TEXT NOT NULL,
            event_id TEXT NOT NULL,
            account_id TEXT NOT NULL,
            sku TEXT NOT NULL,
            decision TEXT NOT NULL,
            reason TEXT NOT NULL
        );
        """
    )


def append_audit(
    conn: sqlite3.Connection,
    *,
    event_id: str,
    account_id: str,
    sku: str,
    decision: Literal["triggered", "ignored", "duplicate", "fallback"],
    reason: str,
) -> dict:
    ts = utc_now_iso()
    conn.execute(
        """
        INSERT INTO audit_log (timestamp, event_id, account_id, sku, decision, reason)
        VALUES (?, ?, ?, ?, ?, ?)
        """,
        (ts, event_id, account_id, sku, decision, reason),
    )
    entry = {
        "timestamp": ts,
        "event_id": event_id,
        "account_id": account_id,
        "sku": sku,
        "decision": decision,
        "reason": reason,
    }
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    with AUDIT_LOG_PATH.open("a", encoding="utf-8") as fh:
        fh.write(json.dumps(entry) + "\n")
    return entry


def sync_tasks_json(conn: sqlite3.Connection) -> None:
    rows = conn.execute(
        "SELECT * FROM rep_tasks ORDER BY created_at DESC"
    ).fetchall()
    tasks = [serialize_task(row) for row in rows]
    DATA_DIR.mkdir(parents=True, exist_ok=True)
    TASKS_JSON_PATH.write_text(json.dumps(tasks, indent=2), encoding="utf-8")


def serialize_task(row: sqlite3.Row) -> dict:
    data = dict(row)
    data["low_stock_flag"] = bool(data["low_stock_flag"])
    return data


def build_outreach_note(
    account_name: str,
    pricing_tier: str,
    sku: str,
    product_name: str,
    stock_quantity: int,
    tier_unit_price: float,
    views_in_24h: int,
    low_stock: bool,
) -> str:
    if low_stock:
        return (
            f"{account_name} ({pricing_tier} tier) viewed {sku} ({product_name}) "
            f"{views_in_24h} times in 24h. Warehouse inventory is low ({stock_quantity} units left). "
            f"Reach out immediately with {pricing_tier} pricing (${tier_unit_price:,.2f}/unit) "
            f"and offer to reserve stock before allocation runs out."
        )
    return (
        f"{account_name} ({pricing_tier} tier) viewed {sku} ({product_name}) "
        f"{views_in_24h} times in 24h. Stock is healthy ({stock_quantity} units available). "
        f"Follow up with technical spec confirmation and {pricing_tier} quote (${tier_unit_price:,.2f}/unit)."
    )


@app.on_event("startup")
def on_startup() -> None:
    with get_conn() as conn:
        init_schema(conn)
        count = conn.execute("SELECT COUNT(*) FROM erp_accounts").fetchone()[0]
        if count == 0 and FIXTURES_PATH.exists():
            from seed import seed_database

            seed_database(DB_PATH, FIXTURES_PATH)


@app.post("/events/spec-view")
def ingest_spec_view(payload: SpecViewEvent):
    event_dt = parse_iso_utc(payload.timestamp)
    event_ms = int(event_dt.timestamp() * 1000)
    received_at = utc_now_iso()

    with get_conn() as conn:
        # 1. Idempotency check
        existing = conn.execute(
            "SELECT event_id, outcome FROM processed_events WHERE event_id = ?",
            (payload.event_id,),
        ).fetchone()
        if existing is not None:
            reason = f"Duplicate event_id '{payload.event_id}' ignored (prior outcome: {existing['outcome']})."
            append_audit(
                conn,
                event_id=payload.event_id,
                account_id=payload.account_id,
                sku=payload.sku,
                decision="duplicate",
                reason=reason,
            )
            return {
                "status": "duplicate",
                "event_id": payload.event_id,
                "task_created": False,
                "message": reason,
            }

        # 2. ERP enrichment lookup
        account = conn.execute(
            "SELECT * FROM erp_accounts WHERE account_id = ?",
            (payload.account_id,),
        ).fetchone()
        sku_row = conn.execute(
            "SELECT * FROM erp_skus WHERE sku = ?",
            (payload.sku,),
        ).fetchone()

        if account is None or sku_row is None:
            missing_parts = []
            if account is None:
                missing_parts.append(f"account '{payload.account_id}'")
            if sku_row is None:
                missing_parts.append(f"SKU '{payload.sku}'")
            issue_type = "missing_sku" if sku_row is None and account is not None else (
                "missing_account" if account is None and sku_row is not None else "missing_account_and_sku"
            )
            detail = f"ERP enrichment fallback: missing {' and '.join(missing_parts)}."
            logger.warning("%s Event %s routed to review_queue.", detail, payload.event_id)

            review_id = f"REV-{uuid.uuid4().hex[:8].upper()}"
            conn.execute(
                """
                INSERT INTO processed_events
                    (event_id, account_id, sku, event_timestamp, event_timestamp_ms, outcome, received_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (payload.event_id, payload.account_id, payload.sku, payload.timestamp, event_ms, "fallback", received_at),
            )
            conn.execute(
                """
                INSERT INTO review_queue
                    (review_id, event_id, account_id, sku, issue_type, detail, status, created_at)
                VALUES (?, ?, ?, ?, ?, ?, 'pending_review', ?)
                """,
                (review_id, payload.event_id, payload.account_id, payload.sku, issue_type, detail, received_at),
            )
            append_audit(
                conn,
                event_id=payload.event_id,
                account_id=payload.account_id,
                sku=payload.sku,
                decision="fallback",
                reason=f"{detail} Queued as {review_id}.",
            )
            return JSONResponse(
                status_code=202,
                content={
                    "status": "fallback_queued",
                    "event_id": payload.event_id,
                    "task_created": False,
                    "review_record": {
                        "review_id": review_id,
                        "event_id": payload.event_id,
                        "account_id": payload.account_id,
                        "sku": payload.sku,
                        "issue_type": issue_type,
                        "detail": detail,
                        "status": "pending_review",
                        "created_at": received_at,
                    },
                },
            )

        # 3. Record valid spec view & evaluate 24h rolling window
        conn.execute(
            """
            INSERT INTO spec_view_events
                (event_id, account_id, sku, event_timestamp, event_timestamp_ms, received_at)
            VALUES (?, ?, ?, ?, ?, ?)
            """,
            (payload.event_id, payload.account_id, payload.sku, payload.timestamp, event_ms, received_at),
        )

        window_start_ms = int((event_dt - timedelta(hours=WINDOW_HOURS)).timestamp() * 1000)
        views_in_window = conn.execute(
            """
            SELECT COUNT(*) FROM spec_view_events
            WHERE account_id = ? AND sku = ?
              AND event_timestamp_ms >= ? AND event_timestamp_ms <= ?
            """,
            (payload.account_id, payload.sku, window_start_ms, event_ms),
        ).fetchone()[0]

        if views_in_window < MIN_VIEWS_TO_TRIGGER:
            reason = (
                f"Recorded view ({views_in_window}/{MIN_VIEWS_TO_TRIGGER} within {WINDOW_HOURS}h window) "
                f"for {account['account_name']} on {sku_row['sku']}; threshold not yet met."
            )
            conn.execute(
                """
                INSERT INTO processed_events
                    (event_id, account_id, sku, event_timestamp, event_timestamp_ms, outcome, received_at)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (payload.event_id, payload.account_id, payload.sku, payload.timestamp, event_ms, "ignored", received_at),
            )
            append_audit(
                conn,
                event_id=payload.event_id,
                account_id=payload.account_id,
                sku=payload.sku,
                decision="ignored",
                reason=reason,
            )
            return {
                "status": "ignored",
                "event_id": payload.event_id,
                "views_in_24h": views_in_window,
                "task_created": False,
                "message": reason,
            }

        # 4. Generate enriched sales rep task
        low_stock = sku_row["stock_quantity"] <= sku_row["reorder_threshold"]
        urgency = "HIGH" if low_stock else "NORMAL"
        tier_price = round(sku_row["unit_price_usd"] * (1.0 - account["discount_pct"] / 100.0), 2)
        note = build_outreach_note(
            account["account_name"],
            account["pricing_tier"],
            sku_row["sku"],
            sku_row["product_name"],
            sku_row["stock_quantity"],
            tier_price,
            views_in_window,
            low_stock,
        )
        task_id = f"TSK-{uuid.uuid4().hex[:8].upper()}"

        conn.execute(
            """
            INSERT INTO rep_tasks (
                task_id, triggering_event_id, account_id, account_name, pricing_tier,
                assigned_rep, rep_email, sku, product_name, stock_quantity,
                reorder_threshold, unit_price_usd, tier_unit_price_usd,
                low_stock_flag, urgency, views_in_24h, suggested_outreach_note,
                rule_version, created_at
            )
            VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
            """,
            (
                task_id,
                payload.event_id,
                account["account_id"],
                account["account_name"],
                account["pricing_tier"],
                account["assigned_rep"],
                account["rep_email"],
                sku_row["sku"],
                sku_row["product_name"],
                sku_row["stock_quantity"],
                sku_row["reorder_threshold"],
                sku_row["unit_price_usd"],
                tier_price,
                1 if low_stock else 0,
                urgency,
                views_in_window,
                note,
                RULE_VERSION,
                received_at,
            ),
        )
        conn.execute(
            """
            INSERT INTO processed_events
                (event_id, account_id, sku, event_timestamp, event_timestamp_ms, outcome, received_at)
            VALUES (?, ?, ?, ?, ?, ?, ?)
            """,
            (payload.event_id, payload.account_id, payload.sku, payload.timestamp, event_ms, "triggered", received_at),
        )
        reason = (
            f"Triggered rep task {task_id} for {account['assigned_rep']} "
            f"({views_in_window} views in 24h, urgency={urgency}, rule={RULE_VERSION})."
        )
        append_audit(
            conn,
            event_id=payload.event_id,
            account_id=payload.account_id,
            sku=payload.sku,
            decision="triggered",
            reason=reason,
        )
        sync_tasks_json(conn)

        task_row = conn.execute("SELECT * FROM rep_tasks WHERE task_id = ?", (task_id,)).fetchone()
        return JSONResponse(
            status_code=201,
            content={
                "status": "triggered",
                "event_id": payload.event_id,
                "views_in_24h": views_in_window,
                "task_created": True,
                "task": serialize_task(task_row),
            },
        )


@app.get("/tasks")
def list_tasks(urgency: str | None = Query(default=None)):
    if urgency is not None and urgency not in {"HIGH", "NORMAL"}:
        raise HTTPException(status_code=400, detail="urgency must be HIGH or NORMAL")
    with get_conn() as conn:
        if urgency:
            rows = conn.execute(
                "SELECT * FROM rep_tasks WHERE urgency = ? ORDER BY created_at DESC",
                (urgency,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM rep_tasks ORDER BY created_at DESC"
            ).fetchall()
        tasks = [serialize_task(r) for r in rows]
    return {"count": len(tasks), "tasks": tasks}


@app.get("/review-queue")
def list_review_queue():
    with get_conn() as conn:
        rows = conn.execute(
            "SELECT * FROM review_queue ORDER BY created_at DESC"
        ).fetchall()
        items = [dict(r) for r in rows]
    return {"count": len(items), "items": items}


@app.get("/audit-log")
def list_audit_log(decision: str | None = Query(default=None)):
    allowed = {"triggered", "ignored", "duplicate", "fallback"}
    if decision is not None and decision not in allowed:
        raise HTTPException(status_code=400, detail=f"decision must be one of {sorted(allowed)}")
    with get_conn() as conn:
        if decision:
            rows = conn.execute(
                "SELECT * FROM audit_log WHERE decision = ? ORDER BY id DESC LIMIT 200",
                (decision,),
            ).fetchall()
        else:
            rows = conn.execute(
                "SELECT * FROM audit_log ORDER BY id DESC LIMIT 200"
            ).fetchall()
        entries = [dict(r) for r in rows]
    return {"count": len(entries), "entries": entries}
