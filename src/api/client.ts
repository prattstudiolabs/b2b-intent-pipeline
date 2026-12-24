import type {
  AuditLogEntry,
  ErpAccount,
  ErpSku,
  PipelineSummary,
  RepTask,
  ReviewRecord,
  SourceFileDoc,
  SpecViewPayload,
  SpecViewResponse,
} from '../types/pipeline';

async function parseJson<T>(res: Response): Promise<T> {
  const text = await res.text();
  try {
    return JSON.parse(text) as T;
  } catch {
    throw new Error(`Unexpected response (${res.status}): ${text.slice(0, 160)}`);
  }
}

export async function postSpecView(
  payload: SpecViewPayload,
): Promise<{ statusCode: number; data: SpecViewResponse | { error: string; detail?: string } }> {
  const res = await fetch('/events/spec-view', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload),
  });
  const data = await parseJson<SpecViewResponse | { error: string; detail?: string }>(res);
  return { statusCode: res.status, data };
}

export async function fetchSummary(): Promise<PipelineSummary> {
  const res = await fetch('/api/summary');
  if (!res.ok) throw new Error('Failed to load pipeline summary');
  return parseJson<PipelineSummary>(res);
}

export async function fetchTasks(urgency?: string): Promise<RepTask[]> {
  const query = urgency && urgency !== 'ALL' ? `?urgency=${encodeURIComponent(urgency)}` : '';
  const res = await fetch(`/tasks${query}`);
  if (!res.ok) throw new Error('Failed to load rep tasks');
  const data = await parseJson<{ count: number; tasks: RepTask[] }>(res);
  return data.tasks;
}

export async function fetchTasksOutputRaw(): Promise<string> {
  const res = await fetch('/tasks-file');
  if (!res.ok) throw new Error('Failed to load tasks_output.json');
  return res.text();
}

export async function fetchReviewQueue(): Promise<ReviewRecord[]> {
  const res = await fetch('/review-queue');
  if (!res.ok) throw new Error('Failed to load review queue');
  const data = await parseJson<{ count: number; items: ReviewRecord[] }>(res);
  return data.items;
}

export async function fetchAuditLog(decision?: string): Promise<AuditLogEntry[]> {
  const query = decision && decision !== 'all' ? `?decision=${encodeURIComponent(decision)}` : '';
  const res = await fetch(`/audit-log${query}`);
  if (!res.ok) throw new Error('Failed to load audit log');
  const data = await parseJson<{ count: number; entries: AuditLogEntry[] }>(res);
  return data.entries;
}

export async function fetchErpCatalog(): Promise<{
  accounts: ErpAccount[];
  skus: ErpSku[];
  missing_sku_test_case: { sku: string; description: string };
}> {
  const res = await fetch('/erp/catalog');
  if (!res.ok) throw new Error('Failed to load ERP catalog');
  return parseJson(res);
}

export async function resetSeedData(): Promise<PipelineSummary> {
  const res = await fetch('/admin/reset', { method: 'POST' });
  if (!res.ok) throw new Error('Failed to reset pipeline state');
  const data = await parseJson<{ status: string; summary: PipelineSummary }>(res);
  return data.summary;
}

export async function fetchFastApiFiles(): Promise<SourceFileDoc[]> {
  const res = await fetch('/api/fastapi-files');
  if (!res.ok) throw new Error('Failed to load FastAPI source files');
  const data = await parseJson<{ files: SourceFileDoc[] }>(res);
  return data.files;
}
