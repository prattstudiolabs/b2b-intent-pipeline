import { useMemo, useState } from 'react';
import { Check, Copy, Play } from 'lucide-react';
import { postSpecView } from '../api/client';
import type { ErpAccount, ErpSku, SpecViewPayload, SpecViewResponse } from '../types/pipeline';

interface WebhookSimulatorProps {
  accounts: ErpAccount[];
  skus: ErpSku[];
  onEventProcessed: () => Promise<void>;
}

interface PresetScenario {
  id: string;
  label: string;
  summary: string;
  expected: string;
  payload: SpecViewPayload;
}

const PRESET_SCENARIOS: PresetScenario[] = [
  {
    id: 'single-view',
    label: '1. Single View',
    summary: 'First view for ACC-1001 on IND-BRG-205',
    expected: 'HTTP 200 · ignored (1/2 views)',
    payload: {
      event_id: 'evt-1001',
      account_id: 'ACC-1001',
      sku: 'IND-BRG-205',
      timestamp: '2026-12-24T10:00:00Z',
    },
  },
  {
    id: 'repeat-view',
    label: '2. Repeat View',
    summary: 'Second view within 24h for ACC-1001 on IND-BRG-205',
    expected: 'HTTP 201 · triggered (creates task)',
    payload: {
      event_id: 'evt-1002',
      account_id: 'ACC-1001',
      sku: 'IND-BRG-205',
      timestamp: '2026-12-24T12:15:00Z',
    },
  },
  {
    id: 'duplicate-event',
    label: '3. Duplicate Event ID',
    summary: 'Retry delivery with existing evt-1002',
    expected: 'HTTP 200 · duplicate (idempotent)',
    payload: {
      event_id: 'evt-1002',
      account_id: 'ACC-1001',
      sku: 'IND-BRG-205',
      timestamp: '2026-12-24T12:15:00Z',
    },
  },
  {
    id: 'unknown-sku',
    label: '4. Unknown SKU',
    summary: 'Missing ERP catalog SKU-UNKNOWN-999',
    expected: 'HTTP 202 · fallback (review queue)',
    payload: {
      event_id: 'evt-1003',
      account_id: 'ACC-1001',
      sku: 'SKU-UNKNOWN-999',
      timestamp: '2026-12-24T12:30:00Z',
    },
  },
  {
    id: 'low-stock-first',
    label: '5a. Low-Stock View #1',
    summary: 'ACC-1002 views low-stock IND-VALVE-440 (4 in stock)',
    expected: 'HTTP 200 · ignored (1/2 views)',
    payload: {
      event_id: 'evt-2001',
      account_id: 'ACC-1002',
      sku: 'IND-VALVE-440',
      timestamp: '2026-12-24T13:00:00Z',
    },
  },
  {
    id: 'low-stock-second',
    label: '5b. Low-Stock Urgent',
    summary: 'Repeat view triggers HIGH urgency allocation task',
    expected: 'HTTP 201 · triggered (HIGH urgency)',
    payload: {
      event_id: 'evt-2002',
      account_id: 'ACC-1002',
      sku: 'IND-VALVE-440',
      timestamp: '2026-12-24T14:20:00Z',
    },
  },
];

export default function WebhookSimulator({
  accounts,
  skus,
  onEventProcessed,
}: WebhookSimulatorProps) {
  const [form, setForm] = useState<SpecViewPayload>(PRESET_SCENARIOS[0].payload);
  const [submitting, setSubmitting] = useState(false);
  const [activePresetId, setActivePresetId] = useState<string>(PRESET_SCENARIOS[0].id);
  const [lastResult, setLastResult] = useState<{
    statusCode: number;
    data: SpecViewResponse | { error: string; detail?: string };
    sentAt: string;
  } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [curlTarget, setCurlTarget] = useState<'local-live' | 'fastapi'>('fastapi');
  const [copiedId, setCopiedId] = useState<string | null>(null);

  const baseUrl = useMemo(() => {
    if (curlTarget === 'fastapi') {
      return 'http://127.0.0.1:8000';
    }
    return typeof window !== 'undefined' ? window.location.origin : 'http://127.0.0.1:3000';
  }, [curlTarget]);

  const sendPayload = async (payloadToSend: SpecViewPayload) => {
    setSubmitting(true);
    setErrorMessage(null);
    try {
      const result = await postSpecView(payloadToSend);
      setLastResult({
        statusCode: result.statusCode,
        data: result.data,
        sentAt: new Date().toLocaleTimeString(),
      });
      await onEventProcessed();
    } catch (err) {
      setErrorMessage(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRunPreset = async (preset: PresetScenario) => {
    setActivePresetId(preset.id);
    setForm(preset.payload);
    await sendPayload(preset.payload);
  };

  const handleSubmitForm = async (e: React.FormEvent) => {
    e.preventDefault();
    setActivePresetId('');
    await sendPayload(form);
  };

  const copyText = async (id: string, text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedId(id);
      setTimeout(() => setCopiedId((prev) => (prev === id ? null : prev)), 1500);
    } catch {
      setCopiedId(null);
    }
  };

  const curlCommands = useMemo(
    () => [
      {
        id: 'curl-1',
        title: '1. Normal single view (no task yet)',
        cmd: `curl -s -X POST ${baseUrl}/events/spec-view \\\n  -H "Content-Type: application/json" \\\n  -d '{"event_id":"evt-1001","account_id":"ACC-1001","sku":"IND-BRG-205","timestamp":"2026-12-24T10:00:00Z"}'`,
      },
      {
        id: 'curl-2',
        title: '2. Repeat view within 24h (triggers rep task)',
        cmd: `curl -s -X POST ${baseUrl}/events/spec-view \\\n  -H "Content-Type: application/json" \\\n  -d '{"event_id":"evt-1002","account_id":"ACC-1001","sku":"IND-BRG-205","timestamp":"2026-12-24T12:15:00Z"}'`,
      },
      {
        id: 'curl-3',
        title: '3. Duplicate event_id (idempotency check)',
        cmd: `curl -s -X POST ${baseUrl}/events/spec-view \\\n  -H "Content-Type: application/json" \\\n  -d '{"event_id":"evt-1002","account_id":"ACC-1001","sku":"IND-BRG-205","timestamp":"2026-12-24T12:15:00Z"}'`,
      },
      {
        id: 'curl-4',
        title: '4. Unknown SKU (fallback review queue)',
        cmd: `curl -s -X POST ${baseUrl}/events/spec-view \\\n  -H "Content-Type: application/json" \\\n  -d '{"event_id":"evt-1003","account_id":"ACC-1001","sku":"SKU-UNKNOWN-999","timestamp":"2026-12-24T12:30:00Z"}'`,
      },
      {
        id: 'curl-5',
        title: '5. Inspect created tasks',
        cmd: `curl -s ${baseUrl}/tasks`,
      },
    ],
    [baseUrl],
  );

  const statusTone = (statusCode: number) => {
    if (statusCode === 201) return 'text-emerald-700';
    if (statusCode === 202) return 'text-amber-700';
    if (statusCode >= 400) return 'text-red-700';
    return 'text-slate-700';
  };

  return (
    <div className="space-y-8">
      {/* Guided One-Click Test Scenarios */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              Guided Pipeline Test Scenarios
            </h2>
            <p className="text-sm text-slate-600 mt-0.5">
              Execute each webhook delivery step directly against the local SQLite database.
            </p>
          </div>
          <span className="text-xs font-mono text-slate-500 whitespace-nowrap">
            POST /events/spec-view
          </span>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 divide-y md:divide-y-0 md:gap-px bg-slate-200">
          {PRESET_SCENARIOS.map((preset) => {
            const isSelected = activePresetId === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                disabled={submitting}
                onClick={() => handleRunPreset(preset)}
                className={`text-left p-5 bg-white hover:bg-slate-50 transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#0F4C81] disabled:opacity-60 cursor-pointer ${
                  isSelected ? 'bg-slate-50' : ''
                }`}
              >
                <div className="flex items-center justify-between gap-3">
                  <span className="text-sm font-semibold text-slate-900 whitespace-nowrap">
                    {preset.label}
                  </span>
                  <Play className="w-3.5 h-3.5 text-[#0F4C81] shrink-0" />
                </div>
                <p className="text-xs text-slate-600 mt-1.5 leading-relaxed">{preset.summary}</p>
                <p className="text-xs font-mono text-slate-500 mt-2.5 tabular-nums">
                  {preset.expected}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      {/* Custom Webhook Composer + Live Response Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-stretch">
        <section className="bg-white border border-slate-200 rounded-lg flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200">
            <h2 className="text-base font-semibold text-slate-900">Custom Spec-View Payload</h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Edit fields manually or select seeded ERP accounts and SKUs.
            </p>
          </div>

          <form onSubmit={handleSubmitForm} className="p-6 space-y-4 flex-1 flex flex-col">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="event-id-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Event ID
                </label>
                <input
                  id="event-id-input"
                  type="text"
                  required
                  value={form.event_id}
                  onChange={(e) => setForm((f) => ({ ...f, event_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] focus:border-[#0F4C81]"
                  placeholder="evt-1001"
                />
              </div>

              <div>
                <label
                  htmlFor="timestamp-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Timestamp (ISO-8601)
                </label>
                <input
                  id="timestamp-input"
                  type="text"
                  required
                  value={form.timestamp}
                  onChange={(e) => setForm((f) => ({ ...f, timestamp: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] focus:border-[#0F4C81]"
                  placeholder="2026-12-24T12:00:00Z"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label
                  htmlFor="account-id-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  Account ID
                </label>
                <input
                  id="account-id-input"
                  type="text"
                  list="erp-account-options"
                  required
                  value={form.account_id}
                  onChange={(e) => setForm((f) => ({ ...f, account_id: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] focus:border-[#0F4C81]"
                  placeholder="ACC-1001"
                />
                <datalist id="erp-account-options">
                  {accounts.map((a) => (
                    <option key={a.account_id} value={a.account_id}>
                      {a.account_name} ({a.pricing_tier})
                    </option>
                  ))}
                  <option value="ACC-UNKNOWN-999">Unknown Account (Fallback Test)</option>
                </datalist>
              </div>

              <div>
                <label
                  htmlFor="sku-input"
                  className="block text-xs font-medium text-slate-700 mb-1.5"
                >
                  SKU
                </label>
                <input
                  id="sku-input"
                  type="text"
                  list="erp-sku-options"
                  required
                  value={form.sku}
                  onChange={(e) => setForm((f) => ({ ...f, sku: e.target.value }))}
                  className="w-full px-3 py-2 text-sm font-mono bg-white border border-slate-300 rounded-md text-slate-900 focus:outline-none focus:ring-2 focus:ring-[#0F4C81] focus:border-[#0F4C81]"
                  placeholder="IND-BRG-205"
                />
                <datalist id="erp-sku-options">
                  {skus.map((s) => (
                    <option key={s.sku} value={s.sku}>
                      {s.product_name} (Stock: {s.stock_quantity})
                    </option>
                  ))}
                  <option value="SKU-UNKNOWN-999">Unknown SKU (Fallback Test)</option>
                </datalist>
              </div>
            </div>

            <div className="pt-2 mt-auto flex items-center justify-between gap-4 border-t border-slate-100">
              <button
                type="button"
                onClick={() =>
                  setForm((f) => ({
                    ...f,
                    event_id: `evt-${Math.floor(1000 + Math.random() * 9000)}`,
                    timestamp: new Date().toISOString().replace(/\.\d{3}Z$/, 'Z'),
                  }))
                }
                className="text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap cursor-pointer"
              >
                Generate New Event ID
              </button>

              <button
                type="submit"
                disabled={submitting}
                className="px-4 py-2 text-sm font-medium text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
              >
                {submitting ? 'Sending...' : 'Send Webhook Event'}
              </button>
            </div>
          </form>
        </section>

        {/* Live HTTP Response Inspector */}
        <section className="bg-white border border-slate-200 rounded-lg flex flex-col">
          <div className="px-6 py-4 border-b border-slate-200 flex items-center justify-between gap-4">
            <div>
              <h2 className="text-base font-semibold text-slate-900">Webhook Response</h2>
              <p className="text-xs text-slate-500 mt-0.5">
                Live server output from SQLite rule evaluation.
              </p>
            </div>
            {lastResult && (
              <div className="text-xs font-mono tabular-nums flex items-center gap-2 whitespace-nowrap">
                <span className={`font-semibold ${statusTone(lastResult.statusCode)}`}>
                  HTTP {lastResult.statusCode}
                </span>
                <span aria-hidden="true" className="text-slate-300">
                  ·
                </span>
                <span className="text-slate-500">{lastResult.sentAt}</span>
              </div>
            )}
          </div>

          <div className="p-6 flex-1 flex flex-col">
            {errorMessage && (
              <p className="text-sm text-red-700 mb-3">{errorMessage}</p>
            )}
            {lastResult ? (
              <pre className="flex-1 p-4 bg-slate-950 text-slate-100 rounded-md text-xs font-mono overflow-auto max-h-80 leading-relaxed">
                {JSON.stringify(lastResult.data, null, 2)}
              </pre>
            ) : (
              <div className="flex-1 flex flex-col items-center justify-center text-center py-10 text-slate-500">
                <p className="text-sm font-medium text-slate-700">No webhook sent yet</p>
                <p className="text-xs text-slate-500 mt-1 max-w-xs">
                  Select one of the guided scenarios above or submit the custom payload to inspect the pipeline decision.
                </p>
              </div>
            )}
          </div>
        </section>
      </div>

      {/* Verification curl Commands */}
      <section className="bg-white border border-slate-200 rounded-lg">
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3">
          <div>
            <h2 className="text-base font-semibold text-slate-900">
              CLI Verification (`curl`) Commands
            </h2>
            <p className="text-xs text-slate-500 mt-0.5">
              Copy and run these commands against your local FastAPI server or this live endpoint.
            </p>
          </div>
          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start sm:self-auto">
            <button
              type="button"
              onClick={() => setCurlTarget('fastapi')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                curlTarget === 'fastapi'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              FastAPI (:8000)
            </button>
            <button
              type="button"
              onClick={() => setCurlTarget('local-live')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                curlTarget === 'local-live'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Live Preview
            </button>
          </div>
        </div>

        <div className="divide-y divide-slate-200">
          {curlCommands.map((item) => (
            <div key={item.id} className="px-6 py-4 space-y-2">
              <div className="flex items-center justify-between gap-4">
                <span className="text-xs font-medium text-slate-700">{item.title}</span>
                <button
                  type="button"
                  onClick={() => copyText(item.id, item.cmd)}
                  className="inline-flex items-center gap-1.5 text-xs font-medium text-slate-600 hover:text-slate-900 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
                >
                  {copiedId === item.id ? (
                    <>
                      <Check className="w-3.5 h-3.5 text-emerald-700" />
                      Copied
                    </>
                  ) : (
                    <>
                      <Copy className="w-3.5 h-3.5" />
                      Copy
                    </>
                  )}
                </button>
              </div>
              <pre className="p-3 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono text-slate-800 overflow-x-auto leading-relaxed">
                {item.cmd}
              </pre>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
