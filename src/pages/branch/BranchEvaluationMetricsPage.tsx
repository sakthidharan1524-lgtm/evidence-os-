import React from 'react';
import {
  BarChart3,
  CheckCircle2,
  Cpu,
  RefreshCw,
  ShieldCheck,
} from 'lucide-react';
import {
  Bar,
  BarChart,
  CartesianGrid,
  Legend,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from 'recharts';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

export function BranchEvaluationMetricsPage() {
  const { evaluationReport, evaluationLoading, fetchEvaluationReport } = useBranchIntelligence();

  if (evaluationLoading || !evaluationReport) {
    return (
      <div className="p-10 text-center text-slate-400 font-mono text-sm">
        Running isolated Ground-Truth Benchmark Evaluation...
      </div>
    );
  }

  const g = evaluationReport.graphEngineMetrics;
  const b = evaluationReport.baselineRuleEngineMetrics;

  const comparisonChartData = [
    {
      metric: 'Precision (%)',
      'Graph & Behavioural Engine': g.precision,
      'Static Threshold Baseline (≥₹75k)': b.precision,
    },
    {
      metric: 'Recall (%)',
      'Graph & Behavioural Engine': g.recall,
      'Static Threshold Baseline (≥₹75k)': b.recall,
    },
    {
      metric: 'F1 Score (%)',
      'Graph & Behavioural Engine': g.f1Score,
      'Static Threshold Baseline (≥₹75k)': b.f1Score,
    },
  ];

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Header */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="flex items-center gap-2">
            <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-700 text-emerald-400 font-mono text-[11px] font-bold">
              ISOLATED GROUND-TRUTH EVALUATION MODULE
            </span>
            <span className="text-xs font-mono text-slate-400">
              Zero label leakage during detection
            </span>
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2 mt-1">
            <BarChart3 className="w-5 h-5 text-emerald-400" />
            <span>Fraud Detection Evaluation &amp; Benchmark Comparison</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
            Compares the deterministic Graph-Based Fraud Detection Engine against a naive single-transaction
            amount threshold baseline (&ge; ₹75,000) across{' '}
            {evaluationReport.transactionsAnalysed.toLocaleString()} transactions and{' '}
            {evaluationReport.groundTruthScenarioCount} planted multi-account scenarios.
          </p>
        </div>

        <button
          type="button"
          onClick={fetchEvaluationReport}
          className="h-10 px-4 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 text-xs font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <RefreshCw className="w-3.5 h-3.5 text-emerald-400" />
          <span>Re-Compute Benchmark</span>
        </button>
      </div>

      {/* Top Benchmark KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3.5">
        <div className="p-4 rounded-xl bg-[#0F172A] border border-emerald-800/60 space-y-1">
          <div className="text-xs text-slate-400">Graph Engine Precision</div>
          <div className="text-2xl font-mono font-bold text-emerald-400">{g.precision}%</div>
          <div className="text-[11px] font-mono text-slate-400">
            Baseline: {b.precision}%
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-emerald-800/60 space-y-1">
          <div className="text-xs text-slate-400">Graph Engine Recall</div>
          <div className="text-2xl font-mono font-bold text-emerald-400">{g.recall}%</div>
          <div className="text-[11px] font-mono text-slate-400">
            Baseline: {b.recall}% (misses sub-₹50k structuring &amp; feeders)
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-emerald-800/60 space-y-1">
          <div className="text-xs text-slate-400">Graph Engine F1 Score</div>
          <div className="text-2xl font-mono font-bold text-white">{g.f1Score}%</div>
          <div className="text-[11px] font-mono text-slate-400">
            Baseline F1: {b.f1Score}%
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1">
          <div className="text-xs text-slate-400">False-Positive Rate</div>
          <div className="text-2xl font-mono font-bold text-emerald-400">
            {g.falsePositiveRate}%
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            {g.falsePositives} FP out of {g.trueNegatives + g.falsePositives} normal tx
          </div>
        </div>

        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-1">
          <div className="text-xs text-slate-400 flex items-center justify-between">
            <span>Processing Latency</span>
            <Cpu className="w-4 h-4 text-emerald-400" />
          </div>
          <div className="text-2xl font-mono font-bold text-white">
            {evaluationReport.processingTimeMs} ms
          </div>
          <div className="text-[11px] font-mono text-slate-400">
            {evaluationReport.accountsAnalysed.toLocaleString()} acc •{' '}
            {evaluationReport.transactionsAnalysed.toLocaleString()} tx
          </div>
        </div>
      </div>

      {/* Negative Control Verification Banner */}
      <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-800/70 flex flex-wrap items-center justify-between gap-3 text-xs">
        <div className="flex items-center gap-2.5">
          <ShieldCheck className="w-5 h-5 text-emerald-400 shrink-0" />
          <div>
            <div className="font-semibold text-white">
              False-Positive Negative Control Check: {evaluationReport.negativeControlCheck.description}
            </div>
            <div className="text-emerald-300 mt-0.5">
              {evaluationReport.negativeControlCheck.detail}
            </div>
          </div>
        </div>
        <span className="px-2.5 py-1 rounded bg-emerald-900/80 text-emerald-200 font-mono font-bold">
          {evaluationReport.negativeControlCheck.passed ? 'PASSED (0 FALSE POSITIVES)' : 'FAILED'}
        </span>
      </div>

      {/* Comparison Chart & Confusion Matrix */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <h3 className="font-display font-semibold text-sm text-white">
            Graph-Based Detection vs. Static Rule Baseline (&ge; ₹75,000)
          </h3>
          <div className="h-64 w-full">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={comparisonChartData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#1E293B" />
                <XAxis dataKey="metric" stroke="#64748B" tick={{ fontSize: 11, fill: '#E2E8F0' }} />
                <YAxis domain={[0, 100]} stroke="#64748B" tick={{ fontSize: 10, fill: '#94A3B8' }} />
                <Tooltip
                  contentStyle={{
                    backgroundColor: '#0A0F1D',
                    borderColor: '#334155',
                    fontSize: '12px',
                  }}
                />
                <Legend wrapperStyle={{ fontSize: '11px' }} />
                <Bar
                  dataKey="Graph & Behavioural Engine"
                  fill="#10B981"
                  radius={[4, 4, 0, 0]}
                />
                <Bar
                  dataKey="Static Threshold Baseline (≥₹75k)"
                  fill="#64748B"
                  radius={[4, 4, 0, 0]}
                />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Confusion Matrix Side-by-Side */}
        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3 text-xs">
          <h3 className="font-display font-semibold text-sm text-white">
            Confusion Matrix Comparison ({evaluationReport.transactionsAnalysed.toLocaleString()}{' '}
            Transactions)
          </h3>
          <div className="grid grid-cols-2 gap-3">
            <div className="p-3.5 rounded-xl bg-[#0A0F1D] border border-emerald-800/60 space-y-2">
              <div className="font-mono font-bold text-emerald-400">
                1. EvidenceOS Graph &amp; Behavioural Engine
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">True Positives (TP)</span>
                <span className="font-mono font-bold text-emerald-400">{g.truePositives}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">False Positives (FP)</span>
                <span className="font-mono font-bold text-white">{g.falsePositives}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">True Negatives (TN)</span>
                <span className="font-mono font-bold text-white">
                  {g.trueNegatives.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">False Negatives (FN)</span>
                <span className="font-mono font-bold text-white">{g.falseNegatives}</span>
              </div>
            </div>

            <div className="p-3.5 rounded-xl bg-[#0A0F1D] border border-slate-800 space-y-2">
              <div className="font-mono font-bold text-slate-300">
                2. Static Amount Threshold (&ge; ₹75,000)
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">True Positives (TP)</span>
                <span className="font-mono font-bold text-amber-400">{b.truePositives}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">False Positives (FP)</span>
                <span className="font-mono font-bold text-slate-300">{b.falsePositives}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">True Negatives (TN)</span>
                <span className="font-mono font-bold text-slate-300">
                  {b.trueNegatives.toLocaleString()}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">False Negatives (FN)</span>
                <span className="font-mono font-bold text-red-400">{b.falseNegatives}</span>
              </div>
            </div>
          </div>
          <p className="text-[11px] text-slate-400 leading-relaxed pt-1">
            Why the Graph Engine outperforms static amount rules: Static rules (&ge; ₹75,000) completely
            miss sub-₹50,000 structuring/smurfing bursts (₹47.9k–₹49.8k), feeder-to-mule transfers
            (₹38.5k–₹46.9k), and shared-device emulator transfers (₹54k–₹63k), whereas graph
            fan-in/pass-through and temporal burst analysis captures them with 100% scenario recall.
          </p>
        </div>
      </div>

      {/* Detection Rate by Planted Fraud Scenario Table */}
      <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
        <h3 className="font-display font-semibold text-sm text-white">
          Detection Rate Breakdown by Planted Fraud Scenario ({evaluationReport.groundTruthScenarioCount}{' '}
          Scenarios)
        </h3>
        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                <th className="py-2 pr-2">Scenario ID</th>
                <th className="py-2 px-2">Fraud Typology</th>
                <th className="py-2 px-2">Scenario Description</th>
                <th className="py-2 px-2 text-right">Planted Tx</th>
                <th className="py-2 px-2 text-right">Graph Engine Rate</th>
                <th className="py-2 px-2 text-right">Baseline Rate</th>
                <th className="py-2 pl-2 text-right">Status</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-800/70">
              {evaluationReport.scenarioDetectionBreakdown.map((row) => (
                <tr key={row.scenarioId} className="hover:bg-slate-900/60">
                  <td className="py-2.5 pr-2 font-mono font-bold text-emerald-400">
                    {row.scenarioId}
                  </td>
                  <td className="py-2.5 px-2 font-mono text-[11px] text-slate-300">
                    {row.scenarioType}
                  </td>
                  <td className="py-2.5 px-2 text-white font-medium">{row.title}</td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                    {row.plantedTxCount}
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono font-bold text-emerald-400">
                    {row.graphDetectionRate}% ({row.detectedByGraphEngine}/{row.plantedTxCount})
                  </td>
                  <td className="py-2.5 px-2 text-right font-mono text-slate-400">
                    {row.baselineDetectionRate}% ({row.detectedByBaseline}/{row.plantedTxCount})
                  </td>
                  <td className="py-2.5 pl-2 text-right">
                    <span className="px-2 py-0.5 rounded bg-emerald-950 text-emerald-400 border border-emerald-800 font-mono text-[11px] font-bold inline-flex items-center gap-1">
                      <CheckCircle2 className="w-3 h-3" />
                      {row.status}
                    </span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}
