"""
Standalone SQLite seed script for IntentPipe B2B Integration Prototype.
Loads 5 mock B2B accounts and 10 industrial SKUs from seed_fixtures.json.
"""

from __future__ import annotations

import argparse
import json
import sqlite3
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parent
DEFAULT_DB = BASE_DIR / "data" / "pipeline.db"
DEFAULT_FIXTURES = BASE_DIR.parent / "data" / "seed_fixtures.json"


def seed_database(db_path: Path = DEFAULT_DB, fixtures_path: Path = DEFAULT_FIXTURES) -> None:
    if not fixtures_path.exists():
        raise FileNotFoundError(f"Seed fixture file not found: {fixtures_path}")

    fixtures = json.loads(fixtures_path.read_text(encoding="utf-8"))
    db_path.parent.mkdir(parents=True, exist_ok=True)

    conn = sqlite3.connect(str(db_path))
    try:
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
            """
        )

        for acct in fixtures["accounts"]:
            conn.execute(
                """
                INSERT OR REPLACE INTO erp_accounts
                    (account_id, account_name, pricing_tier, discount_pct, assigned_rep, rep_email, region)
                VALUES (?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    acct["account_id"],
                    acct["account_name"],
                    acct["pricing_tier"],
                    acct["discount_pct"],
                    acct["assigned_rep"],
                    acct["rep_email"],
                    acct["region"],
                ),
            )

        for sku in fixtures["skus"]:
            conn.execute(
                """
                INSERT OR REPLACE INTO erp_skus
                    (sku, product_name, category, stock_quantity, reorder_threshold, unit_price_usd, warehouse_code, last_synced_at)
                VALUES (?, ?, ?, ?, ?, ?, ?, ?)
                """,
                (
                    sku["sku"],
                    sku["product_name"],
                    sku["category"],
                    sku["stock_quantity"],
                    sku["reorder_threshold"],
                    sku["unit_price_usd"],
                    sku["warehouse_code"],
                    sku["last_synced_at"],
                ),
            )

        conn.commit()
        print(
            f"Seeded {len(fixtures['accounts'])} B2B accounts and "
            f"{len(fixtures['skus'])} industrial SKUs into {db_path}."
        )
    finally:
        conn.close()


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description="Seed local SQLite mock ERP tables.")
    parser.add_argument("--db", type=Path, default=DEFAULT_DB, help="Target SQLite DB path")
    parser.add_argument("--fixtures", type=Path, default=DEFAULT_FIXTURES, help="Seed fixtures JSON path")
    args = parser.parse_args()
    seed_database(args.db, args.fixtures)
