import { Fragment, useMemo, useState } from 'react';
import { ChevronDown, ChevronRight, Search } from 'lucide-react';
import type { RepTask } from '../types/pipeline';

interface RepTasksViewProps {
  tasks: RepTask[];
  rawTasksJson: string;
  onGoToSimulator: () => void;
}

export default function RepTasksView({
  tasks,
  rawTasksJson,
  onGoToSimulator,
}: RepTasksViewProps) {
  const [urgencyFilter, setUrgencyFilter] = useState<'ALL' | 'HIGH' | 'NORMAL'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [viewMode, setViewMode] = useState<'table' | 'json'>('table');
  const [expandedTaskId, setExpandedTaskId] = useState<string | null>(null);

  const filteredTasks = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return tasks.filter((t) => {
      if (urgencyFilter !== 'ALL' && t.urgency !== urgencyFilter) {
        return false;
      }
      if (!q) return true;
      return (
        t.task_id.toLowerCase().includes(q) ||
        t.account_name.toLowerCase().includes(q) ||
        t.account_id.toLowerCase().includes(q) ||
        t.sku.toLowerCase().includes(q) ||
        t.assigned_rep.toLowerCase().includes(q)
      );
    });
  }, [tasks, urgencyFilter, searchQuery]);

  return (
    <div className="space-y-6">
      <div className="bg-white border border-slate-200 rounded-lg">
        {/* Toolbar */}
        <div className="px-6 py-4 border-b border-slate-200 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
          <div className="flex flex-wrap items-center gap-3">
            <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md">
              {(['ALL', 'HIGH', 'NORMAL'] as const).map((level) => (
                <button
                  key={level}
                  type="button"
                  onClick={() => setUrgencyFilter(level)}
                  className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                    urgencyFilter === level
                      ? 'bg-white text-slate-900 shadow-xs'
                      : 'text-slate-600 hover:text-slate-900'
                  }`}
                >
                  {level === 'ALL' ? 'All Tasks' : level === 'HIGH' ? 'High Urgency' : 'Normal'}
                </button>
              ))}
            </div>

            <div className="relative">
              <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Filter by account, SKU, or rep..."
                className="pl-8 pr-3 py-1.5 text-xs bg-white border border-slate-300 rounded-md text-slate-900 w-64 focus:outline-none focus:ring-2 focus:ring-[#0F4C81]"
              />
            </div>
          </div>

          <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start lg:self-auto">
            <button
              type="button"
              onClick={() => setViewMode('table')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'table'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Structured Table
            </button>
            <button
              type="button"
              onClick={() => setViewMode('json')}
              className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
                viewMode === 'json'
                  ? 'bg-white text-slate-900 shadow-xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              tasks_output.json
            </button>
          </div>
        </div>

        {/* Content */}
        {viewMode === 'json' ? (
          <div className="p-6">
            <div className="flex items-center justify-between mb-3">
              <span className="text-xs font-mono text-slate-500">
                data/tasks_output.json · synced with SQLite rep_tasks
              </span>
              <span className="text-xs font-mono text-slate-500 tabular-nums">
                {tasks.length} {tasks.length === 1 ? 'record' : 'records'}
              </span>
            </div>
            <pre className="p-4 bg-slate-950 text-slate-100 rounded-md text-xs font-mono overflow-auto max-h-[540px] leading-relaxed">
              {rawTasksJson}
            </pre>
          </div>
        ) : filteredTasks.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">
              {tasks.length === 0 ? 'No sales rep tasks generated yet' : 'No tasks match your filter'}
            </p>
            <p className="text-xs text-slate-500 mt-1 max-w-md mx-auto">
              {tasks.length === 0
                ? 'A task is generated once the same B2B account views the same SKU at least twice within a 24-hour window.'
                : 'Try clearing the urgency filter or search query.'}
            </p>
            {tasks.length === 0 && (
              <button
                type="button"
                onClick={onGoToSimulator}
                className="mt-4 px-4 py-2 text-xs font-medium text-white bg-[#0F4C81] hover:bg-[#0B3A63] rounded-md transition-colors whitespace-nowrap cursor-pointer"
              >
                Open Webhook Simulator
              </button>
            )}
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 pl-6 pr-2 w-10" aria-label="Expand row" />
                  <th className="py-3 px-3 whitespace-nowrap">Task ID</th>
                  <th className="py-3 px-3 whitespace-nowrap">Account & Tier</th>
                  <th className="py-3 px-3 whitespace-nowrap">SKU</th>
                  <th className="py-3 px-3 whitespace-nowrap">Assigned Rep</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Stock</th>
                  <th className="py-3 px-3 text-right whitespace-nowrap">Tier Price</th>
                  <th className="py-3 px-3 whitespace-nowrap">Urgency</th>
                  <th className="py-3 pl-3 pr-6 text-right whitespace-nowrap">24h Views</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-sm">
                {filteredTasks.map((task) => {
                  const isOpen = expandedTaskId === task.task_id;
                  return (
                    <Fragment key={task.task_id}>
                      <tr
                        onClick={() =>
                          setExpandedTaskId((prev) => (prev === task.task_id ? null : task.task_id))
                        }
                        className="hover:bg-slate-50 transition-colors cursor-pointer"
                      >
                        <td className="py-3 pl-6 pr-2 text-slate-400">
                          <button
                            type="button"
                            aria-expanded={isOpen}
                            aria-label={`Toggle details for ${task.task_id}`}
                            className="p-0.5 text-slate-500 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#0F4C81] rounded"
                          >
                            {isOpen ? (
                              <ChevronDown className="w-4 h-4" />
                            ) : (
                              <ChevronRight className="w-4 h-4" />
                            )}
                          </button>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs font-medium text-slate-900 tabular-nums whitespace-nowrap">
                          {task.task_id}
                        </td>
                        <td className="py-3 px-3">
                          <div className="text-sm font-medium text-slate-900">
                            {task.account_name}
                          </div>
                          <div className="text-xs text-slate-500">
                            {task.account_id} · {task.pricing_tier}
                          </div>
                        </td>
                        <td className="py-3 px-3 font-mono text-xs text-slate-800 whitespace-nowrap">
                          {task.sku}
                        </td>
                        <td className="py-3 px-3 text-xs text-slate-700 whitespace-nowrap">
                          {task.assigned_rep}
                        </td>
                        <td
                          className={`py-3 px-3 text-right font-mono text-xs tabular-nums whitespace-nowrap ${
                            task.low_stock_flag ? 'text-red-700 font-semibold' : 'text-slate-700'
                          }`}
                        >
                          {task.stock_quantity}
                        </td>
                        <td className="py-3 px-3 text-right font-mono text-xs text-slate-900 tabular-nums whitespace-nowrap">
                          ${task.tier_unit_price_usd.toLocaleString('en-US', { minimumFractionDigits: 2 })}
                        </td>
                        <td
                          className={`py-3 px-3 text-xs font-semibold whitespace-nowrap ${
                            task.urgency === 'HIGH' ? 'text-red-700' : 'text-emerald-700'
                          }`}
                        >
                          {task.urgency === 'HIGH' ? 'High (Low Stock)' : 'Normal'}
                        </td>
                        <td className="py-3 pl-3 pr-6 text-right font-mono text-xs text-slate-700 tabular-nums whitespace-nowrap">
                          {task.views_in_24h}
                        </td>
                      </tr>

                      {isOpen && (
                        <tr className="bg-slate-50">
                          <td colSpan={9} className="px-14 py-4 space-y-3">
                            <div>
                              <p className="text-xs font-medium text-slate-500">
                                Suggested Sales Rep Outreach Note
                              </p>
                              <p className="text-sm text-slate-900 mt-1 leading-relaxed max-w-4xl">
                                {task.suggested_outreach_note}
                              </p>
                            </div>
                            <div className="flex flex-wrap items-center gap-x-5 gap-y-1 text-xs text-slate-600 font-mono tabular-nums pt-2 border-t border-slate-200">
                              <span>Product: {task.product_name}</span>
                              <span>List: ${task.unit_price_usd.toFixed(2)}</span>
                              <span>Reorder Threshold: {task.reorder_threshold}</span>
                              <span>Trigger Event: {task.triggering_event_id}</span>
                              <span>Rule: {task.rule_version}</span>
                              <span>Created: {task.created_at}</span>
                            </div>
                          </td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
