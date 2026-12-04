import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronRight,
  Clock,
  ExternalLink,
  FileCheck2,
  GitBranch,
  ListChecks,
  Network,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  XCircle,
} from 'lucide-react';
import { MultiAgentRunResult, RecommendationPriority } from '../../types/multiAgent';

interface MultiAgentRunViewProps {
  run: MultiAgentRunResult;
  onOpenDocument: (docId: string) => void;
  onHighlightGraph: (nodeIds: string[], edgeIds: string[], reasonLabel: string, useTransactionGraph?: boolean) => void;
}

type InspectorTab =
  | 'overview'
  | 'agent1'
  | 'agent2'
  | 'agent3'
  | 'agent4'
  | 'agent5'
  | 'trace';

function priorityColor(priority: RecommendationPriority): string {
  switch (priority) {
    case 'Critical':
      return 'text-[#DC4545]';
    case 'High':
      return 'text-[#D99124]';
    case 'Medium':
      return 'text-[#176B45]';
    default:
      return 'text-[#64746B]';
  }
}

export function MultiAgentRunView({
  run,
  onOpenDocument,
  onHighlightGraph,
}: MultiAgentRunViewProps) {
  const [activeTab, setActiveTab] = useState<InspectorTab>('overview');

  const a1 = run.agents.evidenceGraphAnalyst;
  const a2 = run.agents.intelligenceAnalyst;
  const a3 = run.agents.investigationReasoner;
  const a4 = run.agents.verificationValidator;
  const a5 = run.agents.recommendationStrategist;

  const tabs: Array<{ id: InspectorTab; label: string; metric?: string }> = [
    { id: 'overview', label: 'Validated Brief' },
    { id: 'agent1', label: '1. Graph Analyst', metric: `${a1.relevantNodes.length}n/${a1.relevantRelationships.length}e` },
    { id: 'agent2', label: '2. Intelligence', metric: `${a2.identifiedPatterns.length} pat` },
    { id: 'agent3', label: '3. Reasoning', metric: `${a3.supportingGraphPaths.length} paths` },
    {
      id: 'agent4',
      label: '4. Verification Gate',
      metric: `${a4.verifiedObservations.length}✓/${a4.rejectedClaims.length}✕`,
    },
    { id: 'agent5', label: '5. Recommendations', metric: `${a5.recommendations.length}` },
    { id: 'trace', label: 'Execution Log', metric: `${run.executionHistory.length}` },
  ];

  return (
    <article className="bg-white border border-[#DCE7DF] rounded-xl overflow-hidden">
      {/* Header Bar */}
      <div className="px-5 py-4 border-b border-[#DCE7DF] bg-[#F7FAF8] flex flex-wrap items-start justify-between gap-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono-num text-[#64746B]">
            <span className="font-semibold text-[#176B45]">{run.runId}</span>
            <span>·</span>
            <span>5-Agent Orchestrated Pipeline</span>
            <span>·</span>
            <span>
              {run.orchestratorIterations} pass{run.orchestratorIterations > 1 ? 'es' : ''}
            </span>
            <span>·</span>
            <span>{(run.totalDurationMs / 1000).toFixed(1)}s</span>
            {run.persistedInFirestore && (
              <>
                <span>·</span>
                <span className="text-[#104B32] font-semibold">Saved to Firestore</span>
              </>
            )}
          </div>
          <h3 className="font-display font-bold text-base text-[#17231E] mt-1">{run.query}</h3>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-[#64746B]">Signal Level</div>
            <div
              className={`text-xs font-bold uppercase ${
                run.riskLevel === 'high'
                  ? 'text-[#DC4545]'
                  : run.riskLevel === 'elevated'
                    ? 'text-[#D99124]'
                    : 'text-[#248451]'
              }`}
            >
              {run.riskLevel}
            </div>
          </div>

          <div className="h-7 w-px bg-[#DCE7DF]" />

          <div className="text-right">
            <div className="text-[10px] uppercase tracking-wider text-[#64746B]">Validation Gate</div>
            <div
              className={`text-xs font-bold inline-flex items-center gap-1 ${
                run.validationGatePassed ? 'text-[#248451]' : 'text-[#D99124]'
              }`}
            >
              {run.validationGatePassed ? (
                <ShieldCheck className="w-3.5 h-3.5" />
              ) : (
                <ShieldAlert className="w-3.5 h-3.5" />
              )}
              <span>{a4.evidenceValidationStatus.replace(/_/g, ' ')}</span>
            </div>
          </div>

          {run.highlightedNodeIds.length > 0 && (
            <button
              type="button"
              onClick={() =>
                onHighlightGraph(
                  run.highlightedNodeIds,
                  run.highlightedEdgeIds,
                  `Multi-Agent Focus: ${run.query}`,
                  a3.supportingGraphPaths.some((p) => p.pathType === 'circular_loop')
                )
              }
              className="px-3 py-1.5 rounded-lg border border-[#176B45]/40 bg-white hover:bg-[#F0F5F1] text-xs font-semibold text-[#176B45] inline-flex items-center gap-1.5 transition-colors"
            >
              <Network className="w-3.5 h-3.5" />
              <span>Highlight Graph Path</span>
            </button>
          )}
        </div>
      </div>

      {/* Privacy & Data Minimisation Enforcement Strip */}
      {run.privacyGuard && (
        <div className="px-5 py-2 border-b border-[#DCE7DF] bg-[#F0F5F1] flex flex-wrap items-center justify-between gap-2 text-[11px] text-[#104B32]">
          <div className="flex items-center gap-1.5 font-medium">
            <ShieldCheck className="w-3.5 h-3.5 text-[#176B45] shrink-0" />
            <span>
              Privacy Layer Active: Authorized business evidence only · Personal identifiers minimized ({run.privacyGuard.piiPatternsMinimized} masked)
            </span>
          </div>
          <div className="font-mono-num text-[#64746B]">
            Restricted / excluded sources: {run.privacyGuard.restrictedRecordsExcluded} · WhatsApp blocked
          </div>
        </div>
      )}

      {/* 5-Agent Pipeline Metric Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-5 divide-y sm:divide-y-0 sm:divide-x divide-[#DCE7DF] border-b border-[#DCE7DF] bg-[#FAFDFB] text-xs">
        <div className="p-3">
          <div className="text-[11px] text-[#64746B]">1. Graph Analyst</div>
          <div className="font-mono-num font-bold text-[#17231E] mt-0.5">
            {a1.relevantNodes.length} nodes · {a1.relevantRelationships.length} edges
          </div>
          <div className="text-[11px] text-[#64746B] mt-0.5">
            {a1.evidenceSourceIds.documentIds.length} source docs
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-[#64746B]">2. Intelligence</div>
          <div className="font-mono-num font-bold text-[#17231E] mt-0.5">
            {a2.identifiedPatterns.length} patterns · {a2.analyticalObservations.length} obs
          </div>
          <div className="text-[11px] text-[#64746B] mt-0.5">
            Support: {a2.confidenceLevels.adequacyOfSupport}
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-[#64746B]">3. Reasoning</div>
          <div className="font-mono-num font-bold text-[#17231E] mt-0.5">
            {a3.supportingGraphPaths.length} paths · {a3.reasoningChain.length} steps
          </div>
          <div className="text-[11px] text-[#64746B] mt-0.5">
            {a3.identifiedRisks.length} signal risk(s)
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-[#64746B]">4. Verification Gate</div>
          <div className="font-mono-num font-bold text-[#17231E] mt-0.5">
            <span className="text-[#248451]">{a4.verifiedObservations.length} verified</span>
            {' · '}
            <span className={a4.rejectedClaims.length > 0 ? 'text-[#DC4545]' : 'text-[#64746B]'}>
              {a4.rejectedClaims.length} rejected
            </span>
          </div>
          <div className="text-[11px] text-[#64746B] mt-0.5">
            Calibrated conf: {a4.confidenceAssessment.postValidationAvgPct}%
          </div>
        </div>
        <div className="p-3">
          <div className="text-[11px] text-[#64746B]">5. Recommendations</div>
          <div className="font-mono-num font-bold text-[#17231E] mt-0.5">
            {a5.recommendations.length} action(s)
          </div>
          <div className="text-[11px] text-[#64746B] mt-0.5">
            {a5.recommendations.filter((r) => r.priority === 'Critical').length} Critical ·{' '}
            {a5.recommendations.filter((r) => r.priority === 'High').length} High
          </div>
        </div>
      </div>

      {/* Inspector Tabs */}
      <div className="px-4 pt-2.5 border-b border-[#DCE7DF] bg-white flex flex-wrap items-center gap-1">
        {tabs.map((tab) => {
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setActiveTab(tab.id)}
              className={`px-3 py-2 text-xs font-medium border-b-2 transition-colors inline-flex items-center gap-1.5 ${
                active
                  ? 'border-[#176B45] text-[#104B32] font-semibold'
                  : 'border-transparent text-[#64746B] hover:text-[#17231E]'
              }`}
            >
              <span>{tab.label}</span>
              {tab.metric && (
                <span className="font-mono-num text-[10px] text-[#64746B]">{tab.metric}</span>
              )}
            </button>
          );
        })}
      </div>

      {/* Active Tab Content */}
      <div className="p-5 space-y-5">
        {/* TAB 0: VALIDATED EXECUTIVE BRIEF */}
        {activeTab === 'overview' && (
          <div className="space-y-5">
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#104B32] flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#176B45]" />
                <span>Orchestrated Evidence Synthesis</span>
              </div>
              <p className="text-sm text-[#17231E] leading-relaxed">{run.finalSummary}</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Verified Observations from Agent 4 */}
              <div className="border border-[#DCE7DF] rounded-lg p-4 bg-[#FAFDFB] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[#104B32] flex items-center gap-1.5">
                    <CheckCircle2 className="w-4 h-4 text-[#248451]" />
                    <span>Agent 4 Verified Claims ({a4.verifiedObservations.length})</span>
                  </div>
                  <span className="font-mono-num text-[11px] text-[#64746B]">
                    Avg {a4.confidenceAssessment.postValidationAvgPct}%
                  </span>
                </div>
                <div className="space-y-2">
                  {a4.verifiedObservations.slice(0, 5).map((obs) => (
                    <div
                      key={obs.claimId}
                      className="p-2.5 rounded-md bg-white border border-[#DCE7DF] text-xs space-y-1"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <span className="text-[#17231E] leading-snug">{obs.claim}</span>
                        <span className="font-mono-num font-semibold text-[#248451] shrink-0">
                          {obs.validatedConfidencePct}%
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-1.5 text-[11px] font-mono-num text-[#64746B]">
                        <span>{obs.provenanceCheck === 'passed_multi_source' ? 'Multi-source' : 'Single-source'}</span>
                        <span>·</span>
                        {obs.verifiedSourceIds.map((id) =>
                          id.startsWith('DOC') ? (
                            <button
                              key={id}
                              type="button"
                              onClick={() => onOpenDocument(id)}
                              className="text-[#176B45] font-semibold hover:underline"
                            >
                              {id}
                            </button>
                          ) : (
                            <span key={id} className="text-[#17231E]">
                              {id}
                            </span>
                          )
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              </div>

              {/* Prioritized Recommendations from Agent 5 */}
              <div className="border border-[#DCE7DF] rounded-lg p-4 bg-[#FAFDFB] space-y-2.5">
                <div className="flex items-center justify-between">
                  <div className="text-xs font-semibold text-[#17231E] flex items-center gap-1.5">
                    <ListChecks className="w-4 h-4 text-[#176B45]" />
                    <span>Agent 5 Priority Actions ({a5.recommendations.length})</span>
                  </div>
                  <button
                    type="button"
                    onClick={() => setActiveTab('agent5')}
                    className="text-[11px] font-semibold text-[#176B45] hover:underline"
                  >
                    View all details
                  </button>
                </div>
                <div className="space-y-2">
                  {a5.recommendations.slice(0, 4).map((rec) => (
                    <div
                      key={rec.recommendationId}
                      className="p-2.5 rounded-md bg-white border border-[#DCE7DF] text-xs space-y-1"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#17231E]">{rec.detectedIssue}</span>
                        <span className={`font-mono-num font-bold text-[11px] shrink-0 ${priorityColor(rec.priority)}`}>
                          {rec.priority}
                        </span>
                      </div>
                      <p className="text-[#64746B] leading-snug">{rec.recommendedAction}</p>
                      <div className="text-[11px] text-[#104B32] font-medium">
                        Required: {rec.requiredDocumentation.join('; ')}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Rejected Claims Callout if Agent 4 blocked anything */}
            {a4.rejectedClaims.length > 0 && (
              <div className="p-3.5 rounded-lg bg-[#FEF2F2]/60 border border-[#DC4545]/30 space-y-1.5">
                <div className="text-xs font-semibold text-[#DC4545] flex items-center gap-1.5">
                  <XCircle className="w-4 h-4" />
                  <span>
                    Verification Gate Blocked {a4.rejectedClaims.length} Unsupported / Uncalibrated Claim(s)
                  </span>
                </div>
                {a4.rejectedClaims.map((rej) => (
                  <div key={rej.claimId} className="text-xs text-[#17231E]">
                    <span className="font-mono-num font-semibold text-[#DC4545]">{rej.claimId}</span>:{' '}
                    {rej.rejectionReason}
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 1: AGENT 1 — EVIDENCE GRAPH ANALYST */}
        {activeTab === 'agent1' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-lg bg-[#FAFDFB] border border-[#DCE7DF] text-xs space-y-1">
              <div className="font-semibold text-[#104B32]">
                Evidence Summary (Hop Depth: {a1.traversalHopDepth})
              </div>
              <p className="text-[#17231E] leading-relaxed">{a1.evidenceSummary}</p>
              <p className="text-[#64746B]">{a1.confidenceAndVerification.summary}</p>
            </div>

            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              {/* Relevant Graph Nodes */}
              <div className="border border-[#DCE7DF] rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F7FAF8] border-b border-[#DCE7DF] text-xs font-semibold text-[#17231E]">
                  Traversed Graph Nodes ({a1.relevantNodes.length})
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-[#DCE7DF] text-xs">
                  {a1.relevantNodes.map((n) => (
                    <div key={n.nodeId} className="px-3.5 py-2 flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="font-medium text-[#17231E] truncate">
                          {n.label}{' '}
                          <span className="font-mono-num text-[11px] text-[#64746B]">({n.nodeId})</span>
                        </div>
                        <div className="text-[11px] text-[#64746B]">
                          {n.nodeType} · deg(in:{n.inDegree}, out:{n.outDegree}) · centrality {n.degreeCentrality}
                        </div>
                      </div>
                      <span className="font-mono-num text-[10px] font-semibold text-[#104B32] shrink-0">
                        {n.verificationStatus}
                      </span>
                    </div>
                  ))}
                </div>
              </div>

              {/* Relevant Relationships */}
              <div className="border border-[#DCE7DF] rounded-lg overflow-hidden">
                <div className="px-3.5 py-2 bg-[#F7FAF8] border-b border-[#DCE7DF] text-xs font-semibold text-[#17231E]">
                  Traversed Relationships ({a1.relevantRelationships.length})
                </div>
                <div className="max-h-64 overflow-y-auto divide-y divide-[#DCE7DF] text-xs">
                  {a1.relevantRelationships.map((e) => (
                    <div key={e.edgeId} className="px-3.5 py-2 space-y-0.5">
                      <div className="flex items-center justify-between gap-2 font-mono-num text-[11px]">
                        <span className="font-semibold text-[#17231E]">
                          {e.source} —[{e.relationship}]→ {e.target}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenDocument(e.sourceDocumentId)}
                          className="text-[#176B45] font-semibold hover:underline"
                        >
                          {e.sourceDocumentId}
                        </button>
                      </div>
                      <div className="text-[11px] text-[#64746B]">{e.description}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>

            {/* Missing Evidence & Contradictions */}
            <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
              <div className="border border-[#DCE7DF] rounded-lg p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[#17231E]">
                  Missing / Unreadable Evidence ({a1.missingEvidence.length})
                </div>
                {a1.missingEvidence.length === 0 ? (
                  <p className="text-xs text-[#64746B]">No missing completeness checks in traversed scope.</p>
                ) : (
                  <ul className="space-y-1.5 text-xs">
                    {a1.missingEvidence.map((m, idx) => (
                      <li key={idx} className="text-[#64746B]">
                        <span className="font-semibold text-[#D99124]">[{m.severity}]</span>{' '}
                        <span className="text-[#17231E] font-medium">{m.item}:</span> {m.detail}
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="border border-[#DCE7DF] rounded-lg p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[#17231E]">
                  Contradictions & Duplicate Signals ({a1.contradictions.length + a1.duplicateSources.length})
                </div>
                <ul className="space-y-1.5 text-xs">
                  {a1.contradictions.map((c) => (
                    <li key={c.id} className="text-[#64746B]">
                      <span className="font-semibold text-[#DC4545]">{c.title}</span> ({c.sourceDocumentIds.join(', ')}):{' '}
                      {c.detail}
                    </li>
                  ))}
                  {a1.duplicateSources.map((d, i) => (
                    <li key={i} className="text-[#64746B]">
                      <span className="font-semibold text-[#D99124]">Overlap ({d.documentIds.join(', ')}):</span>{' '}
                      {d.description}
                    </li>
                  ))}
                </ul>
              </div>
            </div>
          </div>
        )}

        {/* TAB 2: AGENT 2 — INTELLIGENCE ANALYSIS AGENT */}
        {activeTab === 'agent2' && (
          <div className="space-y-4">
            <div className="p-3.5 rounded-lg bg-[#FAFDFB] border border-[#DCE7DF] flex flex-wrap items-center justify-between gap-2 text-xs">
              <div>
                <span className="font-semibold text-[#104B32]">Support Adequacy: </span>
                <span className="uppercase font-mono-num font-bold text-[#17231E]">
                  {a2.confidenceLevels.adequacyOfSupport}
                </span>
                <span className="text-[#64746B] ml-2">{a2.confidenceLevels.rationale}</span>
              </div>
              <span className="font-mono-num font-bold text-[#176B45]">
                Overall Confidence: {a2.confidenceLevels.overallConfidencePct}%
              </span>
            </div>

            {/* Identified Patterns */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#17231E]">
                Cross-Source Patterns ({a2.identifiedPatterns.length})
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {a2.identifiedPatterns.map((p) => (
                  <div key={p.patternId} className="p-3 rounded-lg border border-[#DCE7DF] bg-white text-xs space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-semibold text-[#17231E]">{p.title}</span>
                      <span className="font-mono-num text-[11px] text-[#176B45] font-semibold">
                        {p.confidencePct}%
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64746B] font-mono-num">
                      {p.category} · Sources: {p.supportingEvidenceIds.join(', ')}
                    </div>
                    <p className="text-[#17231E] leading-relaxed">{p.description}</p>
                  </div>
                ))}
              </div>
            </div>

            {/* Facts vs Inferences vs Assumptions Table */}
            <div className="border border-[#DCE7DF] rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-[#F7FAF8] border-b border-[#DCE7DF] text-xs font-semibold text-[#17231E]">
                Classified Analytical Observations ({a2.analyticalObservations.length})
              </div>
              <div className="divide-y divide-[#DCE7DF] text-xs">
                {a2.analyticalObservations.map((obs) => (
                  <div key={obs.observationId} className="p-3 flex flex-wrap items-start justify-between gap-3">
                    <div className="space-y-1 flex-1 min-w-[240px]">
                      <div className="flex items-center gap-2 font-mono-num text-[11px]">
                        <span className="font-semibold text-[#176B45]">{obs.observationId}</span>
                        <span
                          className={`font-semibold uppercase ${
                            obs.classification === 'verified_fact'
                              ? 'text-[#248451]'
                              : obs.classification === 'supported_inference'
                                ? 'text-[#176B45]'
                                : 'text-[#D99124]'
                          }`}
                        >
                          {obs.classification.replace(/_/g, ' ')}
                        </span>
                      </div>
                      <p className="text-[#17231E]">{obs.claim}</p>
                      <div className="text-[11px] font-mono-num text-[#64746B]">
                        Supporting: {obs.supportingEvidenceIds.join(', ') || 'None'}
                        {obs.conflictingEvidenceIds.length > 0 &&
                          ` · Conflicting: ${obs.conflictingEvidenceIds.join(', ')}`}
                      </div>
                    </div>
                    <span className="font-mono-num font-bold text-[#17231E] shrink-0">
                      {obs.confidencePct}%
                    </span>
                  </div>
                ))}
              </div>
            </div>

            {/* Unresolved Questions */}
            {a2.unresolvedQuestions.length > 0 && (
              <div className="border border-[#DCE7DF] rounded-lg p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[#17231E]">
                  Unresolved Analytical Questions ({a2.unresolvedQuestions.length})
                </div>
                <ul className="space-y-1.5 text-xs">
                  {a2.unresolvedQuestions.map((uq, i) => (
                    <li key={i} className="text-[#17231E]">
                      <span className="font-medium">{uq.question}</span>{' '}
                      <span className="text-[#64746B]">— {uq.missingSourceHint}</span>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}

        {/* TAB 3: AGENT 3 — INVESTIGATION & REASONING AGENT */}
        {activeTab === 'agent3' && (
          <div className="space-y-4">
            {/* Multi-Hop Supporting Graph Paths */}
            <div className="space-y-2">
              <div className="text-xs font-semibold text-[#17231E] flex items-center gap-1.5">
                <GitBranch className="w-3.5 h-3.5 text-[#176B45]" />
                <span>Verified Multi-Hop Graph Paths ({a3.supportingGraphPaths.length})</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {a3.supportingGraphPaths.map((p) => (
                  <div
                    key={p.pathId}
                    className="p-3 rounded-lg border border-[#DCE7DF] bg-[#FAFDFB] text-xs space-y-2"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <div className="font-mono-num text-[10px] font-semibold text-[#176B45] uppercase">
                          {p.pathId} · {p.pathType.replace(/_/g, ' ')} · {p.hopCount} hop(s)
                        </div>
                        <div className="font-semibold text-[#17231E] mt-0.5">{p.label}</div>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          onHighlightGraph(
                            p.nodeIds,
                            p.edgeIds,
                            p.label,
                            p.pathType === 'circular_loop' || p.pathType === 'transaction_flow'
                          )
                        }
                        className="px-2 py-1 rounded border border-[#DCE7DF] bg-white hover:border-[#176B45] text-[11px] font-semibold text-[#176B45] shrink-0"
                      >
                        Inspect Path
                      </button>
                    </div>
                    <div className="text-[11px] font-mono-num text-[#64746B]">
                      Docs: {p.sourceDocumentIds.join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Step-by-Step Reasoning Chain */}
            <div className="border border-[#DCE7DF] rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-[#F7FAF8] border-b border-[#DCE7DF] text-xs font-semibold text-[#17231E]">
                Explainable Reasoning Chain ({a3.reasoningChain.length} steps)
              </div>
              <div className="divide-y divide-[#DCE7DF] text-xs">
                {a3.reasoningChain.map((step) => (
                  <div key={step.stepNumber} className="p-3 space-y-1">
                    <div className="flex items-center gap-2 font-mono-num text-[11px]">
                      <span className="font-bold text-[#176B45]">Step {step.stepNumber}</span>
                      <ChevronRight className="w-3 h-3 text-[#64746B]" />
                      <span className="text-[#104B32] font-semibold">{step.graphHopOrRule}</span>
                    </div>
                    <div className="text-[#64746B]">
                      <strong className="text-[#17231E]">Premise:</strong> {step.premise}
                    </div>
                    <div className="text-[#17231E]">
                      <strong>Deduction:</strong> {step.deduction}
                    </div>
                    <div className="text-[11px] font-mono-num text-[#64746B]">
                      Evidence IDs: {step.evidenceIds.join(', ')}
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Risks & Unresolved Investigation Areas */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="border border-[#DCE7DF] rounded-lg p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[#17231E]">
                  Identified Risk Signals ({a3.identifiedRisks.length})
                </div>
                {a3.identifiedRisks.map((r, i) => (
                  <div key={i} className="text-xs space-y-0.5 pb-2 border-b last:border-b-0 border-[#DCE7DF]">
                    <div className="font-semibold text-[#17231E]">
                      <span className={r.severity === 'Critical' ? 'text-[#DC4545]' : 'text-[#D99124]'}>
                        [{r.severity}]
                      </span>{' '}
                      {r.risk}
                    </div>
                    <div className="text-[11px] text-[#64746B]">{r.signalNote}</div>
                  </div>
                ))}
              </div>

              <div className="border border-[#DCE7DF] rounded-lg p-3.5 space-y-2">
                <div className="text-xs font-semibold text-[#17231E]">
                  Unresolved Investigation Areas ({a3.unresolvedInvestigationAreas.length})
                </div>
                {a3.unresolvedInvestigationAreas.map((u, i) => (
                  <div key={i} className="text-xs space-y-0.5 pb-2 border-b last:border-b-0 border-[#DCE7DF]">
                    <div className="font-semibold text-[#17231E]">{u.area}</div>
                    <div className="text-[11px] text-[#64746B]">{u.reason}</div>
                    <div className="text-[11px] text-[#104B32] font-medium">Next: {u.requiredFollowUp}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* TAB 4: AGENT 4 — VERIFICATION & VALIDATION GATE */}
        {activeTab === 'agent4' && (
          <div className="space-y-4">
            {/* Provenance Audit Bar */}
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 text-xs">
              <div className="p-3 rounded-lg border border-[#DCE7DF] bg-[#FAFDFB]">
                <div className="text-[11px] text-[#64746B]">Citations Audited</div>
                <div className="font-mono-num text-lg font-bold text-[#17231E]">
                  {a4.provenanceAudit.validIdsCount} / {a4.provenanceAudit.totalCitedIds}
                </div>
                <div className="text-[11px] text-[#248451]">Valid EvidenceOS IDs</div>
              </div>
              <div className="p-3 rounded-lg border border-[#DCE7DF] bg-[#FAFDFB]">
                <div className="text-[11px] text-[#64746B]">Hallucination Guards</div>
                <div className="font-mono-num text-lg font-bold text-[#17231E]">
                  {a4.provenanceAudit.hallucinationGuardsTriggered}
                </div>
                <div className="text-[11px] text-[#64746B]">
                  {a4.provenanceAudit.invalidIdsStripped.length} invalid IDs stripped
                </div>
              </div>
              <div className="p-3 rounded-lg border border-[#DCE7DF] bg-[#FAFDFB]">
                <div className="text-[11px] text-[#64746B]">Confidence Calibration</div>
                <div className="font-mono-num text-lg font-bold text-[#17231E]">
                  {a4.confidenceAssessment.preValidationAvgPct}% →{' '}
                  <span className="text-[#176B45]">{a4.confidenceAssessment.postValidationAvgPct}%</span>
                </div>
                <div className="text-[11px] text-[#64746B]">Pre vs Post Validation</div>
              </div>
              <div className="p-3 rounded-lg border border-[#DCE7DF] bg-[#FAFDFB]">
                <div className="text-[11px] text-[#64746B]">Validation Status</div>
                <div className="font-mono-num text-sm font-bold text-[#104B32] mt-1">
                  {a4.evidenceValidationStatus.replace(/_/g, ' ')}
                </div>
              </div>
            </div>

            <p className="text-xs text-[#64746B] bg-[#F7FAF8] p-3 rounded-lg border border-[#DCE7DF]">
              {a4.confidenceAssessment.calibrationNotes}
            </p>

            {/* Verified Observations */}
            <div className="border border-[#DCE7DF] rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-[#F7FAF8] border-b border-[#DCE7DF] text-xs font-semibold text-[#104B32] flex items-center gap-1.5">
                <FileCheck2 className="w-3.5 h-3.5 text-[#248451]" />
                <span>Verified Observations ({a4.verifiedObservations.length})</span>
              </div>
              <div className="divide-y divide-[#DCE7DF] text-xs">
                {a4.verifiedObservations.map((v) => (
                  <div key={v.claimId} className="p-3 space-y-1">
                    <div className="flex items-start justify-between gap-2">
                      <span className="font-medium text-[#17231E]">{v.claim}</span>
                      <span className="font-mono-num font-bold text-[#248451] shrink-0">
                        {v.validatedConfidencePct}%
                      </span>
                    </div>
                    <div className="text-[11px] text-[#64746B]">{v.verificationNotes}</div>
                  </div>
                ))}
              </div>
            </div>

            {/* Rejected Claims */}
            <div className="border border-[#DCE7DF] rounded-lg overflow-hidden">
              <div className="px-3.5 py-2 bg-[#F7FAF8] border-b border-[#DCE7DF] text-xs font-semibold text-[#17231E] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 text-[#DC4545]" />
                <span>Rejected / Blocked Claims ({a4.rejectedClaims.length})</span>
              </div>
              {a4.rejectedClaims.length === 0 ? (
                <div className="p-3.5 text-xs text-[#248451]">
                  All claims passed deterministic provenance verification with valid EvidenceOS source IDs.
                </div>
              ) : (
                <div className="divide-y divide-[#DCE7DF] text-xs">
                  {a4.rejectedClaims.map((rej) => (
                    <div key={rej.claimId} className="p-3 bg-[#FEF2F2]/40 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-mono-num font-semibold text-[#DC4545]">
                          {rej.claimId} · {rej.detectedIssue.replace(/_/g, ' ')}
                        </span>
                        {rej.missingOrInvalidIds.length > 0 && (
                          <span className="font-mono-num text-[11px] text-[#DC4545]">
                            Invalid: {rej.missingOrInvalidIds.join(', ')}
                          </span>
                        )}
                      </div>
                      <div className="text-[#17231E]">{rej.originalClaim}</div>
                      <div className="text-[11px] text-[#64746B]">{rej.rejectionReason}</div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 5: AGENT 5 — INTELLIGENCE RECOMMENDATIONS */}
        {activeTab === 'agent5' && (
          <div className="space-y-4">
            <p className="text-xs text-[#17231E] bg-[#FAFDFB] p-3.5 rounded-lg border border-[#DCE7DF]">
              {a5.executiveActionSummary}
            </p>

            <div className="space-y-3">
              {a5.recommendations.map((rec) => (
                <div
                  key={rec.recommendationId}
                  className="border border-[#DCE7DF] rounded-lg p-4 bg-white space-y-2.5 text-xs"
                >
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <span className="font-mono-num text-[11px] text-[#64746B] mr-2">
                        {rec.recommendationId}
                      </span>
                      <span className="font-display font-bold text-sm text-[#17231E]">
                        {rec.detectedIssue}
                      </span>
                    </div>
                    <span className={`font-mono-num font-bold uppercase ${priorityColor(rec.priority)}`}>
                      Priority: {rec.priority}
                    </span>
                  </div>

                  <p className="text-[#64746B] leading-relaxed">{rec.explanation}</p>

                  <div className="p-3 rounded-md bg-[#F0F5F1] border border-[#DCE7DF] text-[#104B32] font-medium">
                    Recommended Action: {rec.recommendedAction}
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-1">
                    <div>
                      <div className="text-[11px] font-semibold text-[#17231E]">
                        Required Documentation
                      </div>
                      <ul className="mt-1 space-y-1 text-[#64746B]">
                        {rec.requiredDocumentation.map((docReq, idx) => (
                          <li key={idx}>• {docReq}</li>
                        ))}
                      </ul>
                    </div>
                    <div>
                      <div className="text-[11px] font-semibold text-[#17231E]">
                        Resolution Criteria
                      </div>
                      <p className="mt-1 text-[#64746B]">{rec.resolutionCriteria}</p>
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#DCE7DF] flex flex-wrap items-center justify-between gap-2 text-[11px]">
                    <div className="flex flex-wrap items-center gap-2 font-mono-num">
                      <span className="text-[#64746B]">Supporting Evidence:</span>
                      {rec.supportingEvidence.map((id) =>
                        id.startsWith('DOC') ? (
                          <button
                            key={id}
                            type="button"
                            onClick={() => onOpenDocument(id)}
                            className="text-[#176B45] font-semibold hover:underline inline-flex items-center gap-0.5"
                          >
                            {id}
                            <ExternalLink className="w-3 h-3" />
                          </button>
                        ) : (
                          <span key={id} className="text-[#17231E] font-semibold">
                            {id}
                          </span>
                        )
                      )}
                    </div>
                    {rec.targetNodeIds.length > 0 && (
                      <button
                        type="button"
                        onClick={() =>
                          onHighlightGraph(rec.targetNodeIds, [], `Recommendation: ${rec.detectedIssue}`, false)
                        }
                        className="text-[#176B45] font-semibold hover:underline inline-flex items-center gap-1"
                      >
                        <Network className="w-3 h-3" />
                        <span>View Target Entities on Graph</span>
                      </button>
                    )}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}

        {/* TAB 6: EXECUTION HISTORY & AGENT TRACE */}
        {activeTab === 'trace' && (
          <div className="space-y-3">
            <div className="text-xs text-[#64746B]">
              Complete orchestrated execution log across {run.orchestratorIterations} iteration(s),
              total runtime {(run.totalDurationMs / 1000).toFixed(2)}s.
            </div>
            <div className="border border-[#DCE7DF] rounded-lg overflow-hidden">
              <div className="divide-y divide-[#DCE7DF] text-xs">
                {run.executionHistory.map((trace, idx) => (
                  <div key={`${trace.agentId}-${idx}`} className="p-3.5 space-y-1.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <span className="font-mono-num text-[11px] font-bold text-[#176B45]">
                          #{idx + 1}
                        </span>
                        <span className="font-semibold text-[#17231E]">{trace.agentName}</span>
                        <span className="font-mono-num text-[11px] text-[#64746B]">
                          (Iter {trace.iteration} · {trace.modelUsed})
                        </span>
                      </div>
                      <div className="flex items-center gap-3 font-mono-num text-[11px]">
                        <span className="text-[#64746B] inline-flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          {(trace.durationMs / 1000).toFixed(2)}s
                        </span>
                        <span
                          className={`font-semibold uppercase ${
                            trace.status === 'completed'
                              ? 'text-[#248451]'
                              : trace.status === 'degraded'
                                ? 'text-[#D99124]'
                                : 'text-[#DC4545]'
                          }`}
                        >
                          {trace.status}
                        </span>
                      </div>
                    </div>
                    <div className="text-[11px] text-[#64746B]">
                      <strong className="text-[#17231E]">Input:</strong> {trace.inputSummary}
                    </div>
                    <div className="text-[11px] text-[#17231E]">
                      <strong>Output:</strong> {trace.outputSummary}
                    </div>
                    {trace.error && (
                      <div className="text-[11px] text-[#D99124]">Recovery note: {trace.error}</div>
                    )}
                  </div>
                ))}
              </div>
            </div>
          </div>
        )}

        {/* Provenance Footer Bar */}
        {run.citedDocumentIds.length > 0 && (
          <div className="pt-3 border-t border-[#DCE7DF] flex flex-wrap items-center justify-between gap-2 text-xs">
            <div className="flex flex-wrap items-center gap-2">
              <span className="text-[#64746B] font-medium">Verified Source Documents:</span>
              {run.citedDocumentIds.map((docId) => (
                <button
                  key={docId}
                  type="button"
                  onClick={() => onOpenDocument(docId)}
                  className="font-mono-num font-semibold text-[#176B45] hover:underline inline-flex items-center gap-0.5"
                >
                  {docId}
                  <ExternalLink className="w-3 h-3" />
                </button>
              ))}
            </div>
            <span className="text-[11px] text-[#64746B]">
              Every finding passed Agent 4 deterministic ID provenance validation.
            </span>
          </div>
        )}
      </div>
    </article>
  );
}
