export interface ErpAccount {
  account_id: string;
  account_name: string;
  pricing_tier: string;
  discount_pct: number;
  assigned_rep: string;
  rep_email: string;
  region: string;
}

export interface ErpSku {
  sku: string;
  product_name: string;
  category: string;
  stock_quantity: number;
  reorder_threshold: number;
  unit_price_usd: number;
  warehouse_code: string;
  last_synced_at: string;
}

export interface SpecViewPayload {
  event_id: string;
  account_id: string;
  sku: string;
  timestamp: string;
}

export interface RepTask {
  task_id: string;
  triggering_event_id: string;
  account_id: string;
  account_name: string;
  pricing_tier: string;
  assigned_rep: string;
  rep_email: string;
  sku: string;
  product_name: string;
  stock_quantity: number;
  reorder_threshold: number;
  unit_price_usd: number;
  tier_unit_price_usd: number;
  low_stock_flag: boolean;
  urgency: 'HIGH' | 'NORMAL';
  views_in_24h: number;
  suggested_outreach_note: string;
  rule_version: string;
  created_at: string;
}

export interface ReviewRecord {
  review_id: string;
  event_id: string;
  account_id: string;
  sku: string;
  issue_type: string;
  detail: string;
  status: string;
  created_at: string;
}

export type AuditDecision = 'triggered' | 'ignored' | 'duplicate' | 'fallback';

export interface AuditLogEntry {
  id: number;
  timestamp: string;
  event_id: string;
  account_id: string;
  sku: string;
  decision: AuditDecision;
  reason: string;
}

export interface SpecViewResponse {
  status: 'triggered' | 'ignored' | 'duplicate' | 'fallback_queued';
  event_id: string;
  views_in_24h?: number;
  task_created: boolean;
  message?: string;
  task?: RepTask;
  review_record?: ReviewRecord;
}

export interface PipelineSummary {
  processed_events: number;
  generated_tasks: number;
  urgent_tasks: number;
  review_queue_count: number;
  duplicate_blocks: number;
  rule_version: string;
}

export interface SourceFileDoc {
  path: string;
  language: string;
  content: string;
}
