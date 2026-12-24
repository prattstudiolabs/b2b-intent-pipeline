import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import type {
  AuditDecision,
  AuditLogEntry,
  ErpAccount,
  ErpSku,
  PipelineSummary,
  RepTask,
  ReviewRecord,
  SpecViewPayload,
  SpecViewResponse,
} from '../src/types/pipeline.ts';

export const RULE_VERSION = 'intent-24h-v1.0';
const WINDOW_MS = 24 * 60 * 60 * 1000;
const MIN_VIEWS_TO_TRIGGER = 2;

const ROOT_DIR = process.cwd();
const DATA_DIR = path.resolve(ROOT_DIR, 'data');
export const DB_PATH = path.join(DATA_DIR, 'pipeline.db');
export const TASKS_JSON_PATH = path.join(DATA_DIR, 'tasks_output.json');
export const AUDIT_LOG_PATH = path.join(DATA_DIR, 'audit_log.jsonl');
export const FIXTURES_PATH = path.join(DATA_DIR, 'seed_fixtures.json');

interface SeedFixtures {
  accounts: ErpAccount[];
  skus: ErpSku[];
  missing_sku_test_case: {
    sku: string;
    description: string;
  };
}

let dbInstance: DatabaseSync | null = null;

function utcNowIso(): string {
  return new Date().toISOString().replace(/\.\d{3}Z$/, 'Z');
}

function getDb(): DatabaseSync {
  if (!dbInstance) {
    fs.mkdirSync(DATA_DIR, { recursive: true });
    dbInstance = new DatabaseSync(DB_PATH);
    initSchema(dbInstance);
    ensureSeeded(dbInstance);
  }
  return dbInstance;
}

function initSchema(db: DatabaseSync): void {
  db.exec(`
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
  `);
}

function loadFixtures(): SeedFixtures {
  const raw = fs.readFileSync(FIXTURES_PATH, 'utf-8');
  return JSON.parse(raw) as SeedFixtures;
}

function seedErpTables(db: DatabaseSync): void {
  const fixtures = loadFixtures();
  const insertAccount = db.prepare(`
    INSERT OR REPLACE INTO erp_accounts
      (account_id, account_name, pricing_tier, discount_pct, assigned_rep, rep_email, region)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `);
  for (const acct of fixtures.accounts) {
    insertAccount.run(
      acct.account_id,
      acct.account_name,
      acct.pricing_tier,
      acct.discount_pct,
      acct.assigned_rep,
      acct.rep_email,
      acct.region,
    );
  }

  const insertSku = db.prepare(`
    INSERT OR REPLACE INTO erp_skus
      (sku, product_name, category, stock_quantity, reorder_threshold, unit_price_usd, warehouse_code, last_synced_at)
    VALUES (?, ?, ?, ?, ?, ?, ?, ?)
  `);
  for (const sku of fixtures.skus) {
    insertSku.run(
      sku.sku,
      sku.product_name,
      sku.category,
      sku.stock_quantity,
      sku.reorder_threshold,
      sku.unit_price_usd,
      sku.warehouse_code,
      sku.last_synced_at,
    );
  }
}

function ensureSeeded(db: DatabaseSync): void {
  const row = db.prepare('SELECT COUNT(*) AS count FROM erp_accounts').get() as { count: number };
  if (!row || row.count === 0) {
    seedErpTables(db);
  }
  if (!fs.existsSync(TASKS_JSON_PATH)) {
    fs.writeFileSync(TASKS_JSON_PATH, '[]\n', 'utf-8');
  }
  if (!fs.existsSync(AUDIT_LOG_PATH)) {
    fs.writeFileSync(AUDIT_LOG_PATH, '', 'utf-8');
  }
}

function serializeTask(row: Record<string, unknown>): RepTask {
  return {
    task_id: String(row.task_id),
    triggering_event_id: String(row.triggering_event_id),
    account_id: String(row.account_id),
    account_name: String(row.account_name),
    pricing_tier: String(row.pricing_tier),
    assigned_rep: String(row.assigned_rep),
    rep_email: String(row.rep_email),
    sku: String(row.sku),
    product_name: String(row.product_name),
    stock_quantity: Number(row.stock_quantity),
    reorder_threshold: Number(row.reorder_threshold),
    unit_price_usd: Number(row.unit_price_usd),
    tier_unit_price_usd: Number(row.tier_unit_price_usd),
    low_stock_flag: Number(row.low_stock_flag) === 1,
    urgency: String(row.urgency) === 'HIGH' ? 'HIGH' : 'NORMAL',
    views_in_24h: Number(row.views_in_24h),
    suggested_outreach_note: String(row.suggested_outreach_note),
    rule_version: String(row.rule_version),
    created_at: String(row.created_at),
  };
}

function syncTasksJson(db: DatabaseSync): void {
  const rows = db
    .prepare('SELECT * FROM rep_tasks ORDER BY created_at DESC')
    .all() as Record<string, unknown>[];
  const tasks = rows.map(serializeTask);
  fs.writeFileSync(TASKS_JSON_PATH, `${JSON.stringify(tasks, null, 2)}\n`, 'utf-8');
}

function appendAudit(
  db: DatabaseSync,
  params: {
    event_id: string;
    account_id: string;
    sku: string;
    decision: AuditDecision;
    reason: string;
  },
): void {
  const timestamp = utcNowIso();
  db.prepare(`
    INSERT INTO audit_log (timestamp, event_id, account_id, sku, decision, reason)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    timestamp,
    params.event_id,
    params.account_id,
    params.sku,
    params.decision,
    params.reason,
  );

  const line = JSON.stringify({
    timestamp,
    event_id: params.event_id,
    account_id: params.account_id,
    sku: params.sku,
    decision: params.decision,
    reason: params.reason,
  });
  fs.appendFileSync(AUDIT_LOG_PATH, `${line}\n`, 'utf-8');
}

function buildOutreachNote(params: {
  accountName: string;
  pricingTier: string;
  sku: string;
  productName: string;
  stockQuantity: number;
  tierUnitPrice: number;
  viewsIn24h: number;
  lowStock: boolean;
}): string {
  const priceText = params.tierUnitPrice.toLocaleString('en-US', {
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
  });
  if (params.lowStock) {
    return `${params.accountName} (${params.pricingTier} tier) viewed ${params.sku} (${params.productName}) ${params.viewsIn24h} times in 24h. Warehouse inventory is low (${params.stockQuantity} units left). Reach out immediately with ${params.pricingTier} pricing ($${priceText}/unit) and offer to reserve stock before allocation runs out.`;
  }
  return `${params.accountName} (${params.pricingTier} tier) viewed ${params.sku} (${params.productName}) ${params.viewsIn24h} times in 24h. Stock is healthy (${params.stockQuantity} units available). Follow up with technical spec confirmation and ${params.pricingTier} quote ($${priceText}/unit).`;
}

const ISO_DATE_RE = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}(?:\.\d+)?(?:Z|[+-]\d{2}:\d{2})$/;

export function validateSpecViewPayload(raw: unknown): { ok: true; data: SpecViewPayload; eventMs: number } | { ok: false; error: string } {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) {
    return { ok: false, error: 'Request body must be a JSON object.' };
  }
  const body = raw as Record<string, unknown>;
  const fields: Array<keyof SpecViewPayload> = ['event_id', 'account_id', 'sku', 'timestamp'];
  for (const field of fields) {
    if (typeof body[field] !== 'string' || body[field].trim().length === 0) {
      return { ok: false, error: `Field '${field}' must be a non-empty string.` };
    }
    if (body[field].trim().length > 128) {
      return { ok: false, error: `Field '${field}' exceeds maximum length (128).` };
    }
  }

  const timestamp = (body.timestamp as string).trim();
  if (!ISO_DATE_RE.test(timestamp)) {
    return { ok: false, error: `Field 'timestamp' must be a valid ISO-8601 UTC/offset timestamp (e.g. 2026-12-24T12:00:00Z).` };
  }
  const parsedMs = Date.parse(timestamp);
  if (Number.isNaN(parsedMs)) {
    return { ok: false, error: `Field 'timestamp' could not be parsed as a valid date.` };
  }

  return {
    ok: true,
    data: {
      event_id: (body.event_id as string).trim(),
      account_id: (body.account_id as string).trim(),
      sku: (body.sku as string).trim(),
      timestamp,
    },
    eventMs: parsedMs,
  };
}

export function processSpecView(
  payload: SpecViewPayload,
  eventMs: number,
): { statusCode: number; body: SpecViewResponse } {
  const db = getDb();
  const receivedAt = utcNowIso();

  // 1. Idempotency check
  const existing = db
    .prepare('SELECT event_id, outcome FROM processed_events WHERE event_id = ?')
    .get(payload.event_id) as { event_id: string; outcome: string } | undefined;

  if (existing) {
    const reason = `Duplicate event_id '${payload.event_id}' ignored (prior outcome: ${existing.outcome}).`;
    appendAudit(db, {
      event_id: payload.event_id,
      account_id: payload.account_id,
      sku: payload.sku,
      decision: 'duplicate',
      reason,
    });
    return {
      statusCode: 200,
      body: {
        status: 'duplicate',
        event_id: payload.event_id,
        task_created: false,
        message: reason,
      },
    };
  }

  // 2. ERP enrichment lookup
  const account = db
    .prepare('SELECT * FROM erp_accounts WHERE account_id = ?')
    .get(payload.account_id) as ErpAccount | undefined;
  const skuRow = db
    .prepare('SELECT * FROM erp_skus WHERE sku = ?')
    .get(payload.sku) as ErpSku | undefined;

  if (!account || !skuRow) {
    const missingParts: string[] = [];
    if (!account) missingParts.push(`account '${payload.account_id}'`);
    if (!skuRow) missingParts.push(`SKU '${payload.sku}'`);

    const issueType =
      !skuRow && account
        ? 'missing_sku'
        : !account && skuRow
          ? 'missing_account'
          : 'missing_account_and_sku';
    const detail = `ERP enrichment fallback: missing ${missingParts.join(' and ')}.`;
    console.warn(`[intent-pipeline] WARN ${detail} Event ${payload.event_id} routed to review_queue.`);

    const reviewId = `REV-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

    db.prepare(`
      INSERT INTO processed_events
        (event_id, account_id, sku, event_timestamp, event_timestamp_ms, outcome, received_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      payload.event_id,
      payload.account_id,
      payload.sku,
      payload.timestamp,
      eventMs,
      'fallback',
      receivedAt,
    );

    db.prepare(`
      INSERT INTO review_queue
        (review_id, event_id, account_id, sku, issue_type, detail, status, created_at)
      VALUES (?, ?, ?, ?, ?, ?, 'pending_review', ?)
    `).run(
      reviewId,
      payload.event_id,
      payload.account_id,
      payload.sku,
      issueType,
      detail,
      receivedAt,
    );

    appendAudit(db, {
      event_id: payload.event_id,
      account_id: payload.account_id,
      sku: payload.sku,
      decision: 'fallback',
      reason: `${detail} Queued as ${reviewId}.`,
    });

    const reviewRecord: ReviewRecord = {
      review_id: reviewId,
      event_id: payload.event_id,
      account_id: payload.account_id,
      sku: payload.sku,
      issue_type: issueType,
      detail,
      status: 'pending_review',
      created_at: receivedAt,
    };

    return {
      statusCode: 202,
      body: {
        status: 'fallback_queued',
        event_id: payload.event_id,
        task_created: false,
        message: `${detail} Queued as ${reviewId}.`,
        review_record: reviewRecord,
      },
    };
  }

  // 3. Record valid spec view & evaluate 24h rolling window
  db.prepare(`
    INSERT INTO spec_view_events
      (event_id, account_id, sku, event_timestamp, event_timestamp_ms, received_at)
    VALUES (?, ?, ?, ?, ?, ?)
  `).run(
    payload.event_id,
    payload.account_id,
    payload.sku,
    payload.timestamp,
    eventMs,
    receivedAt,
  );

  const windowStartMs = eventMs - WINDOW_MS;
  const countRow = db
    .prepare(`
      SELECT COUNT(*) AS count FROM spec_view_events
      WHERE account_id = ? AND sku = ?
        AND event_timestamp_ms >= ? AND event_timestamp_ms <= ?
    `)
    .get(payload.account_id, payload.sku, windowStartMs, eventMs) as { count: number };

  const viewsIn24h = Number(countRow.count);

  if (viewsIn24h < MIN_VIEWS_TO_TRIGGER) {
    const reason = `Recorded view (${viewsIn24h}/${MIN_VIEWS_TO_TRIGGER} within 24h window) for ${account.account_name} on ${skuRow.sku}; threshold not yet met.`;
    db.prepare(`
      INSERT INTO processed_events
        (event_id, account_id, sku, event_timestamp, event_timestamp_ms, outcome, received_at)
      VALUES (?, ?, ?, ?, ?, ?, ?)
    `).run(
      payload.event_id,
      payload.account_id,
      payload.sku,
      payload.timestamp,
      eventMs,
      'ignored',
      receivedAt,
    );
    appendAudit(db, {
      event_id: payload.event_id,
      account_id: payload.account_id,
      sku: payload.sku,
      decision: 'ignored',
      reason,
    });
    return {
      statusCode: 200,
      body: {
        status: 'ignored',
        event_id: payload.event_id,
        views_in_24h: viewsIn24h,
        task_created: false,
        message: reason,
      },
    };
  }

  // 4. Generate enriched sales rep task
  const lowStock = skuRow.stock_quantity <= skuRow.reorder_threshold;
  const urgency: 'HIGH' | 'NORMAL' = lowStock ? 'HIGH' : 'NORMAL';
  const tierUnitPrice = Math.round(skuRow.unit_price_usd * (1 - account.discount_pct / 100) * 100) / 100;
  const note = buildOutreachNote({
    accountName: account.account_name,
    pricingTier: account.pricing_tier,
    sku: skuRow.sku,
    productName: skuRow.product_name,
    stockQuantity: skuRow.stock_quantity,
    tierUnitPrice,
    viewsIn24h,
    lowStock,
  });
  const taskId = `TSK-${crypto.randomBytes(4).toString('hex').toUpperCase()}`;

  db.prepare(`
    INSERT INTO rep_tasks (
      task_id, triggering_event_id, account_id, account_name, pricing_tier,
      assigned_rep, rep_email, sku, product_name, stock_quantity,
      reorder_threshold, unit_price_usd, tier_unit_price_usd,
      low_stock_flag, urgency, views_in_24h, suggested_outreach_note,
      rule_version, created_at
    )
    VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
  `).run(
    taskId,
    payload.event_id,
    account.account_id,
    account.account_name,
    account.pricing_tier,
    account.assigned_rep,
    account.rep_email,
    skuRow.sku,
    skuRow.product_name,
    skuRow.stock_quantity,
    skuRow.reorder_threshold,
    skuRow.unit_price_usd,
    tierUnitPrice,
    lowStock ? 1 : 0,
    urgency,
    viewsIn24h,
    note,
    RULE_VERSION,
    receivedAt,
  );

  db.prepare(`
    INSERT INTO processed_events
      (event_id, account_id, sku, event_timestamp, event_timestamp_ms, outcome, received_at)
    VALUES (?, ?, ?, ?, ?, ?, ?)
  `).run(
    payload.event_id,
    payload.account_id,
    payload.sku,
    payload.timestamp,
    eventMs,
    'triggered',
    receivedAt,
  );

  const reason = `Triggered rep task ${taskId} for ${account.assigned_rep} (${viewsIn24h} views in 24h, urgency=${urgency}, rule=${RULE_VERSION}).`;
  appendAudit(db, {
    event_id: payload.event_id,
    account_id: payload.account_id,
    sku: payload.sku,
    decision: 'triggered',
    reason,
  });

  syncTasksJson(db);

  const createdRow = db
    .prepare('SELECT * FROM rep_tasks WHERE task_id = ?')
    .get(taskId) as Record<string, unknown>;

  return {
    statusCode: 201,
    body: {
      status: 'triggered',
      event_id: payload.event_id,
      views_in_24h: viewsIn24h,
      task_created: true,
      message: reason,
      task: serializeTask(createdRow),
    },
  };
}

export function getTasks(urgency?: string): RepTask[] {
  const db = getDb();
  if (urgency === 'HIGH' || urgency === 'NORMAL') {
    const rows = db
      .prepare('SELECT * FROM rep_tasks WHERE urgency = ? ORDER BY created_at DESC')
      .all(urgency) as Record<string, unknown>[];
    return rows.map(serializeTask);
  }
  const rows = db
    .prepare('SELECT * FROM rep_tasks ORDER BY created_at DESC')
    .all() as Record<string, unknown>[];
  return rows.map(serializeTask);
}

export function getReviewQueue(): ReviewRecord[] {
  const db = getDb();
  const rows = db
    .prepare('SELECT * FROM review_queue ORDER BY created_at DESC')
    .all() as unknown as ReviewRecord[];
  return rows;
}

export function getAuditLog(decision?: string): AuditLogEntry[] {
  const db = getDb();
  const allowed: AuditDecision[] = ['triggered', 'ignored', 'duplicate', 'fallback'];
  if (decision && allowed.includes(decision as AuditDecision)) {
    return db
      .prepare('SELECT * FROM audit_log WHERE decision = ? ORDER BY id DESC LIMIT 200')
      .all(decision) as unknown as AuditLogEntry[];
  }
  return db
    .prepare('SELECT * FROM audit_log ORDER BY id DESC LIMIT 200')
    .all() as unknown as AuditLogEntry[];
}

export function getErpCatalog(): {
  accounts: ErpAccount[];
  skus: ErpSku[];
  missing_sku_test_case: SeedFixtures['missing_sku_test_case'];
} {
  const db = getDb();
  const fixtures = loadFixtures();
  const accounts = db
    .prepare('SELECT * FROM erp_accounts ORDER BY account_id ASC')
    .all() as unknown as ErpAccount[];
  const skus = db
    .prepare('SELECT * FROM erp_skus ORDER BY sku ASC')
    .all() as unknown as ErpSku[];
  return {
    accounts,
    skus,
    missing_sku_test_case: fixtures.missing_sku_test_case,
  };
}

export function getSummary(): PipelineSummary {
  const db = getDb();
  const processed = db.prepare('SELECT COUNT(*) AS c FROM processed_events').get() as { c: number };
  const tasks = db.prepare('SELECT COUNT(*) AS c FROM rep_tasks').get() as { c: number };
  const urgent = db.prepare("SELECT COUNT(*) AS c FROM rep_tasks WHERE urgency = 'HIGH'").get() as { c: number };
  const review = db.prepare('SELECT COUNT(*) AS c FROM review_queue').get() as { c: number };
  const dupes = db.prepare("SELECT COUNT(*) AS c FROM audit_log WHERE decision = 'duplicate'").get() as { c: number };
  return {
    processed_events: Number(processed.c),
    generated_tasks: Number(tasks.c),
    urgent_tasks: Number(urgent.c),
    review_queue_count: Number(review.c),
    duplicate_blocks: Number(dupes.c),
    rule_version: RULE_VERSION,
  };
}

export function getTasksOutputRaw(): string {
  getDb();
  if (!fs.existsSync(TASKS_JSON_PATH)) {
    return '[]\n';
  }
  return fs.readFileSync(TASKS_JSON_PATH, 'utf-8');
}

export function resetPipelineState(): PipelineSummary {
  const db = getDb();
  db.exec(`
    DELETE FROM spec_view_events;
    DELETE FROM processed_events;
    DELETE FROM rep_tasks;
    DELETE FROM review_queue;
    DELETE FROM audit_log;
  `);
  seedErpTables(db);
  fs.writeFileSync(TASKS_JSON_PATH, '[]\n', 'utf-8');
  fs.writeFileSync(AUDIT_LOG_PATH, '', 'utf-8');
  return getSummary();
}
