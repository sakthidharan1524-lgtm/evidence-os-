import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  FilePlus2,
  Filter,
  Network,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

export function BranchFraudIntelligencePage() {
  const {
    alerts,
    clusters,
    setInspectedAlert,
    setInspectedTransactionId,
    navigateToAccountInvestigation,
    selectAlertAndHighlightOnGraph,
    handleCreateCaseFromAlert,
    handleUpdateAlertStatus,
    handleRemediateAlert,
  } = useBranchIntelligence();

  const [categoryFilter, setCategoryFilter] = useState<string>('ALL');
  const [statusFilter, setStatusFilter] = useState<string>('ALL');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [remediatingId, setRemediatingId] = useState<string | null>(null);

  const filteredAlerts = useMemo(() => {
    return alerts.filter((a) => {
      if (categoryFilter !== 'ALL' && a.alert_category !== categoryFilter) return false;
      if (statusFilter !== 'ALL' && a.status !== statusFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          a.alert_id.toLowerCase().includes(q) ||
          a.title.toLowerCase().includes(q) ||
          a.primary_account_id.toLowerCase().includes(q) ||
          a.detection_reason.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [alerts, categoryFilter, statusFilter, searchQuery]);

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Header & Summary Strip */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
            DETERMINISTIC FRAUD DETECTION &amp; EXPLAINABLE RISK SCORING ENGINE
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2 mt-0.5">
            <ShieldAlert className="w-5 h-5 text-red-400" />
            <span>Live Branch Fraud Intelligence Register ({alerts.length} Findings)</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Every alert is backed by deterministic graph topology, temporal velocity, device
            fingerprint telemetry, and auditable dataset remediation workflows.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-3 font-mono text-xs">
          <div className="px-3 py-2 rounded-lg bg-[#0A0F1D] border border-red-900/60">
            <span className="text-slate-400">Critical Alerts: </span>
            <span className="font-bold text-red-400">
              {alerts.filter((a) => a.severity === 'Critical' && a.status !== 'RESOLVED').length}
            </span>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[#0A0F1D] border border-slate-800">
            <span className="text-slate-400">Network Clusters: </span>
            <span className="font-bold text-emerald-400">{clusters.length}</span>
          </div>
          <div className="px-3 py-2 rounded-lg bg-[#0A0F1D] border border-slate-800">
            <span className="text-slate-400">Fixed in Dataset: </span>
            <span className="font-bold text-emerald-400">
              {alerts.filter((a) => a.status === 'RESOLVED').length}
            </span>
          </div>
        </div>
      </div>

      {/* Filter Bar */}
      <div className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="flex items-center gap-1.5 text-slate-400 font-mono">
            <Filter className="w-3.5 h-3.5 text-emerald-400" />
            <span>Filter Alerts:</span>
          </span>
          <select
            value={categoryFilter}
            onChange={(e) => setCategoryFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
          >
            <option value="ALL">All Detection Categories</option>
            <option value="MULE_ACCOUNT_NETWORK">Mule-Account Funnel Network</option>
            <option value="CIRCULAR_TRANSACTION">Circular Money Transfer Loop</option>
            <option value="TRANSACTION_STRUCTURING">Transaction Splitting / Structuring</option>
            <option value="SUSPICIOUS_MERCHANT">Suspicious Merchant Activity</option>
            <option value="ACCOUNT_TAKEOVER">Account Takeover (ATO)</option>
            <option value="SHARED_DEVICE_IDENTITY">Shared-Device Identity Cluster</option>
            <option value="TRANSACTION_ANOMALY">High-Value / Off-Hour Transaction Anomaly</option>
          </select>

          <select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            className="px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
          >
            <option value="ALL">All Statuses</option>
            <option value="OPEN">OPEN</option>
            <option value="UNDER_REVIEW">UNDER_REVIEW</option>
            <option value="ESCALATED">ESCALATED</option>
            <option value="RESOLVED">RESOLVED (FIXED IN DATASET)</option>
          </select>
        </div>

        <input
          type="text"
          value={searchQuery}
          onChange={(e) => setSearchQuery(e.target.value)}
          placeholder="Search Alert ID, Account ID, or rationale..."
          className="w-full sm:w-72 px-3 py-1.5 rounded-lg bg-slate-900 border border-slate-700 text-white placeholder:text-slate-400 font-mono text-xs"
        />
      </div>

      {/* Alert Cards Register */}
      <div className="space-y-4">
        {filteredAlerts.map((alert) => (
          <div
            key={alert.alert_id}
            className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 hover:border-slate-700 transition-colors space-y-4"
          >
            {/* Top row */}
            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-3 pb-3 border-b border-slate-800">
              <div className="space-y-1">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-xs font-bold text-emerald-400">
                    {alert.alert_id}
                  </span>
                  <span className="px-2 py-0.5 rounded bg-red-950/90 border border-red-800 font-mono text-xs font-bold text-red-400">
                    {alert.severity} • Risk {alert.risk_score}/100
                  </span>
                  <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300 font-mono text-[11px]">
                    {alert.category_label}
                  </span>
                  <span
                    className={`px-2 py-0.5 rounded font-mono text-[11px] font-semibold ${
                      alert.status === 'UNDER_REVIEW'
                        ? 'bg-amber-950 text-amber-300 border border-amber-800'
                        : alert.status === 'RESOLVED'
                        ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                        : 'bg-slate-900 text-slate-300 border border-slate-700'
                    }`}
                  >
                    Status: {alert.status}
                  </span>
                </div>
                <h3 className="font-display font-bold text-base text-white pt-1">{alert.title}</h3>
                <div className="text-xs font-mono text-slate-400">
                  Primary Account:{' '}
                  <button
                    type="button"
                    onClick={() => navigateToAccountInvestigation(alert.primary_account_id)}
                    className="text-emerald-400 hover:underline font-semibold"
                  >
                    {alert.primary_account_id}
                  </button>{' '}
                  • Detected At: {alert.detected_at.replace('T', ' ').slice(0, 19)} UTC • Flagged
                  Amount:{' '}
                  <span className="text-white font-semibold">
                    ₹{alert.total_flagged_amount.toLocaleString('en-IN')}
                  </span>
                </div>
              </div>

              {/* Action Buttons */}
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={() => selectAlertAndHighlightOnGraph(alert, true)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Network className="w-3.5 h-3.5" />
                  <span>Locate in Whole Graph</span>
                </button>

                <button
                  type="button"
                  onClick={() => setInspectedAlert(alert)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Eye className="w-3.5 h-3.5 text-emerald-400" />
                  <span>View Evidence &amp; Fix Guide</span>
                </button>

                <button
                  type="button"
                  onClick={() => navigateToAccountInvestigation(alert.primary_account_id)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <UserCheck className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Investigate Account</span>
                </button>

                <button
                  type="button"
                  onClick={() => handleCreateCaseFromAlert(alert)}
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Create Case</span>
                </button>

                {alert.status !== 'RESOLVED' ? (
                  <button
                    type="button"
                    disabled={remediatingId === alert.alert_id}
                    onClick={async () => {
                      try {
                        setRemediatingId(alert.alert_id);
                        await handleRemediateAlert(alert.alert_id);
                      } finally {
                        setRemediatingId(null);
                      }
                    }}
                    className="px-3 py-1.5 rounded-lg bg-amber-600/20 hover:bg-amber-600/30 border border-amber-500/40 text-amber-300 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-amber-400" />
                    <span>
                      {remediatingId === alert.alert_id
                        ? 'Fixing Dataset...'
                        : 'Apply Fix in Dataset'}
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => handleUpdateAlertStatus(alert.alert_id, 'OPEN')}
                    className="px-3 py-1.5 rounded-lg border border-emerald-700 bg-emerald-950/60 text-emerald-300 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                    <span>Fixed in Dataset (Reopen)</span>
                  </button>
                )}
              </div>
            </div>

            {/* Detection Reason & Evidence Grid */}
            <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 text-xs">
              <div className="lg:col-span-2 space-y-2">
                <div className="text-[11px] font-mono uppercase text-slate-400">
                  Explainable Detection Reason &amp; Dataset Problem Location
                </div>
                <p className="text-slate-200 leading-relaxed">{alert.detection_reason}</p>
                {alert.remediation_guide && (
                  <div className="p-2.5 rounded-lg bg-emerald-950/25 border border-emerald-800/50 text-[11px] text-emerald-200 space-y-1">
                    <div>
                      <strong className="text-emerald-400">Where in Dataset:</strong>{' '}
                      {alert.remediation_guide.problemLocationSummary}
                    </div>
                    <div>
                      <strong className="text-emerald-400">How to Fix:</strong>{' '}
                      {alert.remediation_guide.autoCorrectionDescription}
                    </div>
                  </div>
                )}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 pt-1">
                  {alert.evidence_points.map((ep, i) => (
                    <div
                      key={i}
                      className="px-2.5 py-1.5 rounded bg-[#0A0F1D] border border-slate-800 font-mono text-[11px] text-slate-300"
                    >
                      {ep}
                    </div>
                  ))}
                </div>
              </div>

              {/* Related Accounts & Supporting Transactions */}
              <div className="p-3.5 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-2.5">
                <div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Connected Accounts ({alert.related_account_ids.length})
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {alert.related_account_ids.slice(0, 8).map((accId) => (
                      <button
                        key={accId}
                        type="button"
                        onClick={() => navigateToAccountInvestigation(accId)}
                        className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono text-[11px] text-emerald-400"
                      >
                        {accId}
                      </button>
                    ))}
                  </div>
                </div>

                <div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Supporting Transactions ({alert.related_transaction_ids.length})
                  </div>
                  <div className="flex flex-wrap gap-1 mt-1">
                    {alert.related_transaction_ids.slice(0, 8).map((txId) => (
                      <button
                        key={txId}
                        type="button"
                        onClick={() => setInspectedTransactionId(txId)}
                        className="px-2 py-0.5 rounded bg-slate-900 hover:bg-emerald-950 border border-slate-800 hover:border-emerald-700 font-mono text-[11px] text-slate-300 hover:text-emerald-300"
                      >
                        {txId}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
