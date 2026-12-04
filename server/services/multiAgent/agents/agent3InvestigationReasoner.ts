import { ThinkingLevel, Type } from '@google/genai';
import {
  EvidenceGraphAnalystOutput,
  IntelligenceAnalysisOutput,
  InvestigationReasoningOutput,
} from '../../../../src/types/multiAgent';
import { runStructuredGeminiJson } from '../../geminiService';
import { computeMultiHopReasoningPaths, EvidenceOSContext } from '../evidenceContext';

export interface Agent3Result {
  output: InvestigationReasoningOutput;
  modelUsed: string;
  retryCount: number;
  deterministicOpsCount: number;
  degraded: boolean;
  error?: string;
}

/**
 * Agent 3: Investigation & Reasoning Agent
 * - Investigates Agent 2's analytical observations using real multi-hop graph pathfinding.
 * - Traces circular loops, contradiction bridges, and entity-to-entity provenance paths.
 * - Evaluates whether multiple independent sources corroborate each finding.
 * - Can request an additional orchestrator graph-expansion pass if critical paths are truncated.
 */
export async function runAgent3InvestigationReasoner(params: {
  query: string;
  agent1Output: EvidenceGraphAnalystOutput;
  agent2Output: IntelligenceAnalysisOutput;
  ctx: EvidenceOSContext;
  iteration: number;
}): Promise<Agent3Result> {
  const { query, agent1Output, agent2Output, ctx, iteration } = params;

  // 1. Real deterministic multi-hop graph pathfinding across Evidence & Transaction graphs
  const focusNodeIds = agent1Output.relevantNodes.map((n) => n.nodeId);
  const computedPaths = computeMultiHopReasoningPaths(ctx, focusNodeIds);
  const deterministicOpsCount = 2 + computedPaths.length;

  const compactInput = {
    query,
    iteration,
    agent1Confidence: agent1Output.confidenceAndVerification,
    agent2Patterns: agent2Output.identifiedPatterns,
    agent2Observations: agent2Output.analyticalObservations,
    agent2Contradictions: agent2Output.contradictoryEvidence,
    agent2Unresolved: agent2Output.unresolvedQuestions,
    computedMultiHopPaths: computedPaths,
    validDocumentIds: Array.from(ctx.validRegistry.documentIds),
    validRecordIds: Array.from(ctx.validRegistry.recordIds),
    validFindingIds: Array.from(ctx.validRegistry.findingIds),
    validNodeIds: Array.from(ctx.validRegistry.nodeIds),
    validEdgeIds: Array.from(ctx.validRegistry.edgeIds),
  };

  try {
    const { data, modelUsed, retryCount } = await runStructuredGeminiJson<{
      investigationFindings: InvestigationReasoningOutput['investigationFindings'];
      reasoningChain: InvestigationReasoningOutput['reasoningChain'];
      identifiedRisks: InvestigationReasoningOutput['identifiedRisks'];
      contradictions: InvestigationReasoningOutput['contradictions'];
      unresolvedInvestigationAreas: InvestigationReasoningOutput['unresolvedInvestigationAreas'];
      requiresAdditionalPass: boolean;
      additionalPassReason?: string;
    }>({
      modelPreference: 'reasoning',
      thinkingLevel: ThinkingLevel.MEDIUM,
      systemInstruction: `You are Agent 3 (Investigation & Reasoning Agent) in EvidenceOS.
You perform multi-hop graph reasoning over Agent 2's analytical observations and the real multi-hop graph paths computed from the EvidenceOS graph.
Responsibilities:
1. Build an explicit step-by-step reasoningChain showing premise -> graph hop/rule -> deduction -> evidenceIds.
2. Produce investigationFindings noting whether multiple independent sources corroborate each conclusion (multiSourceCorroborated).
3. Identify concrete risks and contradictions (ALWAYS frame circular loops or discrepancies as investigation signals, NEVER declare definitive legal fraud).
4. Pinpoint unresolvedInvestigationAreas where evidence gaps block reliable conclusions.
5. Set requiresAdditionalPass = true ONLY if iteration == 1 AND critical linked entities are missing from the current hop radius; otherwise set requiresAdditionalPass = false.

STRICT PROVENANCE & PRIVACY RULES:
- Use ONLY IDs from validDocumentIds, validRecordIds, validFindingIds, validNodeIds, validEdgeIds.
- Every finding must cite its exact graphPathNodeIds and graphPathEdgeIds from computedMultiHopPaths.
- Reason strictly over authorized business financial, transaction, and operational evidence; never request private chat exports or output unnecessary personal identifiers.`,
      prompt: `Investigate Agent 2's observations using the computed multi-hop graph paths.\n\nINPUT:\n${JSON.stringify(compactInput)}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          investigationFindings: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                findingId: { type: Type.STRING },
                title: { type: Type.STRING },
                riskCategory: { type: Type.STRING },
                severity: { type: Type.STRING, description: 'Critical, Warning, or Information' },
                conclusion: { type: Type.STRING },
                multiSourceCorroborated: { type: Type.BOOLEAN },
                sourceEvidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                graphPathNodeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                graphPathEdgeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'findingId',
                'title',
                'riskCategory',
                'severity',
                'conclusion',
                'multiSourceCorroborated',
                'sourceEvidenceIds',
                'graphPathNodeIds',
                'graphPathEdgeIds',
              ],
            },
          },
          reasoningChain: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                stepNumber: { type: Type.INTEGER },
                premise: { type: Type.STRING },
                graphHopOrRule: { type: Type.STRING },
                deduction: { type: Type.STRING },
                evidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['stepNumber', 'premise', 'graphHopOrRule', 'deduction', 'evidenceIds'],
            },
          },
          identifiedRisks: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                risk: { type: Type.STRING },
                severity: { type: Type.STRING },
                evidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                signalNote: { type: Type.STRING },
              },
              required: ['risk', 'severity', 'evidenceIds', 'signalNote'],
            },
          },
          contradictions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                detail: { type: Type.STRING },
                evidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['topic', 'detail', 'evidenceIds'],
            },
          },
          unresolvedInvestigationAreas: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                area: { type: Type.STRING },
                reason: { type: Type.STRING },
                requiredFollowUp: { type: Type.STRING },
              },
              required: ['area', 'reason', 'requiredFollowUp'],
            },
          },
          requiresAdditionalPass: { type: Type.BOOLEAN },
          additionalPassReason: { type: Type.STRING },
        },
        required: [
          'investigationFindings',
          'reasoningChain',
          'identifiedRisks',
          'contradictions',
          'unresolvedInvestigationAreas',
          'requiresAdditionalPass',
        ],
      },
    });

    const normalizeSev = (s: unknown): 'Critical' | 'Warning' | 'Information' =>
      s === 'Critical' || s === 'Warning' || s === 'Information' ? s : 'Warning';

    const findingsList = (data.investigationFindings || []).slice(0, 8).map((f, idx) => ({
      findingId: f.findingId || `INV-FND-${idx + 1}`,
      title: String(f.title || 'Investigation Finding'),
      riskCategory: String(f.riskCategory || 'evidence_integrity'),
      severity: normalizeSev(f.severity),
      conclusion: String(f.conclusion || ''),
      multiSourceCorroborated: Boolean(f.multiSourceCorroborated),
      sourceEvidenceIds: Array.isArray(f.sourceEvidenceIds) ? f.sourceEvidenceIds.map(String) : [],
      graphPathNodeIds: Array.isArray(f.graphPathNodeIds) ? f.graphPathNodeIds.map(String) : [],
      graphPathEdgeIds: Array.isArray(f.graphPathEdgeIds) ? f.graphPathEdgeIds.map(String) : [],
    }));

    const allSourceIds = Array.from(
      new Set([
        ...findingsList.flatMap((f) => f.sourceEvidenceIds),
        ...computedPaths.flatMap((p) => p.sourceDocumentIds),
        ...(data.reasoningChain || []).flatMap((r) => (Array.isArray(r.evidenceIds) ? r.evidenceIds : [])),
      ])
    );

    const output: InvestigationReasoningOutput = {
      agentId: 'investigation_reasoner',
      investigationFindings: findingsList,
      reasoningChain: (data.reasoningChain || []).slice(0, 10).map((step, i) => ({
        stepNumber: Number(step.stepNumber) || i + 1,
        premise: String(step.premise || ''),
        graphHopOrRule: String(step.graphHopOrRule || 'Multi-hop graph link'),
        deduction: String(step.deduction || ''),
        evidenceIds: Array.isArray(step.evidenceIds) ? step.evidenceIds.map(String) : [],
      })),
      supportingGraphPaths: computedPaths,
      sourceEvidenceIds: allSourceIds,
      identifiedRisks: (data.identifiedRisks || []).slice(0, 8).map((r) => ({
        risk: String(r.risk || ''),
        severity: normalizeSev(r.severity),
        evidenceIds: Array.isArray(r.evidenceIds) ? r.evidenceIds.map(String) : [],
        signalNote:
          String(r.signalNote || '').trim() ||
          'Investigation signal only — requires independent corroboration before compliance escalation.',
      })),
      contradictions: (data.contradictions || []).slice(0, 6).map((c) => ({
        topic: String(c.topic || ''),
        detail: String(c.detail || ''),
        evidenceIds: Array.isArray(c.evidenceIds) ? c.evidenceIds.map(String) : [],
      })),
      unresolvedInvestigationAreas: (data.unresolvedInvestigationAreas || []).slice(0, 6).map((u) => ({
        area: String(u.area || ''),
        reason: String(u.reason || ''),
        requiredFollowUp: String(u.requiredFollowUp || ''),
      })),
      requiresAdditionalPass: iteration === 1 && Boolean(data.requiresAdditionalPass),
      additionalPassReason: data.additionalPassReason ? String(data.additionalPassReason) : undefined,
    };

    return {
      output,
      modelUsed,
      retryCount,
      deterministicOpsCount,
      degraded: false,
    };
  } catch (err) {
    const fallbackOutput: InvestigationReasoningOutput = {
      agentId: 'investigation_reasoner',
      investigationFindings: computedPaths.slice(0, 4).map((p, idx) => ({
        findingId: `INV-PATH-${idx + 1}`,
        title: p.label,
        riskCategory: p.pathType,
        severity: p.pathType === 'circular_loop' || p.pathType === 'contradiction_bridge' ? 'Critical' : 'Warning',
        conclusion: `Graph traversal verified a ${p.hopCount}-hop ${p.pathType.replace('_', ' ')} grounded in ${p.sourceDocumentIds.join(', ')}.`,
        multiSourceCorroborated: p.sourceDocumentIds.length >= 2,
        sourceEvidenceIds: p.sourceDocumentIds,
        graphPathNodeIds: p.nodeIds,
        graphPathEdgeIds: p.edgeIds,
      })),
      reasoningChain: computedPaths.slice(0, 4).map((p, idx) => ({
        stepNumber: idx + 1,
        premise: `Examined graph path ${p.pathId} spanning ${p.nodeIds.join(' → ')}.`,
        graphHopOrRule: `${p.hopCount}-hop ${p.pathType}`,
        deduction: `Linked to source document(s): ${p.sourceDocumentIds.join(', ')}.`,
        evidenceIds: p.sourceDocumentIds,
      })),
      supportingGraphPaths: computedPaths,
      sourceEvidenceIds: Array.from(new Set(computedPaths.flatMap((p) => p.sourceDocumentIds))),
      identifiedRisks: agent1Output.contradictions.slice(0, 4).map((c) => ({
        risk: c.title,
        severity: 'Critical',
        evidenceIds: c.sourceDocumentIds,
        signalNote: 'Deterministic graph contradiction signal (not proof of fraud).',
      })),
      contradictions: agent1Output.contradictions.map((c) => ({
        topic: c.title,
        detail: c.detail,
        evidenceIds: c.sourceDocumentIds,
      })),
      unresolvedInvestigationAreas: agent2Output.unresolvedQuestions.slice(0, 4).map((q) => ({
        area: q.question,
        reason: q.missingSourceHint,
        requiredFollowUp: 'Obtain authoritative bank, GST, or signed receipt documentation.',
      })),
      requiresAdditionalPass: false,
    };

    return {
      output: fallbackOutput,
      modelUsed: 'deterministic-graph-reasoning-fallback',
      retryCount: 2,
      deterministicOpsCount,
      degraded: true,
      error: err instanceof Error ? err.message : 'Agent 3 reasoning call failed.',
    };
  }
}
