import React, { useState } from 'react';
import {
  Activity,
  AlertTriangle,
  ArrowUpRight,
  Building2,
  Database,
  FolderKanban,
  Network,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  ShieldCheck,
  Store,
  Users,
} from 'lucide-react';
import {
  Area,
  AreaChart,
  Bar,
  BarChart,
  CartesianGrid,
  Cell,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';
import { useWorkspace } from '../../context/WorkspaceContext';

export function BranchOverviewPage() {
  const { setActivePage } = useWorkspace();
  const {
    metrics,
    clusters,
    alerts,
    metadata,
    loading,
    isSeeding,
    seedingProgress,
    statusBanner,
    clearStatusBanner,
    refreshBranchOverview,
    handleSeedDataset,
    navigateToAccountInvestigation,
    locateAccountOnNetworkGraph,
    navigateToNetworkGraph,
    selectAlertAndHighlightOnGraph,
    setInspectedAlert,
  } = useBranchIntelligence();

  const [startDate, setStartDate] = useState<string>('');
  const [endDate, setEndDate] = useState<string>('');
  const [channelFilter, setChannelFilter] = useState<string>('ALL');
  const [confirmResetOpen, setConfirmResetOpen] = useState<boolean>(false);

  const applyFilters = () => {
    refreshBranchOverview({
      startDate: startDate || undefined,
      endDate: endDate || undefined,
      channel: channelFilter,
    });
  };

  if (!metrics) {
    return (
      <div className="p-6 text-slate-300 flex items-center justify-center h-96">
        <div className="text-center space-y-2">
          <div className="w-8 h-8 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="text-sm font-mono">
            Initializing Coimbatore Commercial Bank – RS Puram Branch Intelligence Network...
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="p-5 lg:p-6 space-y-6 bg-[#080C14] min-h-full text-slate-100">
      {/* Top Branch Banner & Dataset Generation Controls */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-emerald-950/90 border border-emerald-700/70 text-emerald-400 font-mono text-[11px] font-semibold">
              SYNTHETIC BANK ENVIRONMENT
            </span>
            <span className="font-mono text-xs text-slate-400">
              Branch ID: {metrics.branch.branch_id} • IFSC: {metrics.branch.ifsc_code}
            </span>
            {metadata && (
              <span className="font-mono text-xs text-slate-400">
                • Version: {metadata.version} ({metadata.processingTimeMs}ms graph analysis)
              </span>
            )}
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2">
            <Building2 className="w-5 h-5 text-emerald-400" />
            <span>{metrics.branch.branch_name} — Bank-Wide Fraud Intelligence Command</span>
          </h2>
          <p className="text-xs text-slate-400 max-w-3xl">
            Simulated institutional monitoring across {metrics.totalAccounts.toLocaleString()}{' '}
            connected accounts, {metrics.branch.total_merchants} merchants,{' '}
            {metrics.branch.total_devices} devices, and{' '}
            {metrics.totalTransactionsAnalysed.toLocaleString()} multi-channel transactions.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActivePage('firebase-dataset')}
            className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold tracking-wide inline-flex items-center gap-2 shadow-lg shadow-emerald-950/50 transition-colors cursor-pointer"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>Verify vs. Firebase Dataset</span>
          </button>

          <button
            type="button"
            disabled={isSeeding}
            onClick={() => setConfirmResetOpen(true)}
            className="h-10 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>Reset &amp; Reseed</span>
          </button>

          <button
            type="button"
            disabled={loading}
            onClick={() => applyFilters()}
            className="h-10 px-3 rounded-lg bg-slate-900 hover:bg-slate-800 border border-slate-800 text-slate-300 text-xs font-medium inline-flex items-center gap-1.5 transition-colors cursor-pointer"
            title="Refresh metrics"
          >
            <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin text-emerald-400' : ''}`} />
            <span>Refresh</span>
          </button>
        </div>
      </div>

      {/* Live Seeding Progress Bar */}
      {seedingProgress && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800/80 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-emerald-300 font-semibold">{seedingProgress.phase}</span>
            <span className="text-emerald-400">
              {seedingProgress.percent}% ({seedingProgress.recordsProcessed.toLocaleString()} records)
            </span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-200"
              style={{ width: `${seedingProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* Status Notice Banner */}
      {statusBanner && (
        <div
          className={`px-4 py-3 rounded-xl border flex items-center justify-between text-xs ${
            statusBanner.type === 'success'
              ? 'bg-emerald-950/50 border-emerald-800 text-emerald-200'
              : statusBanner.type === 'warning'
              ? 'bg-amber-950/50 border-amber-800 text-amber-200'
              : 'bg-slate-900 border-slate-700 text-slate-200'
          }`}
        >
          <span>{statusBanner.text}</span>
          <button
            type="button"
            onClick={clearStatusBanner}
            className="text-slate-400 hover:text-white font-mono ml-4"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Reset & Reseed Confirmation Modal */}
      {confirmResetOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#0F172A] border border-slate-700 rounded-xl p-5 space-y-4">
            <div className="flex items-center gap-2.5 text-amber-400">
              <AlertTriangle className="w-5 h-5" />
              <h3 className="font-display font-bold text-base text-white">
                Confirm Branch Dataset Reset &amp; Reseed
              </h3>
            </div>
            <p className="text-xs text-slate-300 leading-relaxed">
              This will regenerate all 120 bank accounts, 425 transactions, 20 merchants, 24
              synthetic devices, and re-run deterministic graph fraud detection for{' '}
              <strong>Coimbatore Commercial Bank – RS Puram Branch</strong>.
            </p>
            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setConfirmResetOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-xs text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmResetOpen(false);
                  handleSeedDataset(true, 425);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-xs font-bold text-white"
              >
                Confirm Reset &amp; Reseed
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Date Range & Channel Filter Bar */}
      <div className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex flex-wrap items-center gap-3">
          <span className="font-mono text-slate-400 uppercase text-[11px]">
            Branch Ledger Filters:
          </span>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">From</span>
            <input
              type="date"
              value={startDate}
              onChange={(e) => setStartDate(e.target.value)}
              className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-mono text-xs"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">To</span>
            <input
              type="date"
              value={endDate}
              onChange={(e) => setEndDate(e.target.value)}
              className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-200 font-mono text-xs"
            />
          </div>
          <div className="flex items-center gap-1.5">
            <span className="text-slate-400">Channel</span>
            <select
              value={channelFilter}
              onChange={(e) => setChannelFilter(e.target.value)}
              className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-slate-200 text-xs"
            >
              <option value="ALL">All Channels (UPI, IMPS, NEFT, POS, ATM, NetBanking)</option>
              <option value="UPI">UPI</option>
              <option value="IMPS">IMPS</option>
              <option value="NEFT">NEFT</option>
              <option value="POS">POS</option>
              <option value="ATM">ATM</option>
              <option value="Internet banking">Internet banking</option>
            </select>
          </div>
          <button
            type="button"
            onClick={applyFilters}
            className="px-3 py-1.5 rounded bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 font-semibold"
          >
            Apply Filters
          </button>
          {(startDate || endDate || channelFilter !== 'ALL') && (
            <button
              type="button"
              onClick={() => {
                setStartDate('');
                setEndDate('');
                setChannelFilter('ALL');
                refreshBranchOverview();
              }}
              className="px-2.5 py-1.5 rounded text-slate-400 hover:text-white"
            >
              Reset
            </button>
          )}
        </div>

        <div className="text-[11px] font-mono text-slate-400">
          Investigation Flow: BANK BRANCH → SUSPICIOUS NETWORK → ACCOUNT → TRANSACTION → EVIDENCE
        </div>
      </div>

      {/* 8 Bank-Wide KPI Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Bank Accounts</span>
            <Users className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-white">
            {metrics.totalAccounts.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">
            {metrics.accountTypeDistribution.map((d) => d.type).join(' • ')}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Transactions Analysed</span>
            <Activity className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-white">
            {metrics.totalTransactionsAnalysed.toLocaleString()}
          </div>
          <div className="text-[11px] text-slate-400">
            60-Day Multi-Channel Branch Ledger
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Total Transaction Value</span>
            <Database className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-emerald-400">
            ₹{(metrics.totalTransactionValue / 10000000).toFixed(2)} Cr
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            ₹{metrics.totalTransactionValue.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-red-900/60 space-y-1">
          <div className="flex items-center justify-between text-xs text-red-300">
            <span>Suspicious Transactions</span>
            <ShieldAlert className="w-4 h-4 text-red-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-red-400">
            {metrics.suspiciousTransactionCount.toLocaleString()}
          </div>
          <div className="text-[11px] font-mono text-red-300/80">
            Flagged Value: ₹{metrics.suspiciousTransactionValue.toLocaleString('en-IN')}
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-amber-900/60 space-y-1">
          <div className="flex items-center justify-between text-xs text-amber-300">
            <span>Accounts Requiring Investigation</span>
            <AlertTriangle className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-amber-400">
            {metrics.accountsRequiringInvestigation}
          </div>
          <div className="text-[11px] text-slate-400">
            Risk Score &ge; 60/100 (High &amp; Critical)
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>High-Risk Merchants</span>
            <Store className="w-4 h-4 text-amber-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-white">
            {metrics.highRiskMerchantCount}{' '}
            <span className="text-xs font-normal text-slate-400">
              / {metrics.branch.total_merchants}
            </span>
          </div>
          <div className="text-[11px] text-slate-400">
            Settlement volume spikes &amp; reversal anomalies
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Suspicious Network Clusters</span>
            <Network className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-emerald-400">
            {metrics.suspiciousClusterCount}
          </div>
          <div className="text-[11px] text-slate-400">
            Mule rings, circular loops, structuring &amp; ATOs
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1">
          <div className="flex items-center justify-between text-xs text-slate-400">
            <span>Active Investigation Cases</span>
            <FolderKanban className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-white">
            {metrics.activeInvestigationCount}
          </div>
          <div className="text-[11px] text-slate-400">
            {alerts.length} total intelligence alerts generated
          </div>
        </div>
      </div>

      {/* Charts Row 1: Transaction Volume Over Time & Channel Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="lg:col-span-2 p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-semibold text-sm text-white">
                Branch Transaction Volume &amp; Suspicious Activity Timeline (60 Days)
              </h3>
              <p className="text-xs text-slate-400">
                Daily normal vs. flagged transaction counts across {metrics.branch.branch_name}
              </p>
            </div>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={metrics.volumeOverTime}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis
                  dataKey="date"
                  stroke="#64748B"
                  tick={{ fontSize: 10, fill: '#94A3B8' }}
                  tickFormatter={(v) => String(v).slice(5)}
                />
                <YAxis stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0A0F1D',
                    borderColor: '#334155',
                    fontSize: '12px',
                    color: '#F8FAFC',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Area
                  type="monotone"
                  dataKey="normalCount"
                  name="Normal Transactions"
                  stroke="#10B981"
                  fill="#10B981"
                  fillOpacity={0.18}
                />
                <Area
                  type="monotone"
                  dataKey="suspiciousCount"
                  name="Suspicious Transactions"
                  stroke="#EF4444"
                  fill="#EF4444"
                  fillOpacity={0.35}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <div>
            <h3 className="font-display font-semibold text-sm text-white">
              Transaction Channel Distribution
            </h3>
            <p className="text-xs text-slate-400">
              Normal vs. suspicious activity across payment channels
            </p>
          </div>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.channelDistribution} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis type="number" stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <YAxis
                  type="category"
                  dataKey="channel"
                  width={95}
                  stroke="#64748B"
                  tick={{ fontSize: 10, fill: '#E2E8F0' }}
                />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0A0F1D',
                    borderColor: '#334155',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar dataKey="totalCount" name="Total Tx" fill="#10B981" radius={[0, 4, 4, 0]} />
                <Bar
                  dataKey="suspiciousCount"
                  name="Suspicious Tx"
                  fill="#EF4444"
                  radius={[0, 4, 4, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Charts Row 2: Risk Score Distribution & Detected Suspicious Clusters */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <div>
            <h3 className="font-display font-semibold text-sm text-white">
              Branch Risk Score Distribution (0–100)
            </h3>
            <p className="text-xs text-slate-400">
              Accounts and merchants stratified by deterministic risk tier
            </p>
          </div>
          <div className="h-60 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={metrics.riskDistribution}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="bucket" stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <YAxis stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0A0F1D',
                    borderColor: '#334155',
                    fontSize: '12px',
                  }}
                />
                <Bar dataKey="accounts" name="Accounts">
                  {metrics.riskDistribution.map((entry, idx) => (
                    <Cell
                      key={idx}
                      fill={
                        entry.bucket.startsWith('Critical')
                          ? '#EF4444'
                          : entry.bucket.startsWith('High')
                          ? '#F59E0B'
                          : entry.bucket.startsWith('Medium')
                          ? '#3B82F6'
                          : '#10B981'
                      }
                    />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Detected Suspicious Network Clusters */}
        <div className="lg:col-span-2 p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-semibold text-sm text-white">
                Detected Coordinated Fraud Network Clusters ({clusters.length})
              </h3>
              <p className="text-xs text-slate-400">
                Click any cluster to explore its subgraph or inspect its bridge account
              </p>
            </div>
            <button
              type="button"
              onClick={() => navigateToNetworkGraph({ viewMode: 'suspicious_network' })}
              className="px-3 py-1.5 rounded-lg bg-emerald-600/20 hover:bg-emerald-600/30 border border-emerald-500/40 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1"
            >
              <span>Open Full Suspicious Network</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 max-h-60 overflow-y-auto pr-1">
            {clusters.map((cl) => (
              <div
                key={cl.cluster_id}
                className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 hover:border-emerald-600/60 transition-colors flex flex-col justify-between gap-2"
              >
                <div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-mono text-[10px] text-emerald-400 uppercase">
                      {cl.cluster_id} • {cl.pattern_type.replace(/_/g, ' ')}
                    </span>
                    <span className="px-1.5 py-0.5 rounded bg-red-950 text-red-400 border border-red-800 font-mono text-[10px] font-bold">
                      Risk {cl.risk_score}/100
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-white mt-1 truncate">{cl.title}</div>
                  <p className="text-[11px] text-slate-400 mt-0.5 line-clamp-2">{cl.summary}</p>
                </div>

                <div className="flex items-center justify-between pt-2 border-t border-slate-800/80 text-[11px]">
                  <span className="font-mono text-slate-400">
                    {cl.account_ids.length} Accounts • ₹{cl.total_volume.toLocaleString('en-IN')}
                  </span>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => {
                        const matchingAlert = alerts.find((a) => a.cluster_id === cl.cluster_id);
                        if (matchingAlert) {
                          selectAlertAndHighlightOnGraph(matchingAlert, true);
                        } else {
                          navigateToNetworkGraph({
                            viewMode: 'branch_overview',
                            clusterId: cl.cluster_id,
                          });
                        }
                      }}
                      className="text-emerald-400 hover:text-emerald-300 font-semibold"
                    >
                      Locate in Whole Graph →
                    </button>
                    <button
                      type="button"
                      onClick={() => navigateToAccountInvestigation(cl.bridge_account_id)}
                      className="text-slate-300 hover:text-white font-mono"
                    >
                      {cl.bridge_account_id}
                    </button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Bottom Tables: Top Suspicious Accounts & Top Suspicious Merchants */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        {/* Top Suspicious Accounts */}
        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-semibold text-sm text-white">
                Top Suspicious Accounts Requiring Investigation
              </h3>
              <p className="text-xs text-slate-400">
                Ranked by deterministic multi-feature risk score (0–100)
              </p>
            </div>
          </div>

          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                  <th className="py-2 pr-2">Account ID</th>
                  <th className="py-2 px-2">Customer / Entity</th>
                  <th className="py-2 px-2">Type</th>
                  <th className="py-2 px-2 text-right">Outflow</th>
                  <th className="py-2 px-2 text-right">Risk</th>
                  <th className="py-2 pl-2 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {metrics.topSuspiciousAccounts.slice(0, 10).map((acc) => (
                  <tr key={acc.account_id} className="hover:bg-slate-900/70">
                    <td className="py-2 pr-2 font-mono font-semibold text-emerald-400">
                      {acc.account_id}
                    </td>
                    <td className="py-2 px-2 text-slate-200 truncate max-w-[140px]">
                      {acc.customer_name}
                    </td>
                    <td className="py-2 px-2 font-mono text-[11px] text-slate-400">
                      {acc.account_type}
                    </td>
                    <td className="py-2 px-2 text-right font-mono text-slate-200">
                      ₹{(acc.total_outflow ?? 0).toLocaleString('en-IN')}
                    </td>
                    <td className="py-2 px-2 text-right">
                      <span
                        className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold ${
                          acc.risk_score >= 80
                            ? 'bg-red-950 text-red-400 border border-red-800'
                            : 'bg-amber-950 text-amber-400 border border-amber-800'
                        }`}
                      >
                        {acc.risk_score}/100
                      </span>
                    </td>
                    <td className="py-2 pl-2 text-right whitespace-nowrap">
                      <div className="inline-flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() => locateAccountOnNetworkGraph(acc.account_id)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 text-[11px] font-semibold transition-colors"
                          title="Highlight and zoom directly onto this account in the Transaction Network Graph"
                        >
                          Locate in Graph
                        </button>
                        <button
                          type="button"
                          onClick={() => navigateToAccountInvestigation(acc.account_id)}
                          className="px-2.5 py-1 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-[11px] font-semibold transition-colors"
                        >
                          Investigate
                        </button>
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>

        {/* Top Suspicious Merchants & Recent Alerts */}
        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <div>
              <h3 className="font-display font-semibold text-sm text-white">
                Priority Fraud Intelligence Alerts &amp; High-Risk Merchants
              </h3>
              <p className="text-xs text-slate-400">
                Click any alert to open its full evidence dossier
              </p>
            </div>
          </div>

          <div className="space-y-2 max-h-72 overflow-y-auto pr-1">
            {alerts.slice(0, 7).map((al) => (
              <div
                key={al.alert_id}
                className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 hover:border-red-800/70 transition-colors flex items-center justify-between gap-3"
              >
                <div className="min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="font-mono text-[11px] font-bold text-emerald-400">
                      {al.alert_id}
                    </span>
                    <span className="text-[11px] text-slate-400 truncate">{al.category_label}</span>
                  </div>
                  <div className="text-xs font-semibold text-white truncate mt-0.5">{al.title}</div>
                  <div className="text-[11px] font-mono text-slate-400 mt-0.5">
                    Account: {al.primary_account_id} • {al.related_transaction_ids.length} Tx • ₹
                    {al.total_flagged_amount.toLocaleString('en-IN')}
                  </div>
                </div>

                <div className="flex items-center gap-2 shrink-0">
                  <span className="px-2 py-0.5 rounded bg-red-950 text-red-400 border border-red-800 font-mono text-xs font-bold">
                    {al.risk_score}
                  </span>
                  <button
                    type="button"
                    onClick={() => selectAlertAndHighlightOnGraph(al, true)}
                    className="px-2.5 py-1.5 rounded bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 text-xs font-semibold"
                  >
                    Locate in Graph
                  </button>
                  <button
                    type="button"
                    onClick={() => setInspectedAlert(al)}
                    className="px-2.5 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                  >
                    Evidence
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
