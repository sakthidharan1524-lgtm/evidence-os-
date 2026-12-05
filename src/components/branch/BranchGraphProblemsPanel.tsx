import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  Briefcase,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Crosshair,
  Database,
  Eye,
  FileCheck2,
  GitCompare,
  RefreshCw,
  RotateCcw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import {
  BranchGraphHighlight,
  BranchGraphPayload,
  FraudAlertRecord,
  RiskLevel,
} from '../../../shared/branchIntelligenceTypes';

interface BranchGraphProblemsPanelProps {
  alerts: FraudAlertRecord[];
  graph: BranchGraphPayload | null;
  activeHighlight: BranchGraphHighlight | null;
  onHighlightAlertOnGraph: (alert: FraudAlertRecord) => void;
  onHighlightCustomOnGraph: (highlight: BranchGraphHighlight) => void;
  onClearHighlight: () => void;
  onRemediateAlert: (alertId: string, analystNote?: string) => Promise<void>;
  onUpdateAlertStatus: (alertId: string, status: FraudAlertRecord['status']) => Promise<void>;
  onInspectAlertEvidence: (alert: FraudAlertRecord) => void;
  onInspectAccount: (accountId: string) => void;
  onInspectTransaction: (transactionId: string) => void;
  onCreateCaseFromAlert?: (alert: FraudAlertRecord) => Promise<void>;
  maxHeightClass?: string;
}

type FilterTab = 'open' | 'cycles' | 'resolved' | 'all';

function getSeverityBadge(severity: RiskLevel, isResolved: boolean): string {
  if (isResolved) return 'bg-emerald-100 text-emerald-900 border-emerald-300';
  if (severity === 'Critical') return 'bg-red-50 text-red-700 border-red-200';
  if (severity === 'High') return 'bg-orange-50 text-orange-700 border-orange-200';
  if (severity === 'Medium') return 'bg-amber-50 text-amber-700 border-amber-200';
  return 'bg-slate-100 text-slate-700 border-slate-200';
}

export function BranchGraphProblemsPanel({
  alerts,
  graph,
  activeHighlight,
  onHighlightAlertOnGraph,
  onHighlightCustomOnGraph,
  onClearHighlight,
  onRemediateAlert,
  onUpdateAlertStatus,
  onInspectAlertEvidence,
  onInspectAccount,
  onInspectTransaction,
  onCreateCaseFromAlert,
  maxHeightClass = 'max-h-[600px]',
}: BranchGraphProblemsPanelProps) {
  const [filterTab, setFilterTab] = useState<FilterTab>('open');
  const [expandedGuideIds, setExpandedGuideIds] = useState<Record<string, boolean>>({});
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [remediatingId, setRemediatingId] = useState<string | null>(null);

  const openAlerts = useMemo(
    () => alerts.filter((a) => a.status !== 'RESOLVED' && a.status !== 'DISMISSED'),
    [alerts]
  );
  const resolvedAlerts = useMemo(
    () => alerts.filter((a) => a.status === 'RESOLVED' || a.status === 'DISMISSED'),
    [alerts]
  );
  const cycleAlerts = useMemo(
    () => alerts.filter((a) => a.alert_category === 'CIRCULAR_TRANSACTION'),
    [alerts]
  );

  const displayedAlerts = useMemo(() => {
    if (filterTab === 'open') return openAlerts;
    if (filterTab === 'resolved') return resolvedAlerts;
    if (filterTab === 'cycles') return cycleAlerts;
    return alerts;
  }, [alerts, openAlerts, resolvedAlerts, cycleAlerts, filterTab]);

  const toggleGuide = (alertId: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setExpandedGuideIds((prev) => ({ ...prev, [alertId]: !prev[alertId] }));
  };

  const toggleStep = (stepKey: string, e: React.MouseEvent) => {
    e.stopPropagation();
    setCheckedSteps((prev) => ({ ...prev, [stepKey]: !prev[stepKey] }));
  };

  const handleApplyDatasetFix = async (alert: FraudAlertRecord, e: React.MouseEvent) => {
    e.stopPropagation();
    try {
      setRemediatingId(alert.alert_id);
      await onRemediateAlert(alert.alert_id, resolutionNotes[alert.alert_id]);
      onHighlightAlertOnGraph(alert);
    } finally {
      setRemediatingId(null);
    }
  };

  const handleHighlightLegitTradeCycle = () => {
    onHighlightCustomOnGraph({
      id: 'LEGIT-CYCLE-0109',
      title: 'Verified Legitimate Supply-Chain Cycle (Negative Control)',
      subtitle: 'ACC-CBE-0109 → ACC-CBE-0110 → ACC-CBE-0111 → ACC-CBE-0109 • 38-Day Trade Cycle (Not Flagged)',
      severity: 'Low',
      nodeIds: ['ACC-CBE-0109', 'ACC-CBE-0110', 'ACC-CBE-0111'],
      edgeIds: [],
    });
  };

  return (
    <div className="bg-white border border-slate-200 rounded-lg shadow-xs flex flex-col overflow-hidden h-full">
      {/* Header */}
      <div className="p-3.5 border-b border-slate-200 bg-slate-900 text-white">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <ShieldAlert className="w-4 h-4 text-emerald-400 shrink-0" />
            <h3 className="text-xs font-bold uppercase tracking-wider">
              Graph & Dataset Problems Inspector
            </h3>
          </div>
          <div className="flex items-center gap-1.5">
            {resolvedAlerts.length > 0 && (
              <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-emerald-500/20 text-emerald-300 border border-emerald-400/30">
                {resolvedAlerts.length} Fixed
              </span>
            )}
            <span className="px-2 py-0.5 text-[10px] font-mono font-bold rounded bg-red-500/20 text-red-300 border border-red-400/30">
              {openAlerts.length} Open
            </span>
          </div>
        </div>
        <p className="text-[11px] text-slate-300 mt-1 leading-relaxed">
          Click any problem card to <strong className="text-white">show where it is in the whole graph</strong>, inspect the exact dataset records causing the issue, and apply the remediation fix.
        </p>

        {/* Filter Tabs */}
        <div className="grid grid-cols-4 gap-1 mt-2.5 bg-slate-800 p-1 rounded-md text-[11px] font-semibold">
          <button
            type="button"
            onClick={() => setFilterTab('open')}
            className={`py-1 px-1.5 rounded transition-colors ${
              filterTab === 'open'
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Open ({openAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('cycles')}
            className={`py-1 px-1.5 rounded transition-colors ${
              filterTab === 'cycles'
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Cycles ({cycleAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('resolved')}
            className={`py-1 px-1.5 rounded transition-colors ${
              filterTab === 'resolved'
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            Fixed ({resolvedAlerts.length})
          </button>
          <button
            type="button"
            onClick={() => setFilterTab('all')}
            className={`py-1 px-1.5 rounded transition-colors ${
              filterTab === 'all'
                ? 'bg-emerald-700 text-white shadow-2xs'
                : 'text-slate-300 hover:text-white'
            }`}
          >
            All ({alerts.length})
          </button>
        </div>
      </div>

      {/* Active Graph Highlight Quick Status Bar */}
      {activeHighlight && (
        <div className="px-3.5 py-2 bg-emerald-950 text-emerald-100 border-b border-emerald-800 flex items-center justify-between gap-2 text-[11px]">
          <div className="flex items-center gap-1.5 min-w-0">
            <Crosshair className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span className="truncate">
              Showing in graph: <strong className="text-white">{activeHighlight.id}</strong> (
              {activeHighlight.nodeIds.length} nodes)
            </span>
          </div>
          <button
            type="button"
            onClick={onClearHighlight}
            className="px-2 py-0.5 rounded bg-emerald-900 hover:bg-emerald-800 text-emerald-200 font-semibold shrink-0 border border-emerald-700"
          >
            Reset View
          </button>
        </div>
      )}

      {/* Scrollable Problems List */}
      <div className={`p-3 space-y-3 overflow-y-auto flex-1 ${maxHeightClass}`}>
        {/* When on Cycles tab, also show the Detected Cycles summary & Legitimate Negative Control Cycle */}
        {filterTab === 'cycles' && (
          <div className="p-3 rounded-lg bg-slate-50 border border-slate-200 space-y-2 text-xs">
            <div className="flex items-center justify-between">
              <span className="font-bold text-slate-900 flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 text-red-600" />
                Directed Cycle Detector Summary
              </span>
              <span className="text-[10px] font-mono px-1.5 py-0.5 rounded bg-slate-200 text-slate-800">
                {cycleAlerts.length} Fraud Loops
              </span>
            </div>
            <p className="text-[11px] text-slate-600 leading-relaxed">
              The engine distinguishes rapid same-day round-trip layering loops (&lt;12h, &gt;95% retention) from multi-week commercial supply-chain trade cycles.
            </p>
            <button
              type="button"
              onClick={handleHighlightLegitTradeCycle}
              className={`w-full text-left p-2 rounded border transition-colors flex items-center justify-between gap-2 ${
                activeHighlight?.id === 'LEGIT-CYCLE-0109'
                  ? 'bg-emerald-900 text-white border-emerald-950'
                  : 'bg-emerald-50/80 hover:bg-emerald-100/80 text-emerald-950 border-emerald-200'
              }`}
            >
              <div>
                <div className="text-[10px] font-mono uppercase font-bold text-emerald-700">
                  Negative Control • Legitimate 38-Day Trade Cycle (0 False Positives)
                </div>
                <div className="text-[11px] font-semibold mt-0.5">
                  ACC-CBE-0109 → ACC-CBE-0110 → ACC-CBE-0111 → ACC-CBE-0109
                </div>
              </div>
              <span className="px-2 py-1 rounded bg-emerald-800 text-white text-[10px] font-semibold shrink-0">
                Locate in Graph
              </span>
            </button>
          </div>
        )}

        {displayedAlerts.length === 0 ? (
          <div className="p-8 text-center">
            <CheckCircle2 className="w-8 h-8 text-emerald-700 mx-auto mb-2" />
            <p className="text-xs font-bold text-slate-800">
              {filterTab === 'open'
                ? 'All Graph & Dataset Problems Cleared!'
                : 'No problems in this category.'}
            </p>
            <p className="text-[11px] text-slate-500 mt-1">
              Switch to the &ldquo;Fixed ({resolvedAlerts.length})&rdquo; or &ldquo;All&rdquo; tab to inspect remediated dataset anomalies.
            </p>
          </div>
        ) : (
          displayedAlerts.map((alert) => {
            const isResolved = alert.status === 'RESOLVED' || alert.status === 'DISMISSED';
            const isSelectedOnGraph = activeHighlight?.id === alert.alert_id;
            const isGuideOpen = Boolean(expandedGuideIds[alert.alert_id]);
            const guide = alert.remediation_guide;
            const comp = alert.comparison;
            const isRemediating = remediatingId === alert.alert_id;

            return (
              <div
                key={alert.alert_id}
                onClick={() => onHighlightAlertOnGraph(alert)}
                className={`rounded-lg border p-3.5 transition-all cursor-pointer ${
                  isSelectedOnGraph
                    ? 'border-emerald-800 bg-emerald-50/35 ring-2 ring-emerald-800/20 shadow-sm'
                    : isResolved
                    ? 'border-emerald-200 bg-emerald-50/20 hover:border-emerald-300'
                    : 'border-slate-200 bg-white hover:border-slate-300 shadow-2xs'
                }`}
              >
                {/* Top Badges Row */}
                <div className="flex items-center justify-between gap-2 mb-1.5 flex-wrap">
                  <div className="flex items-center gap-1.5 flex-wrap">
                    <span
                      className={`px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider rounded border ${getSeverityBadge(
                        alert.severity,
                        isResolved
                      )}`}
                    >
                      {isResolved ? 'FIXED IN DATASET' : `${alert.severity} • ${alert.risk_score}/100`}
                    </span>
                    <span className="text-[10px] font-mono font-semibold text-slate-600 bg-slate-100 px-1.5 py-0.5 rounded">
                      {alert.alert_id}
                    </span>
                    <span className="text-[10px] font-semibold text-emerald-900 bg-emerald-50 border border-emerald-200 px-1.5 py-0.5 rounded">
                      {alert.category_label}
                    </span>
                  </div>

                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onHighlightAlertOnGraph(alert);
                    }}
                    className={`inline-flex items-center gap-1 px-2 py-0.5 rounded text-[10px] font-bold transition-colors ${
                      isSelectedOnGraph
                        ? 'bg-emerald-900 text-white'
                        : 'bg-slate-900 hover:bg-emerald-900 text-white'
                    }`}
                    title="Highlight this problem inside the whole branch graph"
                  >
                    <Crosshair className="w-3 h-3" />
                    {isSelectedOnGraph ? 'Shown in Graph' : 'Locate in Graph'}
                  </button>
                </div>

                {/* Problem Title & Explanation */}
                <h4
                  className={`text-xs font-bold leading-snug ${
                    isResolved ? 'text-slate-600 line-through' : 'text-slate-900'
                  }`}
                >
                  {alert.title}
                </h4>
                <p className="text-[11px] text-slate-600 mt-1 leading-relaxed">
                  {alert.detection_reason}
                </p>

                {/* Applied Dataset Remediation Audit Box (when resolved) */}
                {isResolved && (
                  <div className="mt-2.5 p-2.5 rounded-md bg-emerald-50 border border-emerald-200 text-[11px] text-emerald-950 space-y-1">
                    <div className="font-bold flex items-center gap-1.5 text-emerald-900">
                      <FileCheck2 className="w-3.5 h-3.5 text-emerald-700" />
                      Dataset Problem Fixed & Verified
                    </div>
                    {alert.resolution_note && (
                      <p className="text-emerald-800">{alert.resolution_note}</p>
                    )}
                    {alert.remediation_actions_applied &&
                      alert.remediation_actions_applied.length > 0 && (
                        <ul className="space-y-0.5 text-[10px] text-emerald-800 font-mono pt-1 border-t border-emerald-200/70">
                          {alert.remediation_actions_applied.map((act, idx) => (
                            <li key={idx}>✓ {act}</li>
                          ))}
                        </ul>
                      )}
                  </div>
                )}

                {/* 3-Column Numeric Baseline vs Observed vs Variance Box (Like Older EvidenceOS) */}
                {comp && (
                  <div className="mt-2.5 grid grid-cols-3 gap-1.5 bg-slate-50 border border-slate-200/90 rounded-md p-2 text-[11px]">
                    <div>
                      <span className="text-[10px] text-slate-400 block truncate">
                        {comp.baselineLabel}
                      </span>
                      <span className="font-mono font-bold text-slate-800">
                        {comp.baselineValue}
                      </span>
                    </div>
                    <div className="border-l border-slate-200 pl-2">
                      <span className="text-[10px] text-slate-400 block truncate">
                        {comp.observedLabel}
                      </span>
                      <span className="font-mono font-bold text-slate-900">
                        {comp.observedValue}
                      </span>
                    </div>
                    <div className="border-l border-slate-200 pl-2">
                      <span className="text-[10px] text-slate-400 block truncate">
                        {comp.varianceLabel}
                      </span>
                      <span
                        className={`font-mono font-bold ${
                          isResolved
                            ? 'text-emerald-700'
                            : alert.severity === 'Critical'
                            ? 'text-red-700'
                            : 'text-amber-700'
                        }`}
                      >
                        {comp.varianceValue}
                      </span>
                    </div>
                  </div>
                )}

                {/* WHERE IN THE DATASET IS THE PROBLEM */}
                <div className="mt-2.5 p-2.5 rounded-md bg-slate-50/90 border border-slate-200 text-[11px] space-y-1.5">
                  <div className="flex items-center justify-between gap-1">
                    <span className="text-[10px] font-bold uppercase tracking-wider text-slate-700 flex items-center gap-1">
                      <Database className="w-3 h-3 text-emerald-800" />
                      Where in Dataset is the Problem
                    </span>
                    {guide && (
                      <span className="text-[10px] font-mono text-slate-500">
                        {guide.affectedCollections.join(', ')}
                      </span>
                    )}
                  </div>

                  {guide ? (
                    <>
                      <p className="text-[11px] text-slate-700 leading-relaxed">
                        {guide.problemLocationSummary}
                      </p>
                      <div className="text-[10px] font-mono text-red-800 bg-red-50/80 border border-red-100 px-2 py-1 rounded">
                        <strong>Anomalous Fields:</strong> {guide.anomalousFieldSummary}
                      </div>
                    </>
                  ) : (
                    <p className="text-[11px] text-slate-700">
                      Primary Account: <strong>{alert.primary_account_id}</strong> ({alert.related_account_ids.length} connected accounts, {alert.related_transaction_ids.length} transactions).
                    </p>
                  )}

                  {/* Clickable Entity & Transaction Record Pills */}
                  <div className="flex flex-wrap items-center gap-1 pt-1">
                    <span className="text-[10px] text-slate-400 mr-0.5">Accounts:</span>
                    {alert.related_account_ids.slice(0, 5).map((accId) => (
                      <button
                        key={accId}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectAccount(accId);
                        }}
                        className={`px-1.5 py-0.5 text-[10px] font-mono rounded border transition-colors inline-flex items-center gap-0.5 ${
                          accId === alert.primary_account_id
                            ? 'bg-red-50 text-red-800 border-red-200 font-bold hover:bg-red-100'
                            : 'bg-white text-slate-700 border-slate-200 hover:bg-slate-100'
                        }`}
                        title={`Open Account Investigation for ${accId}`}
                      >
                        {accId}
                        <ArrowUpRight className="w-2.5 h-2.5" />
                      </button>
                    ))}
                    {alert.related_account_ids.length > 5 && (
                      <span className="text-[10px] font-mono text-slate-500">
                        +{alert.related_account_ids.length - 5} more
                      </span>
                    )}

                    {alert.merchant_id && (
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-blue-50 text-blue-900 border border-blue-200">
                        {alert.merchant_id}
                      </span>
                    )}
                    {alert.device_id && (
                      <span className="px-1.5 py-0.5 text-[10px] font-mono font-bold rounded bg-purple-50 text-purple-900 border border-purple-200">
                        {alert.device_id}
                      </span>
                    )}
                  </div>

                  {/* Sample Flagged Transaction IDs */}
                  <div className="flex flex-wrap items-center gap-1">
                    <span className="text-[10px] text-slate-400 mr-0.5">Flagged Txns:</span>
                    {alert.related_transaction_ids.slice(0, 4).map((txId) => (
                      <button
                        key={txId}
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onInspectTransaction(txId);
                        }}
                        className="px-1.5 py-0.5 text-[10px] font-mono rounded bg-white hover:bg-slate-100 text-slate-700 border border-slate-200"
                        title={`Inspect transaction ${txId}`}
                      >
                        {txId}
                      </button>
                    ))}
                    {alert.related_transaction_ids.length > 4 && (
                      <span className="text-[10px] font-mono text-slate-500">
                        +{alert.related_transaction_ids.length - 4} txns
                      </span>
                    )}
                  </div>
                </div>

                {/* Action Bar: How to Correct It in Dataset / Evidence / Case */}
                <div className="mt-2.5 pt-2 border-t border-slate-100 flex items-center justify-between gap-1.5 flex-wrap">
                  <button
                    type="button"
                    onClick={(e) => toggleGuide(alert.alert_id, e)}
                    className={`inline-flex items-center gap-1 text-[11px] font-bold px-2.5 py-1 rounded border transition-colors ${
                      isGuideOpen
                        ? 'bg-emerald-900 text-white border-emerald-950'
                        : 'bg-emerald-50 text-emerald-900 border-emerald-200 hover:bg-emerald-100'
                    }`}
                  >
                    <Wrench className="w-3 h-3" />
                    {isGuideOpen ? 'Hide Fix Guide' : 'How to Correct in Dataset'}
                    {isGuideOpen ? (
                      <ChevronUp className="w-3 h-3" />
                    ) : (
                      <ChevronDown className="w-3 h-3" />
                    )}
                  </button>

                  <div className="flex items-center gap-1">
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        onInspectAlertEvidence(alert);
                      }}
                      className="px-2 py-1 rounded text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1"
                    >
                      <Eye className="w-3 h-3" /> Evidence
                    </button>

                    {onCreateCaseFromAlert && !isResolved && (
                      <button
                        type="button"
                        onClick={(e) => {
                          e.stopPropagation();
                          onCreateCaseFromAlert(alert);
                        }}
                        className="px-2 py-1 rounded text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-700 inline-flex items-center gap-1"
                        title="Create formal investigation case"
                      >
                        <Briefcase className="w-3 h-3" /> Case
                      </button>
                    )}
                  </div>
                </div>

                {/* Expandable Dataset Correction & Remediation Guide (Like Older Version) */}
                {isGuideOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-2.5 p-3 rounded-md bg-slate-900 text-white space-y-2.5 text-xs"
                  >
                    <div className="flex items-start justify-between gap-2 border-b border-slate-800 pb-2">
                      <div>
                        <div className="text-[10px] font-mono uppercase tracking-wider text-emerald-400 font-bold flex items-center gap-1">
                          <GitCompare className="w-3 h-3" />
                          {guide?.autoCorrectionLabel || 'Dataset Correction & Remediation Workflow'}
                        </div>
                        <p className="text-[11px] text-slate-300 mt-0.5 leading-relaxed">
                          {guide?.autoCorrectionDescription ||
                            `Reverse the ${alert.related_transaction_ids.length} anomalous transactions and place ${alert.primary_account_id} under Enhanced Due Diligence.`}
                        </p>
                      </div>
                    </div>

                    {/* Interactive Checklist Steps */}
                    {guide && guide.steps.length > 0 && (
                      <div className="space-y-1.5">
                        <div className="text-[10px] font-semibold uppercase tracking-wider text-slate-400">
                          Recommended Correction Steps (Click to check off):
                        </div>
                        {guide.steps.map((stepText, idx) => {
                          const stepKey = `${alert.alert_id}-step-${idx}`;
                          const isChecked = Boolean(checkedSteps[stepKey]);
                          return (
                            <div
                              key={stepKey}
                              onClick={(e) => toggleStep(stepKey, e)}
                              className={`p-2 rounded border text-[11px] flex items-start gap-2 cursor-pointer transition-colors ${
                                isChecked
                                  ? 'bg-emerald-950/80 border-emerald-700/70 text-emerald-200 line-through'
                                  : 'bg-slate-800/90 border-slate-700 text-slate-200 hover:border-slate-600'
                              }`}
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}}
                                className="mt-0.5 rounded border-slate-600 text-emerald-500 focus:ring-0"
                              />
                              <span className="leading-relaxed">
                                <strong className="text-emerald-400 mr-1">Step {idx + 1}:</strong>
                                {stepText}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                    )}

                    {/* Analyst Note Input & 1-Click Apply Dataset Fix */}
                    {!isResolved ? (
                      <div className="space-y-2 pt-1">
                        <input
                          type="text"
                          value={resolutionNotes[alert.alert_id] || ''}
                          onChange={(e) =>
                            setResolutionNotes((prev) => ({
                              ...prev,
                              [alert.alert_id]: e.target.value,
                            }))
                          }
                          placeholder="Optional analyst note (e.g., Reversed pass-through legs & restricted mule account)..."
                          className="w-full px-2.5 py-1.5 text-[11px] bg-slate-800 border border-slate-700 rounded text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
                        />
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={isRemediating}
                            onClick={(e) => handleApplyDatasetFix(alert, e)}
                            className="flex-1 py-2 px-3 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-[11px] inline-flex items-center justify-center gap-1.5 shadow-xs transition-colors disabled:opacity-50"
                          >
                            {isRemediating ? (
                              <>
                                <RotateCcw className="w-3.5 h-3.5 animate-spin" />
                                Correcting Dataset & Rebuilding Graph...
                              </>
                            ) : (
                              <>
                                <CheckCircle2 className="w-3.5 h-3.5" />
                                Apply Fix in Dataset & Clear Problem
                              </>
                            )}
                          </button>
                          <button
                            type="button"
                            onClick={() => onUpdateAlertStatus(alert.alert_id, 'RESOLVED')}
                            className="py-2 px-2.5 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 font-semibold text-[11px]"
                            title="Mark cleared without mutating ledger records"
                          >
                            Mark Reviewed
                          </button>
                        </div>
                      </div>
                    ) : (
                      <div className="flex items-center justify-between pt-1">
                        <span className="text-[11px] text-emerald-400 font-semibold flex items-center gap-1">
                          <CheckCircle2 className="w-3.5 h-3.5" /> Problem fixed in branch dataset
                        </span>
                        <button
                          type="button"
                          onClick={() => onUpdateAlertStatus(alert.alert_id, 'OPEN')}
                          className="px-2.5 py-1 rounded bg-slate-800 hover:bg-slate-700 text-slate-200 border border-slate-700 text-[11px] font-semibold inline-flex items-center gap-1"
                        >
                          <RotateCcw className="w-3 h-3" /> Reopen Status
                        </button>
                      </div>
                    )}
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </div>
  );
}
