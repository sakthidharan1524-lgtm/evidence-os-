import React, { useState } from 'react';
import {
  CheckCircle2,
  FlaskConical,
  Play,
  RotateCcw,
  ShieldAlert,
} from 'lucide-react';
import {
  BranchGraphPayload,
  SimulationScenarioType,
} from '../../../shared/branchIntelligenceTypes';
import { BranchCytoscapeCanvas } from '../../components/branch/BranchCytoscapeCanvas';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

const SCENARIOS: Array<{
  type: SimulationScenarioType;
  title: string;
  tag: string;
  description: string;
}> = [
  {
    type: 'mule_network',
    title: '1. Mule-Account Funnel & Pass-Through Network',
    tag: 'Fan-In + <90m Relay',
    description:
      'Injects 6 synchronized feeder transfers into ACC-CBE-0350 followed by an immediate 98.5% IMPS pass-through to ACC-CBE-0351.',
  },
  {
    type: 'circular_transfer',
    title: '2. Circular Money Transfer Loop (3-Hop Layering)',
    tag: 'Directed Cycle <= 4h',
    description:
      'Injects a ₹5.20L closed 3-hop cycle across ACC-CBE-0860 → ACC-CBE-0861 → ACC-CBE-0862 → ACC-CBE-0860.',
  },
  {
    type: 'transaction_structuring',
    title: '3. Transaction Splitting / Structuring (< ₹50,000)',
    tag: 'Smurfing Threshold Evasion',
    description:
      'Injects 6 consecutive IMPS transfers between ₹48,400 and ₹49,650 within 36 minutes to test statutory threshold splitting.',
  },
  {
    type: 'suspicious_merchant',
    title: '4. Suspicious Merchant Settlement Surge & Reversals',
    tag: 'POS Spike + Reversals',
    description:
      'Injects 9 high-ticket POS settlements (₹96k–₹1.25L) into MER-CBE-085 with rapid reversals.',
  },
  {
    type: 'velocity_spike',
    title: '5. Abnormal Outbound Transaction Velocity Burst',
    tag: '7 Outflows in 35m',
    description:
      'Injects a high-frequency burst of 7 consecutive IMPS transfers from ACC-CBE-0590 to ACC-CBE-0920.',
  },
  {
    type: 'account_takeover',
    title: '6. Synthetic Account-Takeover (Foreign Proxy Device Drain)',
    tag: 'Device Switch + Drain',
    description:
      'Simulates unrecognized remote proxy device DEV-CBE-099 replacing registered telemetry on ACC-CBE-0180 and draining ₹4.72L in 13 minutes.',
  },
];

export function BranchFraudSimulationLabPage() {
  const {
    activeSimulation,
    simulationHistory,
    simRunning,
    handleRunSimulation,
    handleResetSimulation,
    navigateToAccountInvestigation,
  } = useBranchIntelligence();

  const [selectedScenario, setSelectedScenario] =
    useState<SimulationScenarioType>('mule_network');

  const simGraphPayload: BranchGraphPayload | null = activeSimulation
    ? {
        viewMode: 'suspicious_network',
        nodes: activeSimulation.graph_delta.nodes,
        edges: activeSimulation.graph_delta.edges,
        totalUnderlyingNodes: activeSimulation.graph_delta.nodes.length,
        totalUnderlyingEdges: activeSimulation.graph_delta.edges.length,
        summary: `[SANDBOX SIMULATION DELTA] ${activeSimulation.scenario_title} — ${activeSimulation.injected_transactions.length} injected transactions`,
      }
    : null;

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Header */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-purple-950 border border-purple-700 text-purple-300 font-mono text-[11px] font-bold">
              ISOLATED COUNTERFACTUAL SANDBOX
            </span>
            <span className="text-[11px] font-mono text-emerald-400">
              ZERO BASELINE CONTAMINATION GUARANTEED
            </span>
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2 mt-1">
            <FlaskConical className="w-5 h-5 text-emerald-400" />
            <span>Fraud Simulation Lab — Synthetic Attack Pattern Stress-Testing</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
            Inject synthetic multi-account fraud typologies into an isolated sandbox copy of{' '}
            <strong>Coimbatore Rural Bank – Demo Branch</strong> to verify deterministic detection
            sensitivity, graph delta topology, and alert accuracy.
          </p>
        </div>

        <div className="flex items-center gap-2.5 shrink-0">
          <button
            type="button"
            disabled={simRunning}
            onClick={() => handleRunSimulation(selectedScenario)}
            className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <Play className="w-4 h-4" />
            <span>{simRunning ? 'Running Sandbox...' : 'Execute Selected Scenario'}</span>
          </button>

          <button
            type="button"
            disabled={!activeSimulation}
            onClick={handleResetSimulation}
            className="h-10 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 disabled:opacity-40 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <RotateCcw className="w-3.5 h-3.5 text-amber-400" />
            <span>Reset Simulation</span>
          </button>
        </div>
      </div>

      {/* 6 Scenario Cards */}
      <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-3.5">
        {SCENARIOS.map((sc) => {
          const isSelected = selectedScenario === sc.type;
          return (
            <div
              key={sc.type}
              onClick={() => setSelectedScenario(sc.type)}
              className={`p-4 rounded-xl border transition-all cursor-pointer flex flex-col justify-between gap-3 ${
                isSelected
                  ? 'bg-emerald-950/50 border-emerald-500'
                  : 'bg-[#0F172A] border-slate-800 hover:border-slate-700'
              }`}
            >
              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <span className="px-2 py-0.5 rounded bg-slate-900 border border-slate-700 font-mono text-[10px] text-emerald-400">
                    {sc.tag}
                  </span>
                  {isSelected && (
                    <span className="text-[11px] font-mono font-bold text-emerald-400">
                      SELECTED
                    </span>
                  )}
                </div>
                <h3 className="font-display font-bold text-sm text-white">{sc.title}</h3>
                <p className="text-xs text-slate-400 leading-relaxed">{sc.description}</p>
              </div>

              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  setSelectedScenario(sc.type);
                  handleRunSimulation(sc.type);
                }}
                className="w-full py-2 rounded-lg bg-slate-900 hover:bg-emerald-600 border border-slate-700 hover:border-emerald-500 text-xs font-semibold text-slate-200 hover:text-white transition-colors"
              >
                Inject &amp; Test Scenario →
              </button>
            </div>
          );
        })}
      </div>

      {/* Active Simulation Output: Graph Delta + Expected vs Detected Alerts + Injected Txs */}
      {activeSimulation ? (
        <div className="space-y-4">
          <div className="p-4 rounded-xl bg-purple-950/30 border border-purple-700/70 flex flex-wrap items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2">
              <span className="px-2 py-0.5 rounded bg-purple-900 text-purple-200 font-mono font-bold">
                SANDBOX ACTIVE: {activeSimulation.run_id}
              </span>
              <span className="font-semibold text-white">{activeSimulation.scenario_title}</span>
            </div>
            <div className="font-mono text-purple-200">
              Injected Tx: {activeSimulation.injected_transactions.length} • Detected Alerts:{' '}
              {activeSimulation.detected_alerts.length} • Peak Risk Score:{' '}
              <span className="font-bold text-red-400">{activeSimulation.max_risk_score}/100</span>
            </div>
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Graph Delta */}
            <div className="lg:col-span-2 space-y-2">
              <div className="text-xs font-mono text-slate-400">
                SIMULATED GRAPH TOPOLOGY DELTA (PURPLE = SIMULATED INJECTION)
              </div>
              <BranchCytoscapeCanvas
                graph={simGraphPayload}
                heightClass="h-[440px]"
                onSelectAccount={(accId) => navigateToAccountInvestigation(accId)}
              />
            </div>

            {/* Expected vs Detected Alert Verification */}
            <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-4 text-xs">
              <div>
                <div className="text-[11px] font-mono uppercase text-emerald-400">
                  VERIFICATION BENCHMARK
                </div>
                <h3 className="font-display font-bold text-sm text-white mt-0.5">
                  Expected vs. Detected Alerts
                </h3>
              </div>

              <div className="space-y-2">
                <div className="text-slate-400 font-mono text-[11px]">Expected Detection Goal:</div>
                {activeSimulation.expected_alerts.map((exp, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-lg bg-[#0A0F1D] border border-emerald-800/60 text-emerald-300 font-mono text-[11px] flex items-center gap-2"
                  >
                    <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
                    <span>{exp}</span>
                  </div>
                ))}
              </div>

              <div className="space-y-2">
                <div className="text-slate-400 font-mono text-[11px]">
                  Actual Engine Detections ({activeSimulation.detected_alerts.length}):
                </div>
                {activeSimulation.detected_alerts.map((al) => (
                  <div
                    key={al.alert_id}
                    className="p-3 rounded-lg bg-red-950/30 border border-red-800/70 space-y-1"
                  >
                    <div className="flex items-center justify-between font-mono">
                      <span className="text-red-400 font-bold flex items-center gap-1">
                        <ShieldAlert className="w-3.5 h-3.5" />
                        {al.alert_category}
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-red-950 text-red-300 font-bold">
                        Risk {al.risk_score}/100
                      </span>
                    </div>
                    <div className="font-semibold text-white">{al.title}</div>
                    <p className="text-[11px] text-slate-300">{al.detection_reason}</p>
                  </div>
                ))}
              </div>

              <div className="space-y-1.5 pt-2 border-t border-slate-800">
                <div className="text-slate-400 font-mono text-[11px]">
                  Injected Sandbox Transactions ({activeSimulation.injected_transactions.length}):
                </div>
                <div className="max-h-36 overflow-y-auto space-y-1 font-mono text-[11px]">
                  {activeSimulation.injected_transactions.map((tx) => (
                    <div
                      key={tx.transaction_id}
                      className="px-2.5 py-1.5 rounded bg-[#0A0F1D] border border-slate-800 flex items-center justify-between"
                    >
                      <span className="text-purple-300">
                        {tx.transaction_id}: {tx.sender_account_id}→{tx.receiver_account_id}
                      </span>
                      <span className="text-white">
                        ₹{tx.amount.toLocaleString('en-IN')} (Risk {tx.risk_score})
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div className="p-8 rounded-xl bg-[#0F172A] border border-slate-800 text-center space-y-2">
          <div className="text-sm font-semibold text-white">
            No Active Sandbox Simulation Running
          </div>
          <p className="text-xs text-slate-400">
            Select any of the 6 fraud typologies above and click &ldquo;Inject &amp; Test
            Scenario&rdquo; to inspect the isolated graph delta and detection response.
          </p>
          {simulationHistory.length > 0 && (
            <div className="pt-2 text-xs font-mono text-emerald-400">
              {simulationHistory.length} simulation run(s) completed in this session.
            </div>
          )}
        </div>
      )}
    </div>
  );
}
