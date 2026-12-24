import { useMemo, useState } from 'react';
import type { AuditDecision, AuditLogEntry, ReviewRecord } from '../types/pipeline';

interface AuditFallbackViewProps {
  auditEntries: AuditLogEntry[];
  reviewQueue: ReviewRecord[];
}

export default function AuditFallbackView({
  auditEntries,
  reviewQueue,
}: AuditFallbackViewProps) {
  const [section, setSection] = useState<'audit' | 'fallback'>('audit');
  const [decisionFilter, setDecisionFilter] = useState<'all' | AuditDecision>('all');

  const filteredAudit = useMemo(() => {
    if (decisionFilter === 'all') return auditEntries;
    return auditEntries.filter((entry) => entry.decision === decisionFilter);
  }, [auditEntries, decisionFilter]);

  const decisionStyle = (decision: AuditDecision) => {
    switch (decision) {
      case 'triggered':
        return 'text-emerald-700 font-semibold';
      case 'fallback':
        return 'text-amber-700 font-semibold';
      case 'duplicate':
        return 'text-slate-600 font-semibold';
      case 'ignored':
        return 'text-slate-700 font-medium';
    }
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg">
      {/* Header Toolbar */}
      <div className="px-6 py-4 border-b border-slate-200 flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div className="flex items-center gap-1 p-1 bg-slate-100 rounded-md self-start">
          <button
            type="button"
            onClick={() => setSection('audit')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              section === 'audit'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Audit Log ({auditEntries.length})
          </button>
          <button
            type="button"
            onClick={() => setSection('fallback')}
            className={`px-3 py-1.5 text-xs font-medium rounded transition-colors whitespace-nowrap shrink-0 cursor-pointer ${
              section === 'fallback'
                ? 'bg-white text-slate-900 shadow-xs'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Fallback Review Queue ({reviewQueue.length})
          </button>
        </div>

        {section === 'audit' && (
          <div className="flex flex-wrap items-center gap-1 p-1 bg-slate-100 rounded-md self-start md:self-auto">
            {(['all', 'triggered', 'ignored', 'duplicate', 'fallback'] as const).map((dec) => (
              <button
                key={dec}
                type="button"
                onClick={() => setDecisionFilter(dec)}
                className={`px-2.5 py-1 text-xs font-medium rounded transition-colors capitalize whitespace-nowrap shrink-0 cursor-pointer ${
                  decisionFilter === dec
                    ? 'bg-white text-slate-900 shadow-xs'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                {dec}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* Audit Log Table */}
      {section === 'audit' ? (
        filteredAudit.length === 0 ? (
          <div className="px-6 py-14 text-center">
            <p className="text-sm font-medium text-slate-900">No audit entries recorded yet</p>
            <p className="text-xs text-slate-500 mt-1">
              Every pipeline decision (triggered, ignored, duplicate, fallback) is appended to SQLite and data/audit_log.jsonl.
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse">
              <thead>
                <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                  <th className="py-3 pl-6 pr-3 whitespace-nowrap">Timestamp (UTC)</th>
                  <th className="py-3 px-3 whitespace-nowrap">Decision</th>
                  <th className="py-3 px-3 whitespace-nowrap">Event ID</th>
                  <th className="py-3 px-3 whitespace-nowrap">Account / SKU</th>
                  <th className="py-3 pl-3 pr-6">Reason</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-200 text-xs">
                {filteredAudit.map((entry) => (
                  <tr key={entry.id} className="hover:bg-slate-50 transition-colors align-top">
                    <td className="py-3 pl-6 pr-3 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                      {entry.timestamp}
                    </td>
                    <td className={`py-3 px-3 capitalize whitespace-nowrap ${decisionStyle(entry.decision)}`}>
                      {entry.decision}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-900 whitespace-nowrap">
                      {entry.event_id}
                    </td>
                    <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                      {entry.account_id} / {entry.sku}
                    </td>
                    <td className="py-3 pl-3 pr-6 text-slate-700 leading-relaxed">
                      {entry.reason}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )
      ) : reviewQueue.length === 0 ? (
        <div className="px-6 py-14 text-center">
          <p className="text-sm font-medium text-slate-900">Fallback review queue is empty</p>
          <p className="text-xs text-slate-500 mt-1">
            Events referencing missing SKUs or missing accounts are safely routed here instead of returning HTTP 500 errors.
          </p>
        </div>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse">
            <thead>
              <tr className="border-b border-slate-200 bg-slate-50 text-xs font-medium text-slate-600">
                <th className="py-3 pl-6 pr-3 whitespace-nowrap">Review ID</th>
                <th className="py-3 px-3 whitespace-nowrap">Event ID</th>
                <th className="py-3 px-3 whitespace-nowrap">Issue Type</th>
                <th className="py-3 px-3 whitespace-nowrap">Account / SKU</th>
                <th className="py-3 px-3">Detail</th>
                <th className="py-3 pl-3 pr-6 whitespace-nowrap">Queued At</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-200 text-xs">
              {reviewQueue.map((item) => (
                <tr key={item.review_id} className="hover:bg-slate-50 transition-colors align-top">
                  <td className="py-3 pl-6 pr-3 font-mono font-medium text-slate-900 whitespace-nowrap">
                    {item.review_id}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                    {item.event_id}
                  </td>
                  <td className="py-3 px-3 font-mono text-amber-700 font-semibold whitespace-nowrap">
                    {item.issue_type}
                  </td>
                  <td className="py-3 px-3 font-mono text-slate-700 whitespace-nowrap">
                    {item.account_id} / {item.sku}
                  </td>
                  <td className="py-3 px-3 text-slate-700 leading-relaxed">{item.detail}</td>
                  <td className="py-3 pl-3 pr-6 font-mono text-slate-500 tabular-nums whitespace-nowrap">
                    {item.created_at}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
