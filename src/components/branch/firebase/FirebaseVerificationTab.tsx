import React, { useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, XCircle } from 'lucide-react';
import {
  AuditSectionName,
  FirebaseVerificationReport,
} from '../../../services/firestoreBranchService';
import { AUDIT_SECTIONS } from './collectionTableConfig';

interface FirebaseVerificationTabProps {
  report: FirebaseVerificationReport;
}

export function FirebaseVerificationTab({ report }: FirebaseVerificationTabProps) {
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ISSUES' | 'MATCH'>('ALL');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | AuditSectionName>('ALL');

  const filteredChecks = useMemo(() => {
    return report.checks.filter((chk) => {
      if (sectionFilter !== 'ALL' && chk.section !== sectionFilter) return false;
      if (statusFilter === 'ISSUES' && chk.status === 'MATCH') return false;
      if (statusFilter === 'MATCH' && chk.status !== 'MATCH') return false;
      return true;
    });
  }, [report.checks, statusFilter, sectionFilter]);

  const filterButtons = [
    { id: 'ALL' as const, label: `All Checks (${report.checks.length})` },
    {
      id: 'ISSUES' as const,
      label: `Mismatches & Missing (${
        report.summary.mismatchedChecks + report.summary.missingChecks
      })`,
    },
    { id: 'MATCH' as const, label: `Verified Matches (${report.summary.passedChecks})` },
  ];

  return (
    <div className="space-y-4">
      {/* Filter Bar */}
      <div className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-1.5">
          {filterButtons.map((btn) => (
            <button
              key={btn.id}
              type="button"
              onClick={() => setStatusFilter(btn.id)}
              className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                statusFilter === btn.id
                  ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                  : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
              }`}
            >
              {btn.label}
            </button>
          ))}
        </div>

        <div className="flex items-center gap-2">
          <span className="text-slate-400 font-mono text-[11px]">Section:</span>
          <select
            value={sectionFilter}
            onChange={(e) => setSectionFilter(e.target.value as 'ALL' | AuditSectionName)}
            className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs font-mono"
          >
            {AUDIT_SECTIONS.map((sec) => (
              <option key={sec} value={sec}>
                {sec === 'ALL' ? 'All Dashboard Sections' : sec}
              </option>
            ))}
          </select>
        </div>
      </div>

      {/* Comparison Table */}
      <div className="rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="bg-[#0A0F1D] border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                <th className="py-3 px-4">Section</th>
                <th className="py-3 px-3">Dashboard Metric / Entity</th>
                <th className="py-3 px-3 text-right">Dashboard Value</th>
                <th className="py-3 px-3 text-right">Live Firebase Value</th>
                <th className="py-3 px-3 text-right">Delta</th>
                <th className="py-3 px-3">Verification Status</th>
                <th className="py-3 px-4">Audit Evidence</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/80">
              {filteredChecks.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-8 text-center text-slate-400">
                    No verification checks match the active filter.
                  </td>
                </tr>
              ) : (
                filteredChecks.map((chk) => (
                  <tr
                    key={chk.id}
                    className="hover:bg-slate-900/60 transition-colors align-top"
                  >
                    <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                      {chk.section}
                    </td>
                    <td className="py-2.5 px-3 font-medium text-white">{chk.label}</td>
                    <td className="py-2.5 px-3 font-mono text-right text-slate-200 whitespace-nowrap">
                      {chk.dashboardValue}
                    </td>
                    <td className="py-2.5 px-3 font-mono text-right text-emerald-300 whitespace-nowrap">
                      {chk.firestoreValue}
                    </td>
                    <td
                      className={`py-2.5 px-3 font-mono text-right whitespace-nowrap ${
                        chk.status === 'MATCH'
                          ? 'text-emerald-400'
                          : chk.status === 'MISSING_IN_FIREBASE'
                          ? 'text-amber-400'
                          : 'text-red-400 font-bold'
                      }`}
                    >
                      {chk.delta}
                    </td>
                    <td className="py-2.5 px-3 whitespace-nowrap">
                      {chk.status === 'MATCH' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950 border border-emerald-700 text-emerald-300 font-mono text-[10px] font-bold">
                          <CheckCircle2 className="w-3 h-3" />
                          VERIFIED MATCH
                        </span>
                      ) : chk.status === 'MISSING_IN_FIREBASE' ? (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950 border border-amber-700 text-amber-300 font-mono text-[10px] font-bold">
                          <AlertTriangle className="w-3 h-3" />
                          NOT IN FIREBASE
                        </span>
                      ) : (
                        <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-950 border border-red-700 text-red-300 font-mono text-[10px] font-bold">
                          <XCircle className="w-3 h-3" />
                          MISMATCH
                        </span>
                      )}
                    </td>
                    <td className="py-2.5 px-4 text-[11px] text-slate-400 max-w-sm">
                      {chk.detail}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
