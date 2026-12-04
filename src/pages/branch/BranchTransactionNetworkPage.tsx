import React from 'react';
import {
  GitBranch,
  Network,
  Route,
  Search,
  ShieldAlert,
  UserCheck,
} from 'lucide-react';
import { GraphViewMode } from '../../../shared/branchIntelligenceTypes';
import { BranchCytoscapeCanvas } from '../../components/branch/BranchCytoscapeCanvas';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

const VIEW_MODES: Array<{
  mode: GraphViewMode;
  label: string;
  description: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  {
    mode: 'branch_overview',
    label: 'A. Branch Overview Graph',
    description: 'High-signal branch topology with aggregated flow corridors',
    icon: Network,
  },
  {
    mode: 'account_investigation',
    label: 'B. Account Ego Network',
    description: '1-hop & 2-hop connected accounts, merchants, and devices',
    icon: UserCheck,
  },
  {
    mode: 'suspicious_network',
    label: 'C. Suspicious Fraud Clusters',
    description: 'Flagged mule rings, circular transfer loops, structuring & ATOs',
    icon: ShieldAlert,
  },
  {
    mode: 'transaction_path',
    label: 'D. Transaction Path Tracer',
    description: 'Source-to-destination multi-hop money flow tracer',
    icon: Route,
  },
];

export function BranchTransactionNetworkPage() {
  const {
    clusters,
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
    navigateToAccountInvestigation,
    setInspectedTransactionId,
  } = useBranchIntelligence();

  return (
    <div className="p-5 lg:p-6 space-y-4 bg-[#080C14] min-h-full text-slate-100">
      {/* Header & 4 View Mode Tabs */}
      <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-4">
        <div className="flex flex-col lg:flex-row lg:items-center lg:justify-between gap-3">
          <div>
            <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
              INTERACTIVE TRANSACTION NETWORK GRAPH • CYTOSCAPE.JS MULTI-HOP ENGINE
            </div>
            <h2 className="font-display font-bold text-lg text-white flex items-center gap-2">
              <GitBranch className="w-5 h-5 text-emerald-400" />
              <span>Coimbatore Rural Bank – Demo Branch Financial Network Topology</span>
            </h2>
          </div>

          {/* Search box */}
          <div className="relative w-full lg:w-80">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={graphSearchQuery}
              onChange={(e) => setGraphSearchQuery(e.target.value)}
              placeholder="Search Account ID (ACC-CBE-0108) or Merchant..."
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 font-mono"
            />
          </div>
        </div>

        {/* 4 Required Graph View Mode Selector Buttons */}
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2.5">
          {VIEW_MODES.map((vm) => {
            const Icon = vm.icon;
            const active = graphViewMode === vm.mode;
            return (
              <button
                key={vm.mode}
                type="button"
                onClick={() => setGraphViewMode(vm.mode)}
                className={`p-3 rounded-xl border text-left transition-all cursor-pointer ${
                  active
                    ? 'bg-emerald-950/60 border-emerald-500 text-white'
                    : 'bg-[#0A0F1D] border-slate-800 hover:border-slate-700 text-slate-300'
                }`}
              >
                <div className="flex items-center gap-2 font-semibold text-xs">
                  <Icon className={`w-4 h-4 ${active ? 'text-emerald-400' : 'text-slate-400'}`} />
                  <span>{vm.label}</span>
                </div>
                <div className="text-[11px] text-slate-400 mt-1">{vm.description}</div>
              </button>
            );
          })}
        </div>

        {/* Contextual Controls Bar per View Mode */}
        <div className="pt-3 border-t border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
          <div className="flex flex-wrap items-center gap-3">
            {graphViewMode === 'account_investigation' && (
              <>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">Focal Account ID:</span>
                  <input
                    type="text"
                    value={graphFocalAccountId}
                    onChange={(e) => setGraphFocalAccountId(e.target.value.toUpperCase())}
                    className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-emerald-400 w-36"
                  />
                </div>
                <div className="flex items-center gap-1.5">
                  <span className="text-slate-400">Neighborhood Depth:</span>
                  <button
                    type="button"
                    onClick={() => setGraphHopDepth(1)}
                    className={`px-2.5 py-1 rounded font-mono ${
                      graphHopDepth === 1
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'bg-slate-900 text-slate-400 border border-slate-800'
                    }`}
                  >
                    1-Hop Peers
                  </button>
                  <button
                    type="button"
                    onClick={() => setGraphHopDepth(2)}
                    className={`px-2.5 py-1 rounded font-mono ${
                      graphHopDepth === 2
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'bg-slate-900 text-slate-400 border border-slate-800'
                    }`}
                  >
                    2-Hop Expanded
                  </button>
                </div>
                <div className="flex items-center gap-1">
                  <span className="text-slate-400">Quick Presets:</span>
                  {['ACC-CBE-0108', 'ACC-CBE-0812', 'ACC-CBE-0320', 'ACC-CBE-0045', 'ACC-CBE-0995'].map(
                    (preset) => (
                      <button
                        key={preset}
                        type="button"
                        onClick={() => setGraphFocalAccountId(preset)}
                        className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 font-mono text-[11px] text-emerald-400"
                      >
                        {preset}
                      </button>
                    )
                  )}
                </div>
              </>
            )}

            {graphViewMode === 'suspicious_network' && (
              <div className="flex items-center gap-2">
                <span className="text-slate-400">Suspicious Cluster Filter:</span>
                <select
                  value={graphClusterId}
                  onChange={(e) => setGraphClusterId(e.target.value)}
                  className="px-2.5 py-1.5 rounded bg-slate-900 border border-slate-700 text-white font-mono text-xs"
                >
                  <option value="ALL">All Flagged Fraud Clusters ({clusters.length})</option>
                  {clusters.map((cl) => (
                    <option key={cl.cluster_id} value={cl.cluster_id}>
                      {cl.cluster_id}: {cl.title} (Risk {cl.risk_score})
                    </option>
                  ))}
                </select>
              </div>
            )}

            {graphViewMode === 'transaction_path' && (
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-slate-400">Source Account:</span>
                <input
                  type="text"
                  value={graphSourceAccountId}
                  onChange={(e) => setGraphSourceAccountId(e.target.value.toUpperCase())}
                  className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-emerald-400 w-36"
                />
                <span className="text-slate-400">→ Destination Account:</span>
                <input
                  type="text"
                  value={graphTargetAccountId}
                  onChange={(e) => setGraphTargetAccountId(e.target.value.toUpperCase())}
                  className="px-2.5 py-1 rounded bg-slate-900 border border-slate-700 font-mono text-emerald-400 w-36"
                />
                <div className="flex items-center gap-1.5 ml-2">
                  <span className="text-slate-400">Sample Paths:</span>
                  <button
                    type="button"
                    onClick={() => {
                      setGraphSourceAccountId('ACC-CBE-0101');
                      setGraphTargetAccountId('ACC-CBE-0945');
                    }}
                    className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono text-[11px] text-emerald-400"
                  >
                    Mule Funnel (0101 → 0945)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setGraphSourceAccountId('ACC-CBE-0840');
                      setGraphTargetAccountId('ACC-CBE-0843');
                    }}
                    className="px-2 py-0.5 rounded bg-slate-900 hover:bg-slate-800 border border-slate-700 font-mono text-[11px] text-emerald-400"
                  >
                    4-Hop Loop (0840 → 0843)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Global Graph Filters: Channel & Minimum Risk Level */}
          <div className="flex flex-wrap items-center gap-2.5">
            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Channel:</span>
              <select
                value={graphChannelFilter}
                onChange={(e) => setGraphChannelFilter(e.target.value)}
                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-200 text-xs"
              >
                <option value="ALL">All Channels</option>
                <option value="UPI">UPI</option>
                <option value="IMPS">IMPS</option>
                <option value="NEFT">NEFT</option>
                <option value="POS">POS</option>
                <option value="Internet banking">Internet banking</option>
              </select>
            </div>

            <div className="flex items-center gap-1.5">
              <span className="text-slate-400">Risk Tier:</span>
              <select
                value={graphRiskFilter}
                onChange={(e) => setGraphRiskFilter(e.target.value)}
                className="px-2 py-1 rounded bg-slate-900 border border-slate-700 text-slate-200 text-xs"
              >
                <option value="ALL">All Risk Levels</option>
                <option value="Critical">Critical (80–100)</option>
                <option value="High">High+ (60–100)</option>
                <option value="Medium">Medium+ (35–100)</option>
              </select>
            </div>
          </div>
        </div>

        {/* Highlighted Path Banner for Transaction Path View */}
        {graphViewMode === 'transaction_path' && currentGraph?.highlightedPath && (
          <div className="px-3.5 py-2 rounded-lg bg-emerald-950/50 border border-emerald-700/60 font-mono text-xs text-emerald-300 flex items-center gap-2">
            <span className="font-bold text-emerald-400">DISCOVERED MONEY FLOW CORRIDOR:</span>
            <span>{currentGraph.highlightedPath.join('  ⟶  ')}</span>
          </div>
        )}
      </div>

      {/* Interactive Cytoscape Canvas */}
      <BranchCytoscapeCanvas
        graph={currentGraph}
        heightClass="h-[620px]"
        onSelectAccount={(accId) => navigateToAccountInvestigation(accId)}
        onInspectTransaction={(txId) => setInspectedTransactionId(txId)}
        onExpandAccountEgo={(accId) => {
          setGraphViewMode('account_investigation');
          setGraphFocalAccountId(accId);
          setGraphHopDepth(2);
        }}
      />
    </div>
  );
}
