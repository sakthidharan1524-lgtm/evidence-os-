import React, { useMemo, useState } from 'react';
import {
  CheckCircle2,
  Crosshair,
  Eye,
  Filter,
  GitBranch,
  Layers,
  Network,
  RefreshCw,
  RotateCcw,
  Route,
  Search,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { BranchGraphEdge, GraphViewMode } from '../../../shared/branchIntelligenceTypes';
import { BranchCytoscapeCanvas } from '../../components/branch/BranchCytoscapeCanvas';
import { BranchGraphProblemsPanel } from '../../components/branch/BranchGraphProblemsPanel';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

const VIEW_MODES: Array<{
  id: GraphViewMode;
  label: string;
  description: string;
  icon: React.ReactNode;
}> = [
  {
    id: 'branch_overview',
    label: '1. Branch Overview Graph (Whole Network)',
    description: 'All 120 accounts, 20 merchants, fraud clusters, devices & full 425-tx branch flows',
    icon: <Network className="w-4 h-4" />,
  },
  {
    id: 'suspicious_network',
    label: '2. Suspicious Network Graph',
    description: 'Connected fraud rings, mule hubs, circular loops, devices & settlement accounts',
    icon: <ShieldAlert className="w-4 h-4" />,
  },
  {
    id: 'account_investigation',
    label: '3. Account Ego-Graph',
    description: '1-hop or 2-hop neighborhood around a focal account',
    icon: <GitBranch className="w-4 h-4" />,
  },
  {
    id: 'transaction_path',
    label: '4. Transaction Path View',
    description: 'Directed money movement trail between source and destination accounts',
    icon: <Route className="w-4 h-4" />,
  },
];

export function BranchTransactionNetworkPage() {
  const {
    metrics,
    clusters,
    alerts,
    graphViewMode,
    setGraphViewMode,
    graphFocalAccountId,
    setGraphFocalAccountId,
    graphHopDepth,
    setGraphHopDepth,
    graphSourceAccountId,
    setGraphSourceAccountId,
    graphTargetAccountId,
    setGraphTargetAccountId,
    graphClusterId,
    setGraphClusterId,
    graphChannelFilter,
    setGraphChannelFilter,
    graphRiskFilter,
    setGraphRiskFilter,
    graphSearchQuery,
    setGraphSearchQuery,
    currentGraph,
    graphLoading,
    refreshGraph,
    graphHighlight,
    setGraphHighlight,
    clearGraphHighlight,
    selectAlertAndHighlightOnGraph,
    locateAccountOnNetworkGraph,
    navigateToAccountInvestigation,
    setInspectedAlert,
    setInspectedTransactionId,
    handleUpdateAlertStatus,
    handleRemediateAlert,
    handleCorrectDatasetRecord,
    handleCreateCaseFromAlert,
  } = useBranchIntelligence();

  const topSuspiciousAccounts = useMemo(
    () => (metrics?.topSuspiciousAccounts ?? []).slice(0, 10),
    [metrics]
  );

  const [ledgerFilterMode, setLedgerFilterMode] = useState<'all_graph' | 'suspicious_only' | 'highlighted_only'>('all_graph');
  const [correctingEdgeId, setCorrectingEdgeId] = useState<string | null>(null);

  // Filter edges for the bottom Relationship & Transaction Provenance Ledger
  const ledgerEdges = useMemo(() => {
    if (!currentGraph) return [];
    let list = currentGraph.edges.filter(
      (e) => e.edgeType !== 'USES_DEVICE' && e.edgeType !== 'SETTLEMENT_LINK'
    );
    if (ledgerFilterMode === 'suspicious_only') {
      list = list.filter((e) => e.isSuspicious || e.status === 'REVERSED');
    } else if (ledgerFilterMode === 'highlighted_only' && graphHighlight) {
      const nodeSet = new Set(graphHighlight.nodeIds);
      const edgeSet = new Set(graphHighlight.edgeIds);
      list = list.filter(
        (e) =>
          edgeSet.has(e.id) ||
          e.transactionIds.some((txId) => edgeSet.has(txId)) ||
          (nodeSet.has(e.source) && nodeSet.has(e.target))
      );
    }
    return [...list].sort((a, b) => b.riskScore - a.riskScore || b.amount - a.amount);
  }, [currentGraph, ledgerFilterMode, graphHighlight]);

  const handleHighlightEdgeRow = (edge: BranchGraphEdge) => {
    const primaryTxId = edge.transactionIds[0] || edge.id;
    setGraphHighlight({
      id: primaryTxId,
      title: `Transaction Flow: ${edge.source} → ${edge.target}`,
      subtitle: `${primaryTxId} (${edge.transactionCount} tx) • ₹${edge.amount.toLocaleString('en-IN')} via ${edge.channel} • Risk ${edge.riskScore}/100`,
      nodeIds: [edge.source, edge.target],
      edgeIds: [edge.id, ...edge.transactionIds],
    });
  };

  const handleToggleEdgeStatus = async (
    edge: BranchGraphEdge,
    nextStatus: 'REVERSED' | 'COMPLETED'
  ) => {
    const txIds = edge.transactionIds.length > 0 ? edge.transactionIds : [edge.id];
    try {
      setCorrectingEdgeId(edge.id);
      for (const txId of txIds) {
        await handleCorrectDatasetRecord({
          entityType: 'transaction',
          entityId: txId,
          updates: { status: nextStatus },
          reason: `Analyst set transaction ${txId} status to ${nextStatus} from network provenance ledger.`,
        });
      }
    } finally {
      setCorrectingEdgeId(null);
    }
  };

  return (
    <div className="space-y-4">
      {/* Header & 4-Mode Selector */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3 pb-4 border-b border-slate-100">
          <div>
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 text-[10px] font-mono font-semibold uppercase tracking-wider bg-emerald-950 text-emerald-300 rounded">
                GRAPH INTELLIGENCE & DATASET REMEDIATION ENGINE
              </span>
              <span className="text-xs text-slate-500">
                {metrics?.branch.branch_name || 'Coimbatore Commercial Bank – RS Puram Branch'} (100% Dataset-Synchronized Topology)
              </span>
            </div>
            <h2 className="text-lg font-bold text-slate-900 mt-1">
              Transaction Network & Dataset Problem Explorer
            </h2>
            <p className="text-xs text-slate-500">
              Click any problem card on the right panel to highlight that exact part inside the whole graph, see where the anomaly exists in the dataset, and apply the remediation fix.
            </p>
          </div>

          <div className="flex items-center gap-2">
            {graphHighlight && (
              <button
                type="button"
                onClick={clearGraphHighlight}
                className="px-3 py-1.5 text-xs font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 rounded-md inline-flex items-center gap-1.5 transition-colors"
              >
                <Crosshair className="w-3.5 h-3.5" />
                Clear Highlight ({graphHighlight.id})
              </button>
            )}
            <button
              type="button"
              onClick={refreshGraph}
              className="px-3 py-1.5 text-xs font-semibold bg-emerald-900 hover:bg-emerald-800 text-white rounded-md inline-flex items-center gap-1.5 transition-colors"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${graphLoading ? 'animate-spin' : ''}`} />
              Rebuild Graph
            </button>
          </div>
        </div>

        {/* 4 View Mode Cards */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5 mt-4">
          {VIEW_MODES.map((m) => {
            const active = graphViewMode === m.id;
            return (
              <button
                key={m.id}
                type="button"
                onClick={() => {
                  if (m.id === 'account_investigation' || m.id === 'transaction_path') {
                    clearGraphHighlight();
                  }
                  setGraphViewMode(m.id);
                }}
                className={`text-left p-3 rounded-lg border transition-all ${
                  active
                    ? 'bg-emerald-950 text-white border-emerald-900 shadow-xs'
                    : 'bg-slate-50/70 hover:bg-slate-100 text-slate-800 border-slate-200'
                }`}
              >
                <div className="flex items-center justify-between">
                  <span
                    className={`p-1.5 rounded-md ${
                      active ? 'bg-emerald-800 text-emerald-200' : 'bg-white text-emerald-900'
                    }`}
                  >
                    {m.icon}
                  </span>
                  {active && (
                    <span className="text-[10px] font-mono uppercase tracking-wider px-1.5 py-0.5 rounded bg-emerald-800 text-emerald-200">
                      Active View
                    </span>
                  )}
                </div>
                <div className="font-bold text-xs mt-2">{m.label}</div>
                <div
                  className={`text-[11px] mt-0.5 line-clamp-2 ${
                    active ? 'text-slate-300' : 'text-slate-500'
                  }`}
                >
                  {m.description}
                </div>
              </button>
            );
          })}
        </div>

        {/* Context-Sensitive Controls Bar */}
        <div className="mt-4 pt-3 border-t border-slate-100 flex flex-wrap items-center gap-3 text-xs">
          <div className="flex items-center gap-1.5 text-slate-600 font-semibold">
            <Filter className="w-3.5 h-3.5 text-emerald-800" />
            Graph Controls:
          </div>

          {/* Search box */}
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2" />
            <input
              type="text"
              value={graphSearchQuery}
              onChange={(e) => setGraphSearchQuery(e.target.value)}
              placeholder="Filter ACC-CBE-0020, MER-CBE-019..."
              className="pl-8 pr-3 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-800 w-52 focus:outline-none focus:border-emerald-700"
            />
          </div>

          {/* Cluster Highlight / Filter selector */}
          {(graphViewMode === 'branch_overview' || graphViewMode === 'suspicious_network') && (
            <div className="flex items-center gap-1.5">
              <span className="text-slate-500">Cluster Filter:</span>
              <select
                value={graphClusterId}
                onChange={(e) => setGraphClusterId(e.target.value)}
                className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-medium text-slate-800"
              >
                <option value="ALL">Show Whole Branch Network ({clusters.length} Clusters)</option>
                {clusters.map((c) => (
                  <option key={c.cluster_id} value={c.cluster_id}>
                    {c.cluster_id}: {c.title.slice(0, 38)} ({c.severity})
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Account Investigation Controls */}
          {graphViewMode === 'account_investigation' && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Focal Account:</span>
                <input
                  type="text"
                  value={graphFocalAccountId}
                  onChange={(e) => setGraphFocalAccountId(e.target.value.toUpperCase())}
                  placeholder="ACC-CBE-0020"
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono font-semibold text-slate-900 w-36"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-slate-500">Depth:</span>
                {[1, 2].map((hop) => (
                  <button
                    key={hop}
                    type="button"
                    onClick={() => setGraphHopDepth(hop)}
                    className={`px-2.5 py-1 rounded text-xs font-semibold border ${
                      graphHopDepth === hop
                        ? 'bg-emerald-900 text-white border-emerald-900'
                        : 'bg-white text-slate-700 border-slate-200'
                    }`}
                  >
                    {hop}-Hop
                  </button>
                ))}
              </div>
              <div className="flex flex-wrap items-center gap-1">
                <span className="text-slate-400">Top Suspicious:</span>
                {(topSuspiciousAccounts.length > 0
                  ? topSuspiciousAccounts.slice(0, 8).map((a) => a.account_id)
                  : ['ACC-CBE-0094', 'ACC-CBE-0020', 'ACC-CBE-0102', 'ACC-CBE-0101', 'ACC-CBE-0093', 'ACC-CBE-0078']
                ).map((preset) => (
                  <button
                    key={preset}
                    type="button"
                    onClick={() => {
                      clearGraphHighlight();
                      setGraphFocalAccountId(preset);
                    }}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono border ${
                      graphFocalAccountId === preset
                        ? 'bg-emerald-100 text-emerald-900 border-emerald-300 font-bold'
                        : 'bg-slate-50 text-slate-600 border-slate-200 hover:bg-slate-100'
                    }`}
                  >
                    {preset}
                  </button>
                ))}
              </div>
            </>
          )}

          {/* Transaction Path Controls */}
          {graphViewMode === 'transaction_path' && (
            <>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Source:</span>
                <input
                  type="text"
                  value={graphSourceAccountId}
                  onChange={(e) => setGraphSourceAccountId(e.target.value.toUpperCase())}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono font-semibold text-slate-900 w-34"
                />
              </div>
              <span className="text-slate-400 font-bold">→</span>
              <div className="flex items-center gap-1.5">
                <span className="text-slate-500">Destination:</span>
                <input
                  type="text"
                  value={graphTargetAccountId}
                  onChange={(e) => setGraphTargetAccountId(e.target.value.toUpperCase())}
                  className="px-2.5 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs font-mono font-semibold text-slate-900 w-34"
                />
              </div>
              <div className="flex items-center gap-1">
                <span className="text-slate-400">Sample Trails:</span>
                <button
                  type="button"
                  onClick={() => {
                    setGraphSourceAccountId('ACC-CBE-0011');
                    setGraphTargetAccountId('ACC-CBE-0098');
                  }}
                  className="px-2 py-0.5 rounded text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono"
                >
                  Mule Ring #1 (0011 → 0020 → 0098)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGraphSourceAccountId('ACC-CBE-0071');
                    setGraphTargetAccountId('ACC-CBE-0099');
                  }}
                  className="px-2 py-0.5 rounded text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono"
                >
                  Salary Mule #2 (0071 → 0078 → 0099)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setGraphSourceAccountId('ACC-CBE-0101');
                    setGraphTargetAccountId('ACC-CBE-0104');
                  }}
                  className="px-2 py-0.5 rounded text-[11px] bg-slate-100 hover:bg-slate-200 text-slate-700 font-mono"
                >
                  4-Hop Loop (0101 → 0104)
                </button>
              </div>
            </>
          )}

          {/* Channel & Minimum Risk Filter */}
          <div className="flex items-center gap-1.5 ml-auto">
            <select
              value={graphChannelFilter}
              onChange={(e) => setGraphChannelFilter(e.target.value)}
              className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700"
            >
              <option value="ALL">All Channels</option>
              <option value="UPI">UPI</option>
              <option value="IMPS">IMPS</option>
              <option value="NEFT">NEFT</option>
              <option value="POS">POS</option>
              <option value="ATM">ATM</option>
              <option value="Internet banking">Internet banking</option>
            </select>

            <select
              value={graphRiskFilter}
              onChange={(e) => setGraphRiskFilter(e.target.value)}
              className="px-2 py-1.5 bg-slate-50 border border-slate-200 rounded-md text-xs text-slate-700"
            >
              <option value="ALL">All Risk Levels</option>
              <option value="Medium">Medium+ Risk</option>
              <option value="High">High+ Risk</option>
              <option value="Critical">Critical Only</option>
            </select>
          </div>
        </div>
      </div>

      {/* MAIN 12-COLUMN SPLIT WORKSPACE: Left Whole Graph Canvas (col-span-8) + Right Graph & Dataset Problems Panel (col-span-4) */}
      <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-start">
        {/* Left: Interactive Cytoscape Canvas */}
        <div className="lg:col-span-7 xl:col-span-8 space-y-3">
          <BranchCytoscapeCanvas
            graph={currentGraph}
            loading={graphLoading}
            heightClass="h-[660px]"
            highlight={graphHighlight}
            onClearHighlight={clearGraphHighlight}
            onSelectAccount={(accId) => navigateToAccountInvestigation(accId)}
            onSelectTransaction={(txId) => setInspectedTransactionId(txId)}
            onCorrectDatasetRecord={handleCorrectDatasetRecord}
          />

          {/* Quick Top Suspicious Accounts & Cluster Locator Strip under the Graph */}
          <div className="bg-white border border-slate-200 rounded-lg p-3 shadow-xs space-y-3">
            {/* Row 1: All Top 10 Suspicious Accounts Requiring Investigation (Synced 1:1 with Branch Overview) */}
            {topSuspiciousAccounts.length > 0 && (
              <div>
                <div className="flex items-center justify-between gap-2 mb-1.5">
                  <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                    <ShieldAlert className="w-3.5 h-3.5 text-red-600" />
                    Top Suspicious Accounts Requiring Investigation (Click to Locate &amp; Zoom inside Network)
                  </span>
                  {graphHighlight && (
                    <button
                      type="button"
                      onClick={clearGraphHighlight}
                      className="text-[11px] font-semibold text-emerald-800 hover:underline"
                    >
                      Show Whole Network Unfaded
                    </button>
                  )}
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {topSuspiciousAccounts.map((acc) => {
                    const isFocused =
                      graphHighlight?.id === acc.account_id ||
                      (graphViewMode === 'account_investigation' &&
                        graphFocalAccountId === acc.account_id);
                    return (
                      <button
                        key={acc.account_id}
                        type="button"
                        onClick={() =>
                          locateAccountOnNetworkGraph(acc.account_id, {
                            viewMode:
                              graphViewMode === 'account_investigation'
                                ? 'account_investigation'
                                : graphViewMode === 'suspicious_network'
                                ? 'suspicious_network'
                                : 'branch_overview',
                            navigateToGraph: false,
                          })
                        }
                        title={`Highlight ${acc.account_id} (${acc.customer_name}) and its connected counterparties inside this graph`}
                        className={`px-2 py-1 rounded text-[11px] font-semibold border transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                          isFocused
                            ? 'bg-emerald-900 text-white border-emerald-950 shadow-2xs'
                            : 'bg-red-50/70 text-red-900 border-red-200 hover:bg-red-100'
                        }`}
                      >
                        <span className="font-mono text-[10px] font-bold">{acc.account_id}</span>
                        <span className="truncate max-w-[125px] font-normal">
                          {acc.customer_name}
                        </span>
                        <span
                          className={`px-1 rounded text-[10px] font-mono font-bold ${
                            isFocused
                              ? 'bg-emerald-700 text-emerald-100'
                              : 'bg-red-100 text-red-700'
                          }`}
                        >
                          {acc.risk_score}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Row 2: Alert / Cluster Whole-Graph Topology Locator */}
            <div className="pt-2 border-t border-slate-100">
              <div className="flex items-center justify-between gap-2 mb-1.5">
                <span className="text-xs font-bold text-slate-900 flex items-center gap-1.5">
                  <Crosshair className="w-3.5 h-3.5 text-emerald-800" />
                  Fraud Ring &amp; Alert Cluster Locator (Click any detected cluster to highlight its full ring)
                </span>
              </div>
              <div className="flex flex-wrap gap-1.5">
                {alerts.map((al) => {
                  const isSelected = graphHighlight?.id === al.alert_id;
                  const isResolved = al.status === 'RESOLVED' || al.status === 'DISMISSED';
                  return (
                    <button
                      key={al.alert_id}
                      type="button"
                      onClick={() => selectAlertAndHighlightOnGraph(al)}
                      className={`px-2.5 py-1 rounded text-[11px] font-semibold border transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-900 text-white border-emerald-950 shadow-2xs'
                          : isResolved
                          ? 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                          : al.severity === 'Critical'
                          ? 'bg-red-50/70 text-red-900 border-red-200 hover:bg-red-100/80'
                          : 'bg-amber-50/70 text-amber-900 border-amber-200 hover:bg-amber-100/80'
                      }`}
                    >
                      <span
                        className={`w-2 h-2 rounded-full ${
                          isResolved
                            ? 'bg-emerald-500'
                            : al.severity === 'Critical'
                            ? 'bg-red-600'
                            : 'bg-amber-600'
                        }`}
                      />
                      <span className="font-mono text-[10px]">{al.primary_account_id}</span>
                      <span>• {al.category_label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Graph & Dataset Problems / Remediation Panel (Like Older EvidenceOS) */}
        <div className="lg:col-span-5 xl:col-span-4">
          <BranchGraphProblemsPanel
            alerts={alerts}
            graph={currentGraph}
            activeHighlight={graphHighlight}
            onHighlightAlertOnGraph={(alert) => selectAlertAndHighlightOnGraph(alert)}
            onHighlightCustomOnGraph={(customHighlight) => setGraphHighlight(customHighlight)}
            onClearHighlight={clearGraphHighlight}
            onRemediateAlert={handleRemediateAlert}
            onUpdateAlertStatus={handleUpdateAlertStatus}
            onInspectAlertEvidence={(alert) => setInspectedAlert(alert)}
            onInspectAccount={(accId) => navigateToAccountInvestigation(accId)}
            onInspectTransaction={(txId) => setInspectedTransactionId(txId)}
            onCreateCaseFromAlert={handleCreateCaseFromAlert}
            maxHeightClass="max-h-[650px]"
          />
        </div>
      </div>

      {/* Bottom Relationship & Transaction Provenance Ledger Table (Like Older EvidenceGraphPage) */}
      <div className="bg-white border border-slate-200 rounded-lg p-4 shadow-xs">
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-2 pb-3 mb-3 border-b border-slate-100">
          <div>
            <h3 className="text-sm font-bold text-slate-900 flex items-center gap-1.5">
              <Layers className="w-4 h-4 text-emerald-800" />
              Graph Transaction & Relationship Provenance Ledger ({ledgerEdges.length} edges)
            </h3>
            <p className="text-xs text-slate-500">
              Every edge in the graph is backed by an auditable dataset record. Click any row to locate that transaction in the whole graph or reverse/restore it in the dataset.
            </p>
          </div>

          <div className="flex items-center gap-1.5 text-xs">
            <button
              type="button"
              onClick={() => setLedgerFilterMode('all_graph')}
              className={`px-2.5 py-1 rounded font-semibold border ${
                ledgerFilterMode === 'all_graph'
                  ? 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              All Graph Txns
            </button>
            <button
              type="button"
              onClick={() => setLedgerFilterMode('suspicious_only')}
              className={`px-2.5 py-1 rounded font-semibold border ${
                ledgerFilterMode === 'suspicious_only'
                  ? 'bg-emerald-900 text-white border-emerald-900'
                  : 'bg-slate-50 text-slate-700 border-slate-200 hover:bg-slate-100'
              }`}
            >
              Flagged / Remediated Only
            </button>
            {graphHighlight && (
              <button
                type="button"
                onClick={() => setLedgerFilterMode('highlighted_only')}
                className={`px-2.5 py-1 rounded font-semibold border ${
                  ledgerFilterMode === 'highlighted_only'
                    ? 'bg-emerald-900 text-white border-emerald-900'
                    : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                }`}
              >
                Active Highlight ({graphHighlight.id})
              </button>
            )}
          </div>
        </div>

        <div className="overflow-x-auto max-h-80 overflow-y-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-200 text-[11px] font-semibold uppercase text-slate-500 bg-slate-50 sticky top-0">
                <th className="py-2 px-2.5">Transaction ID</th>
                <th className="py-2 px-2.5">Source → Target</th>
                <th className="py-2 px-2.5">Channel</th>
                <th className="py-2 px-2.5 text-right">Amount</th>
                <th className="py-2 px-2.5">Status</th>
                <th className="py-2 px-2.5">Risk & Evidence Flag</th>
                <th className="py-2 px-2.5 text-right">Dataset & Graph Actions</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {ledgerEdges.slice(0, 60).map((edge) => {
                const primaryTxId = edge.transactionIds[0] || edge.id;
                const isHighlighted =
                  graphHighlight?.edgeIds.includes(edge.id) ||
                  graphHighlight?.edgeIds.includes(primaryTxId) ||
                  graphHighlight?.id === primaryTxId;
                const isReversed = edge.status === 'REVERSED';
                const isBusy = correctingEdgeId === edge.id;

                return (
                  <tr
                    key={edge.id}
                    onClick={() => handleHighlightEdgeRow(edge)}
                    className={`cursor-pointer transition-colors ${
                      isHighlighted
                        ? 'bg-emerald-50/80 font-medium'
                        : isReversed
                        ? 'bg-emerald-50/30 text-slate-500'
                        : edge.isSuspicious
                        ? 'bg-red-50/30 hover:bg-red-50/60'
                        : 'hover:bg-slate-50'
                    }`}
                  >
                    <td className="py-2 px-2.5 font-mono font-bold text-slate-900">
                      {primaryTxId}
                      {edge.transactionCount > 1 && (
                        <span className="ml-1 text-[10px] font-normal text-slate-500">
                          (+{edge.transactionCount - 1})
                        </span>
                      )}
                    </td>
                    <td className="py-2 px-2.5 font-mono text-slate-800">
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (edge.source.startsWith('ACC-')) {
                            navigateToAccountInvestigation(edge.source);
                          }
                        }}
                        className="hover:underline text-emerald-900 font-semibold"
                      >
                        {edge.source}
                      </button>
                      <span className="mx-1 text-slate-400">→</span>
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          if (edge.target.startsWith('ACC-')) {
                            navigateToAccountInvestigation(edge.target);
                          }
                        }}
                        className="hover:underline text-emerald-900 font-semibold"
                      >
                        {edge.target}
                      </button>
                    </td>
                    <td className="py-2 px-2.5 font-mono text-[11px] text-slate-700">
                      {edge.channel}
                    </td>
                    <td className="py-2 px-2.5 text-right font-mono font-bold text-slate-900">
                      ₹{edge.amount.toLocaleString('en-IN')}
                    </td>
                    <td className="py-2 px-2.5">
                      <span
                        className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                          isReversed
                            ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                            : edge.isSuspicious
                            ? 'bg-red-100 text-red-800 border border-red-200'
                            : 'bg-slate-100 text-slate-700'
                        }`}
                      >
                        {edge.status || (edge.isSuspicious ? 'FLAGGED' : 'COMPLETED')}
                      </span>
                    </td>
                    <td className="py-2 px-2.5">
                      <div className="flex items-center gap-1.5">
                        <span
                          className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${
                            isReversed
                              ? 'bg-emerald-50 text-emerald-800'
                              : edge.riskScore >= 75
                              ? 'bg-red-50 text-red-700 border border-red-200'
                              : edge.riskScore >= 55
                              ? 'bg-orange-50 text-orange-700 border border-orange-200'
                              : 'bg-slate-100 text-slate-700'
                          }`}
                        >
                          {edge.riskScore}/100
                        </span>
                        <span className="text-[11px] text-slate-600 truncate max-w-xs">
                          {edge.flagReasons[0] || 'Normal branch transaction telemetry'}
                        </span>
                      </div>
                    </td>
                    <td className="py-2 px-2.5 text-right">
                      <div
                        className="inline-flex items-center gap-1"
                        onClick={(e) => e.stopPropagation()}
                      >
                        <button
                          type="button"
                          onClick={() => handleHighlightEdgeRow(edge)}
                          className="px-2 py-1 rounded text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1"
                          title="Locate this transaction edge inside the whole graph"
                        >
                          <Crosshair className="w-3 h-3" /> Locate
                        </button>
                        {edge.transactionIds.length > 0 && (
                          <button
                            type="button"
                            onClick={() => setInspectedTransactionId(edge.transactionIds[0])}
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 inline-flex items-center gap-1"
                          >
                            <Eye className="w-3 h-3" /> Record
                          </button>
                        )}
                        {!isReversed ? (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleEdgeStatus(edge, 'REVERSED')}
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-900 hover:bg-emerald-800 text-white inline-flex items-center gap-1 disabled:opacity-50"
                            title="Reverse this anomalous transaction in the dataset and rebuild graph"
                          >
                            {isBusy ? (
                              <RotateCcw className="w-3 h-3 animate-spin" />
                            ) : (
                              <Wrench className="w-3 h-3" />
                            )}
                            Reverse in Dataset
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={isBusy}
                            onClick={() => handleToggleEdgeStatus(edge, 'COMPLETED')}
                            className="px-2 py-1 rounded text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 inline-flex items-center gap-1 disabled:opacity-50"
                          >
                            <CheckCircle2 className="w-3 h-3" /> Fixed (Undo)
                          </button>
                        )}
                      </div>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
