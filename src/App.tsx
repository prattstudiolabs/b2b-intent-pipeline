import { useCallback, useEffect, useState } from 'react';
import {
  Code2,
  Database,
  FileText,
  ListChecks,
  Menu,
  RotateCcw,
  Webhook,
  X,
} from 'lucide-react';
import {
  fetchAuditLog,
  fetchErpCatalog,
  fetchFastApiFiles,
  fetchReviewQueue,
  fetchSummary,
  fetchTasks,
  fetchTasksOutputRaw,
  resetSeedData,
} from './api/client';
import AuditFallbackView from './components/AuditFallbackView';
import ErpCatalogView from './components/ErpCatalogView';
import FastApiSourceView from './components/FastApiSourceView';
import RepTasksView from './components/RepTasksView';
import WebhookSimulator from './components/WebhookSimulator';
import type {
  AuditLogEntry,
  ErpAccount,
  ErpSku,
  PipelineSummary,
  RepTask,
  ReviewRecord,
  SourceFileDoc,
} from './types/pipeline';

type NavSection = 'simulator' | 'tasks' | 'erp' | 'audit' | 'fastapi';

const NAV_ITEMS: Array<{ id: NavSection; label: string; icon: typeof Webhook }> = [
  { id: 'simulator', label: 'Webhook Simulator', icon: Webhook },
  { id: 'tasks', label: 'Rep Tasks', icon: ListChecks },
  { id: 'erp', label: 'ERP & Fixtures', icon: Database },
  { id: 'audit', label: 'Audit & Fallback', icon: FileText },
  { id: 'fastapi', label: 'FastAPI Project', icon: Code2 },
];

export default function App() {
  const [activeSection, setActiveSection] = useState<NavSection>('simulator');
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [resetting, setResetting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [summary, setSummary] = useState<PipelineSummary>({
    processed_events: 0,
    generated_tasks: 0,
    urgent_tasks: 0,
    review_queue_count: 0,
    duplicate_blocks: 0,
    rule_version: 'intent-24h-v1.0',
  });
  const [tasks, setTasks] = useState<RepTask[]>([]);
  const [rawTasksJson, setRawTasksJson] = useState('[]');
  const [reviewQueue, setReviewQueue] = useState<ReviewRecord[]>([]);
  const [auditEntries, setAuditEntries] = useState<AuditLogEntry[]>([]);
  const [accounts, setAccounts] = useState<ErpAccount[]>([]);
  const [skus, setSkus] = useState<ErpSku[]>([]);
  const [missingSkuCase, setMissingSkuCase] = useState<{ sku: string; description: string } | null>(
    null,
  );
  const [fastApiFiles, setFastApiFiles] = useState<SourceFileDoc[]>([]);

  const refreshData = useCallback(async () => {
    try {
      const [summaryRes, tasksRes, rawJsonRes, reviewRes, auditRes, erpRes] = await Promise.all([
        fetchSummary(),
        fetchTasks(),
        fetchTasksOutputRaw(),
        fetchReviewQueue(),
        fetchAuditLog(),
        fetchErpCatalog(),
      ]);
      setSummary(summaryRes);
      setTasks(tasksRes);
      setRawTasksJson(rawJsonRes);
      setReviewQueue(reviewRes);
      setAuditEntries(auditRes);
      setAccounts(erpRes.accounts);
      setSkus(erpRes.skus);
      setMissingSkuCase(erpRes.missing_sku_test_case);
      setError(null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to reach local pipeline API');
    }
  }, []);

  useEffect(() => {
    let mounted = true;
    (async () => {
      await refreshData();
      try {
        const files = await fetchFastApiFiles();
        if (mounted) setFastApiFiles(files);
      } catch {
        // Non-blocking if source list unavailable
      } finally {
        if (mounted) setLoading(false);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [refreshData]);

  const handleReset = async () => {
    setResetting(true);
    try {
      await resetSeedData();
      await refreshData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Reset failed');
    } finally {
      setResetting(false);
    }
  };

  const activeNavLabel = NAV_ITEMS.find((item) => item.id === activeSection)?.label ?? '';

  return (
    <div className="min-h-screen flex bg-[#F8FAFC] text-slate-900">
      {/* Desktop Sidebar */}
      <aside className="hidden lg:flex lg:flex-col lg:w-64 lg:shrink-0 bg-white border-r border-slate-200">
        <div className="h-14 px-6 flex items-center border-b border-slate-200">
          <span className="text-base font-bold tracking-tight text-slate-900 whitespace-nowrap">
            IntentPipe
          </span>
        </div>

        <nav className="flex-1 p-4 space-y-1" aria-label="Pipeline sections">
          {NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = activeSection === item.id;
            const countHint =
              item.id === 'tasks'
                ? summary.generated_tasks
                : item.id === 'audit'
                  ? auditEntries.length
                  : null;
            return (
              <button
                key={item.id}
                type="button"
                onClick={() => setActiveSection(item.id)}
                className={`w-full flex items-center justify-between gap-3 px-3 py-2 text-sm rounded-md transition-colors whitespace-nowrap cursor-pointer ${
                  active
                    ? 'bg-[#0F4C81] text-white font-medium'
                    : 'text-slate-700 hover:bg-slate-100 hover:text-slate-900'
                }`}
              >
                <span className="flex items-center gap-2.5 min-w-0">
                  <Icon className="w-4 h-4 shrink-0" />
                  <span className="truncate">{item.label}</span>
                </span>
                {countHint !== null && (
                  <span
                    className={`text-xs font-mono tabular-nums ${
                      active ? 'text-slate-200' : 'text-slate-400'
                    }`}
                  >
                    {countHint}
                  </span>
                )}
              </button>
            );
          })}
        </nav>

        <div className="p-4 border-t border-slate-200 text-xs text-slate-500 space-y-1">
          <div className="font-medium text-slate-700">Local SQLite Engine</div>
          <div className="font-mono text-[11px] text-slate-500">
            Rule: {summary.rule_version}
          </div>
          <div className="text-[11px] text-slate-500">
            2+ views / 24h window · zero cloud deps
          </div>
        </div>
      </aside>

      {/* Mobile Drawer */}
      {mobileMenuOpen && (
        <div className="fixed inset-0 z-40 lg:hidden flex">
          <div
            className="fixed inset-0 bg-slate-900/40"
            onClick={() => setMobileMenuOpen(false)}
          />
          <aside className="relative z-50 w-64 max-w-[80vw] bg-white border-r border-slate-200 flex flex-col">
            <div className="h-14 px-5 flex items-center justify-between border-b border-slate-200">
              <span className="text-base font-bold tracking-tight text-slate-900">IntentPipe</span>
              <button
                type="button"
                aria-label="Close navigation"
                onClick={() => setMobileMenuOpen(false)}
                className="p-1.5 text-slate-600 hover:text-slate-900 rounded"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <nav className="flex-1 p-3 space-y-1">
              {NAV_ITEMS.map((item) => {
                const Icon = item.icon;
                const active = activeSection === item.id;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => {
                      setActiveSection(item.id);
                      setMobileMenuOpen(false);
                    }}
                    className={`w-full flex items-center gap-2.5 px-3 py-2 text-sm rounded-md whitespace-nowrap ${
                      active
                        ? 'bg-[#0F4C81] text-white font-medium'
                        : 'text-slate-700 hover:bg-slate-100'
                    }`}
                  >
                    <Icon className="w-4 h-4 shrink-0" />
                    <span>{item.label}</span>
                  </button>
                );
              })}
            </nav>
          </aside>
        </div>
      )}

      {/* Main Content Area */}
      <div className="flex-1 flex flex-col min-w-0">
        {/* Top Bar Contract: Breadcrumb on left, 1 primary action on right */}
        <header className="h-14 bg-white border-b border-slate-200 px-6 flex items-center justify-between gap-4 sticky top-0 z-20">
          <div className="flex items-center gap-3 min-w-0">
            <button
              type="button"
              aria-label="Open navigation menu"
              onClick={() => setMobileMenuOpen(true)}
              className="lg:hidden p-1.5 -ml-1.5 text-slate-600 hover:text-slate-900 rounded"
            >
              <Menu className="w-5 h-5" />
            </button>
            <div className="flex items-center gap-2 text-sm min-w-0">
              <span className="text-slate-500 whitespace-nowrap">B2B Pipeline</span>
              <span className="text-slate-300" aria-hidden="true">
                /
              </span>
              <h1 className="font-semibold text-slate-900 truncate">{activeNavLabel}</h1>
            </div>
          </div>

          <button
            type="button"
            onClick={handleReset}
            disabled={resetting}
            className="inline-flex items-center gap-1.5 px-3.5 py-1.5 text-xs font-medium text-slate-700 bg-white border border-slate-300 hover:bg-slate-50 rounded-md transition-colors whitespace-nowrap shrink-0 disabled:opacity-60 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5" />
            {resetting ? 'Resetting...' : 'Reset Seed Data'}
          </button>
        </header>

        <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-8">
          {/* Flat 4-column Summary Strip (Zero-pill, hairline divided, tabular-nums) */}
          <section
            aria-label="Pipeline metrics"
            className="bg-white border border-slate-200 rounded-lg grid grid-cols-2 lg:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-slate-200"
          >
            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Processed Events</div>
              <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {summary.processed_events}
              </div>
              <div className="mt-1 text-xs text-slate-500">Unique deliveries persisted</div>
            </div>

            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Generated Rep Tasks</div>
              <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {summary.generated_tasks}
              </div>
              <div className="mt-1 text-xs text-slate-500 tabular-nums">
                {summary.urgent_tasks} high-urgency low-stock
              </div>
            </div>

            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Fallback Review Queue</div>
              <div className="mt-1.5 text-2xl font-semibold text-amber-700 font-mono tabular-nums">
                {summary.review_queue_count}
              </div>
              <div className="mt-1 text-xs text-slate-500">Missing ERP records handled</div>
            </div>

            <div className="p-5">
              <div className="text-xs font-medium text-slate-500">Duplicate Blocks</div>
              <div className="mt-1.5 text-2xl font-semibold text-slate-900 font-mono tabular-nums">
                {summary.duplicate_blocks}
              </div>
              <div className="mt-1 text-xs text-slate-500">Idempotent retries ignored</div>
            </div>
          </section>

          {error && (
            <div className="p-4 bg-white border border-red-300 rounded-lg text-sm text-red-700">
              {error}
            </div>
          )}

          {loading ? (
            <div className="bg-white border border-slate-200 rounded-lg p-8 space-y-4">
              <div className="h-5 w-48 bg-slate-100 rounded" />
              <div className="h-10 w-full bg-slate-100 rounded" />
              <div className="h-10 w-full bg-slate-100 rounded" />
              <div className="h-10 w-3/4 bg-slate-100 rounded" />
            </div>
          ) : (
            <>
              {activeSection === 'simulator' && (
                <WebhookSimulator
                  accounts={accounts}
                  skus={skus}
                  onEventProcessed={refreshData}
                />
              )}
              {activeSection === 'tasks' && (
                <RepTasksView
                  tasks={tasks}
                  rawTasksJson={rawTasksJson}
                  onGoToSimulator={() => setActiveSection('simulator')}
                />
              )}
              {activeSection === 'erp' && (
                <ErpCatalogView
                  accounts={accounts}
                  skus={skus}
                  missingSkuCase={missingSkuCase}
                />
              )}
              {activeSection === 'audit' && (
                <AuditFallbackView auditEntries={auditEntries} reviewQueue={reviewQueue} />
              )}
              {activeSection === 'fastapi' && <FastApiSourceView files={fastApiFiles} />}
            </>
          )}
        </main>
      </div>
    </div>
  );
}
