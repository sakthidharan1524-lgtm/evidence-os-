import {
  AgentExecutionTrace,
  AgentId,
  MultiAgentRunResult,
} from '../../../src/types/multiAgent';
import { runAgent1EvidenceGraphAnalyst } from './agents/agent1EvidenceGraphAnalyst';
import { runAgent2IntelligenceAnalyst } from './agents/agent2IntelligenceAnalyst';
import { runAgent3InvestigationReasoner } from './agents/agent3InvestigationReasoner';
import { runAgent4VerificationValidator } from './agents/agent4VerificationValidator';
import { runAgent5RecommendationStrategist } from './agents/agent5RecommendationStrategist';
import { buildEvidenceOSContext, WorkspaceRuntimePayload } from './evidenceContext';
import { saveMultiAgentRun } from './runStore';

export const AGENT_REGISTRY_METADATA: Array<{
  agentId: AgentId;
  order: number;
  name: string;
  role: string;
  inputs: string;
  outputs: string;
}> = [
  {
    agentId: 'evidence_graph_analyst',
    order: 1,
    name: 'Evidence Graph Analyst',
    role: 'Traverses the actual EvidenceOS MultiDiGraph over privacy-sanitized, authorized business documents, traces document origins, and flags missing, duplicate, and contradictory evidence.',
    inputs: 'Analyst query + privacy-filtered EvidenceOS graph, business documents, records, and findings',
    outputs: 'Structured subgraph nodes, relationships, extracted records, gaps, contradictions, and confidence summary',
  },
  {
    agentId: 'intelligence_analyst',
    order: 2,
    name: 'Intelligence Analysis Agent',
    role: 'Correlates cross-document patterns, entity relationships, and supporting vs. conflicting evidence; separates verified facts from assumptions.',
    inputs: 'Agent 1 structured JSON + deterministic credit/financial baseline',
    outputs: 'Identified patterns, classified observations, entity correlations, confidence adequacy, and unresolved questions',
  },
  {
    agentId: 'investigation_reasoner',
    order: 3,
    name: 'Investigation & Reasoning Agent',
    role: 'Executes multi-hop graph pathfinding (cycles, contradiction bridges, provenance paths) and builds explainable reasoning chains.',
    inputs: 'Agent 1 & Agent 2 outputs + NetworkX-compatible multi-hop pathfinder',
    outputs: 'Investigation findings, step-by-step reasoning chain, graph paths, risks, and optional 2nd-pass expansion trigger',
  },
  {
    agentId: 'verification_validator',
    order: 4,
    name: 'Verification & Validation Agent',
    role: 'Independently audits every claim against the authoritative EvidenceOS ID registry and blocks unsupported or hallucinated claims.',
    inputs: 'Agent 1–3 outputs + authoritative EvidenceOS provenance registry',
    outputs: 'Verified observations, rejected claims, contradiction reports, confidence calibration, and provenance audit',
  },
  {
    agentId: 'recommendation_strategist',
    order: 5,
    name: 'Intelligence Recommendation Agent',
    role: 'Transforms strictly validated findings into prioritized, finding-specific actions with required documentation and resolution criteria.',
    inputs: 'ONLY Agent 4 verified observations, contradictions, and evidence gaps (rejected claims excluded)',
    outputs: 'Prioritized recommendations (Critical/High/Medium/Low), required documents, resolution criteria, and next steps',
  },
];

/**
 * Multi-Agent Orchestrator
 * Coordinates all 5 specialized EvidenceOS agents in a controlled, auditable pipeline:
 *   1. Evidence Graph Analyst (hopDepth = 2)
 *   2. Intelligence Analysis Agent
 *   3. Investigation & Reasoning Agent
 *   4. Verification & Validation Agent (Anti-Hallucination Gate)
 *   [Adaptive Loop]: If Agent 3 requests deeper graph traversal OR Agent 4 rejects >50% of claims
 *                    due to shallow context on iteration 1, automatically expands graph hopDepth -> 3
 *                    and runs a targeted 2nd pass of Agent 1 -> Agent 3 -> Agent 4.
 *   5. Intelligence Recommendation Agent (consumes ONLY Agent 4 validated evidence)
 */
export async function orchestrateMultiAgentInvestigation(params: {
  query: string;
  runtime?: WorkspaceRuntimePayload;
  onProgress?: (event: {
    stage: AgentId | 'orchestrator';
    status: string;
    message: string;
    iteration: number;
  }) => void;
}): Promise<MultiAgentRunResult> {
  const query = String(params.query || '').trim();
  if (!query) {
    throw new Error('Multi-agent investigation query cannot be empty.');
  }

  const runId = `MAR-${Date.now().toString(36).toUpperCase()}-${Math.random().toString(36).slice(2, 5).toUpperCase()}`;
  const runStartMs = Date.now();
  const createdAt = new Date(runStartMs).toISOString();

  const ctx = buildEvidenceOSContext(params.runtime);
  const executionHistory: AgentExecutionTrace[] = [];
  let orchestratorIterations = 1;

  const notify = (stage: AgentId | 'orchestrator', status: string, message: string, iteration: number) => {
    params.onProgress?.({ stage, status, message, iteration });
  };

  // --- STEP 1: Agent 1 (Evidence Graph Analyst) ---
  notify('evidence_graph_analyst', 'running', 'Traversing EvidenceOS graph & tracing document origins...', 1);
  const a1Start = Date.now();
  let agent1Res = await runAgent1EvidenceGraphAnalyst({ query, ctx, hopDepth: 2 });
  executionHistory.push({
    agentId: 'evidence_graph_analyst',
    agentName: 'Evidence Graph Analyst',
    roleSummary: AGENT_REGISTRY_METADATA[0].role,
    iteration: 1,
    status: agent1Res.degraded ? 'degraded' : 'completed',
    startedAt: new Date(a1Start).toISOString(),
    completedAt: new Date().toISOString(),
    durationMs: Date.now() - a1Start,
    modelUsed: agent1Res.modelUsed,
    retryCount: agent1Res.retryCount,
    deterministicOpsCount: agent1Res.deterministicOpsCount,
    inputSummary: `Query + ${ctx.documents.length} docs, ${ctx.unifiedNodesById.size} graph nodes, ${ctx.unifiedEdges.length} edges (hopDepth=2)`,
    outputSummary: `Retrieved ${agent1Res.output.relevantNodes.length} nodes, ${agent1Res.output.relevantRelationships.length} edges, ${agent1Res.output.extractedInformation.length} records, ${agent1Res.output.contradictions.length} contradiction(s).`,
    error: agent1Res.error,
  });

  // --- STEP 2: Agent 2 (Intelligence Analysis Agent) ---
  notify('intelligence_analyst', 'running', 'Correlating cross-source patterns & separating facts from assumptions...', 1);
  const a2Start = Date.now();
  const agent2Res = await runAgent2IntelligenceAnalyst({
    query,
    agent1Output: agent1Res.output,
    ctx,
  });
  executionHistory.push({
    agentId: 'intelligence_analyst',
    agentName: 'Intelligence Analysis Agent',
    roleSummary: AGENT_REGISTRY_METADATA[1].role,
    iteration: 1,
    status: agent2Res.degraded ? 'degraded' : 'completed',
    startedAt: new Date(a2Start).toISOString(),
    completedAt: new Date().toISOString(),
    durationMs: Date.now() - a2Start,
    modelUsed: agent2Res.modelUsed,
    retryCount: agent2Res.retryCount,
    deterministicOpsCount: agent2Res.deterministicOpsCount,
    inputSummary: `Agent 1 subgraph (${agent1Res.output.evidenceSourceIds.documentIds.length} docs) + Financial Baseline snapshot`,
    outputSummary: `Identified ${agent2Res.output.identifiedPatterns.length} pattern(s), ${agent2Res.output.analyticalObservations.length} classified observation(s), ${agent2Res.output.unresolvedQuestions.length} unresolved question(s).`,
    error: agent2Res.error,
  });

  // --- STEP 3: Agent 3 (Investigation & Reasoning Agent) ---
  notify('investigation_reasoner', 'running', 'Executing multi-hop graph reasoning & cycle/contradiction pathfinding...', 1);
  const a3Start = Date.now();
  let agent3Res = await runAgent3InvestigationReasoner({
    query,
    agent1Output: agent1Res.output,
    agent2Output: agent2Res.output,
    ctx,
    iteration: 1,
  });
  executionHistory.push({
    agentId: 'investigation_reasoner',
    agentName: 'Investigation & Reasoning Agent',
    roleSummary: AGENT_REGISTRY_METADATA[2].role,
    iteration: 1,
    status: agent3Res.degraded ? 'degraded' : 'completed',
    startedAt: new Date(a3Start).toISOString(),
    completedAt: new Date().toISOString(),
    durationMs: Date.now() - a3Start,
    modelUsed: agent3Res.modelUsed,
    retryCount: agent3Res.retryCount,
    deterministicOpsCount: agent3Res.deterministicOpsCount,
    inputSummary: `Agent 2 outputs + NetworkX-compatible multi-hop pathfinder`,
    outputSummary: `Produced ${agent3Res.output.investigationFindings.length} finding(s), ${agent3Res.output.reasoningChain.length}-step reasoning chain, ${agent3Res.output.supportingGraphPaths.length} verified graph path(s).`,
    error: agent3Res.error,
  });

  // --- STEP 4: Agent 4 (Verification & Validation Agent) ---
  notify('verification_validator', 'running', 'Auditing provenance IDs & blocking unsupported claims...', 1);
  const a4Start = Date.now();
  let agent4Res = await runAgent4VerificationValidator({
    query,
    agent1Output: agent1Res.output,
    agent2Output: agent2Res.output,
    agent3Output: agent3Res.output,
    ctx,
  });
  executionHistory.push({
    agentId: 'verification_validator',
    agentName: 'Verification & Validation Agent',
    roleSummary: AGENT_REGISTRY_METADATA[3].role,
    iteration: 1,
    status: agent4Res.degraded ? 'degraded' : 'completed',
    startedAt: new Date(a4Start).toISOString(),
    completedAt: new Date().toISOString(),
    durationMs: Date.now() - a4Start,
    modelUsed: agent4Res.modelUsed,
    retryCount: agent4Res.retryCount,
    deterministicOpsCount: agent4Res.deterministicOpsCount,
    inputSummary: `Audited ${agent2Res.output.analyticalObservations.length + agent3Res.output.investigationFindings.length} claims against ${ctx.validRegistry.allIds.size} registered EvidenceOS IDs`,
    outputSummary: `${agent4Res.output.verifiedObservations.length} verified, ${agent4Res.output.rejectedClaims.length} rejected (${agent4Res.output.provenanceAudit.invalidIdsStripped.length} invalid IDs stripped). Status: ${agent4Res.output.evidenceValidationStatus}.`,
    error: agent4Res.error,
  });

  // --- ADAPTIVE ORCHESTRATOR PASS: Expand graph depth (+1 hop) if Agent 3 requested deeper context or Agent 4 rejected majority of claims ---
  const shouldRunSecondPass =
    (agent3Res.output.requiresAdditionalPass ||
      (agent4Res.output.verifiedObservations.length === 0 && agent1Res.output.traversalHopDepth < 3)) &&
    agent1Res.output.relevantNodes.length < ctx.unifiedNodesById.size;

  if (shouldRunSecondPass) {
    orchestratorIterations = 2;
    notify('orchestrator', 'running', 'Orchestrator expanding graph traversal to 3 hops for deeper corroboration...', 2);

    const a1Pass2Start = Date.now();
    agent1Res = await runAgent1EvidenceGraphAnalyst({ query, ctx, hopDepth: 3 });
    executionHistory.push({
      agentId: 'evidence_graph_analyst',
      agentName: 'Evidence Graph Analyst (Pass 2)',
      roleSummary: 'Expanded 3-hop graph traversal triggered by orchestrator.',
      iteration: 2,
      status: agent1Res.degraded ? 'degraded' : 'completed',
      startedAt: new Date(a1Pass2Start).toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - a1Pass2Start,
      modelUsed: agent1Res.modelUsed,
      retryCount: agent1Res.retryCount,
      deterministicOpsCount: agent1Res.deterministicOpsCount,
      inputSummary: `Adaptive 3-hop expansion (${agent3Res.output.additionalPassReason || 'insufficient corroboration on Pass 1'})`,
      outputSummary: `Expanded to ${agent1Res.output.relevantNodes.length} nodes and ${agent1Res.output.relevantRelationships.length} edges.`,
      error: agent1Res.error,
    });

    const a3Pass2Start = Date.now();
    agent3Res = await runAgent3InvestigationReasoner({
      query,
      agent1Output: agent1Res.output,
      agent2Output: agent2Res.output,
      ctx,
      iteration: 2,
    });
    executionHistory.push({
      agentId: 'investigation_reasoner',
      agentName: 'Investigation & Reasoning Agent (Pass 2)',
      roleSummary: 'Re-evaluated multi-hop reasoning over expanded 3-hop graph.',
      iteration: 2,
      status: agent3Res.degraded ? 'degraded' : 'completed',
      startedAt: new Date(a3Pass2Start).toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - a3Pass2Start,
      modelUsed: agent3Res.modelUsed,
      retryCount: agent3Res.retryCount,
      deterministicOpsCount: agent3Res.deterministicOpsCount,
      inputSummary: `Expanded Pass 2 graph context`,
      outputSummary: `Re-evaluated ${agent3Res.output.investigationFindings.length} finding(s) across ${agent3Res.output.supportingGraphPaths.length} graph path(s).`,
      error: agent3Res.error,
    });

    const a4Pass2Start = Date.now();
    agent4Res = await runAgent4VerificationValidator({
      query,
      agent1Output: agent1Res.output,
      agent2Output: agent2Res.output,
      agent3Output: agent3Res.output,
      ctx,
    });
    executionHistory.push({
      agentId: 'verification_validator',
      agentName: 'Verification & Validation Agent (Pass 2)',
      roleSummary: 'Re-audited expanded Pass 2 findings against provenance registry.',
      iteration: 2,
      status: agent4Res.degraded ? 'degraded' : 'completed',
      startedAt: new Date(a4Pass2Start).toISOString(),
      completedAt: new Date().toISOString(),
      durationMs: Date.now() - a4Pass2Start,
      modelUsed: agent4Res.modelUsed,
      retryCount: agent4Res.retryCount,
      deterministicOpsCount: agent4Res.deterministicOpsCount,
      inputSummary: `Pass 2 provenance audit`,
      outputSummary: `${agent4Res.output.verifiedObservations.length} verified, ${agent4Res.output.rejectedClaims.length} rejected. Status: ${agent4Res.output.evidenceValidationStatus}.`,
      error: agent4Res.error,
    });
  }

  // --- STEP 5: Agent 5 (Intelligence Recommendation Agent) ---
  notify('recommendation_strategist', 'running', 'Generating prioritized evidence-backed recommendations...', orchestratorIterations);
  const a5Start = Date.now();
  const agent5Res = await runAgent5RecommendationStrategist({
    query,
    agent3Output: agent3Res.output,
    agent4Output: agent4Res.output,
    ctx,
  });
  executionHistory.push({
    agentId: 'recommendation_strategist',
    agentName: 'Intelligence Recommendation Agent',
    roleSummary: AGENT_REGISTRY_METADATA[4].role,
    iteration: orchestratorIterations,
    status: agent5Res.degraded ? 'degraded' : 'completed',
    startedAt: new Date(a5Start).toISOString(),
    completedAt: new Date().toISOString(),
    durationMs: Date.now() - a5Start,
    modelUsed: agent5Res.modelUsed,
    retryCount: agent5Res.retryCount,
    deterministicOpsCount: agent5Res.deterministicOpsCount,
    inputSummary: `${agent4Res.output.verifiedObservations.length} verified observation(s) + ${agent4Res.output.contradictionReports.length} contradiction(s) (rejected claims excluded)`,
    outputSummary: `Produced ${agent5Res.output.recommendations.length} actionable recommendation(s).`,
    error: agent5Res.error,
  });

  // Collect strictly verified provenance IDs across all 5 agents
  const citedDocIds = Array.from(
    new Set(
      [
        ...agent1Res.output.evidenceSourceIds.documentIds,
        ...agent4Res.output.verifiedObservations.flatMap((v) => v.verifiedSourceIds),
        ...agent5Res.output.recommendations.flatMap((r) => r.supportingEvidence),
      ].filter((id) => ctx.validRegistry.documentIds.has(id))
    )
  );

  const citedRecordIds = Array.from(
    new Set(
      [
        ...agent1Res.output.evidenceSourceIds.recordIds,
        ...agent4Res.output.verifiedObservations.flatMap((v) => v.verifiedSourceIds),
      ].filter((id) => ctx.validRegistry.recordIds.has(id))
    )
  );

  const highlightedNodeIds = Array.from(
    new Set(
      [
        ...agent3Res.output.supportingGraphPaths.flatMap((p) => p.nodeIds),
        ...agent5Res.output.recommendations.flatMap((r) => r.targetNodeIds),
        ...agent1Res.output.relevantNodes.slice(0, 6).map((n) => n.nodeId),
      ].filter((id) => ctx.validRegistry.nodeIds.has(id))
    )
  );

  const highlightedEdgeIds = Array.from(
    new Set(
      agent3Res.output.supportingGraphPaths
        .flatMap((p) => p.edgeIds)
        .filter((id) => ctx.validRegistry.edgeIds.has(id))
    )
  );

  const hasCritical =
    agent5Res.output.recommendations.some((r) => r.priority === 'Critical') ||
    agent3Res.output.identifiedRisks.some((r) => r.severity === 'Critical');
  const hasHighOrWarning =
    agent5Res.output.recommendations.some((r) => r.priority === 'High') ||
    agent4Res.output.contradictionReports.length > 0;

  const riskLevel: MultiAgentRunResult['riskLevel'] = hasCritical
    ? 'high'
    : hasHighOrWarning
      ? 'elevated'
      : agent4Res.output.additionalEvidenceRequirements.length > 0
        ? 'moderate'
        : 'low';

  const anyDegraded = executionHistory.some((t) => t.status === 'degraded' || t.status === 'failed');
  const completedAt = new Date().toISOString();
  const totalDurationMs = Date.now() - runStartMs;

  const finalSummary = `${agent1Res.output.evidenceSummary} ${agent5Res.output.executiveActionSummary}`.trim();

  const result: MultiAgentRunResult = {
    runId,
    businessId: ctx.businessId,
    query,
    status: anyDegraded ? 'completed_with_warnings' : 'completed',
    createdAt,
    completedAt,
    totalDurationMs,
    orchestratorIterations,
    executionHistory,
    contextSnapshot: {
      documentsCount: ctx.documents.length,
      evidenceNodesCount: ctx.evidenceNodes.length,
      evidenceEdgesCount: ctx.evidenceEdges.length,
      transactionEdgesCount: ctx.transactionEdges.length,
      findingsCount: ctx.findings.length,
    },
    agents: {
      evidenceGraphAnalyst: agent1Res.output,
      intelligenceAnalyst: agent2Res.output,
      investigationReasoner: agent3Res.output,
      verificationValidator: agent4Res.output,
      recommendationStrategist: agent5Res.output,
    },
    finalSummary,
    riskLevel,
    citedDocumentIds: citedDocIds,
    citedRecordIds,
    highlightedNodeIds,
    highlightedEdgeIds,
    validationGatePassed:
      agent4Res.output.verifiedObservations.length > 0 &&
      agent4Res.output.evidenceValidationStatus !== 'rejected_insufficient_evidence',
    privacyGuard: ctx.privacyGuard,
  };

  saveMultiAgentRun(result);
  notify('orchestrator', 'completed', `Multi-agent run ${runId} completed in ${totalDurationMs}ms.`, orchestratorIterations);

  return result;
}
