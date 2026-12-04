import { Type } from '@google/genai';
import {
  ActionableRecommendationItem,
  IntelligenceRecommendationOutput,
  InvestigationReasoningOutput,
  RecommendationPriority,
  VerificationValidationOutput,
} from '../../../../src/types/multiAgent';
import { runStructuredGeminiJson } from '../../geminiService';
import { EvidenceOSContext } from '../evidenceContext';

export interface Agent5Result {
  output: IntelligenceRecommendationOutput;
  modelUsed: string;
  retryCount: number;
  deterministicOpsCount: number;
  degraded: boolean;
  error?: string;
}

/**
 * Agent 5: Intelligence Recommendation Agent
 * - Consumes ONLY validated observations, contradiction reports, and evidence gaps from Agent 4
 *   (explicitly ignoring rejected/unverified claims!).
 * - Generates concrete, issue-specific recommendations with Priority, Required Documentation,
 *   Resolution Criteria, and verified Evidence IDs.
 */
export async function runAgent5RecommendationStrategist(params: {
  query: string;
  agent3Output: InvestigationReasoningOutput;
  agent4Output: VerificationValidationOutput;
  ctx: EvidenceOSContext;
}): Promise<Agent5Result> {
  const { query, agent3Output, agent4Output, ctx } = params;
  const registry = ctx.validRegistry;
  const deterministicOpsCount = 2;

  const rejectedIds = new Set(agent4Output.rejectedClaims.map((r) => r.claimId));
  const validatedFindings = agent3Output.investigationFindings.filter(
    (f) => !rejectedIds.has(f.findingId)
  );

  const inputPayload = {
    query,
    validationStatus: agent4Output.evidenceValidationStatus,
    verifiedObservations: agent4Output.verifiedObservations,
    validatedFindings,
    contradictionReports: agent4Output.contradictionReports,
    additionalEvidenceRequirements: agent4Output.additionalEvidenceRequirements,
    unresolvedInvestigationAreas: agent3Output.unresolvedInvestigationAreas,
    validDocumentIds: Array.from(registry.documentIds),
    validNodeIds: Array.from(registry.nodeIds),
  };

  try {
    const { data, modelUsed, retryCount } = await runStructuredGeminiJson<
      Omit<IntelligenceRecommendationOutput, 'agentId'>
    >({
      modelPreference: 'lite',
      systemInstruction: `You are Agent 5 (Intelligence Recommendation Agent) in EvidenceOS.
You consume ONLY Agent 4's verified observations, validated findings, contradiction reports, and evidence gaps.
Responsibilities:
1. Generate concrete, finding-specific actionable recommendations — NEVER generic advice like "improve internal controls".
2. Every recommendation MUST specify:
   - detectedIssue (grounded in an actual verified finding/contradiction/gap)
   - supportingEvidence (ONLY valid IDs from validDocumentIds or verifiedSourceIds)
   - explanation (why this recommendation is necessary given the exact figures/documents)
   - recommendedAction (specific next step for the analyst or business)
   - priority: "Critical", "High", "Medium", or "Low"
   - requiredDocumentation (exact authorized business documents needed, e.g., "Signed cash receipt counterfoil for ₹5,000 from Kumar Garments", "Bank UTR confirmation", "GST invoice" — NEVER ask for private WhatsApp chats or personal messaging exports)
   - resolutionCriteria (measurable condition to mark the issue resolved)
   - targetNodeIds (ONLY IDs from validNodeIds)
3. NEVER make autonomous lending/sanction decisions or declare fraud, and never request unnecessary personal identifiers.`,
      prompt: `Generate evidence-specific, prioritized recommendations strictly from the validated findings below.\n\nINPUT:\n${JSON.stringify(inputPayload)}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          executiveActionSummary: { type: Type.STRING },
          nextInvestigativeSteps: { type: Type.ARRAY, items: { type: Type.STRING } },
          recommendations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                recommendationId: { type: Type.STRING },
                detectedIssue: { type: Type.STRING },
                supportingEvidence: { type: Type.ARRAY, items: { type: Type.STRING } },
                explanation: { type: Type.STRING },
                recommendedAction: { type: Type.STRING },
                priority: { type: Type.STRING, description: 'Critical, High, Medium, or Low' },
                requiredDocumentation: { type: Type.ARRAY, items: { type: Type.STRING } },
                resolutionCriteria: { type: Type.STRING },
                targetNodeIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'recommendationId',
                'detectedIssue',
                'supportingEvidence',
                'explanation',
                'recommendedAction',
                'priority',
                'requiredDocumentation',
                'resolutionCriteria',
                'targetNodeIds',
              ],
            },
          },
        },
        required: ['executiveActionSummary', 'nextInvestigativeSteps', 'recommendations'],
      },
    });

    const allowedPriority: RecommendationPriority[] = ['Critical', 'High', 'Medium', 'Low'];

    // Scrub every cited evidence ID and target node ID against authoritative registry
    const recommendations: ActionableRecommendationItem[] = (data.recommendations || [])
      .slice(0, 7)
      .map((rec, idx) => {
        const cleanEvidence = (rec.supportingEvidence || [])
          .map(String)
          .filter((id) => registry.allIds.has(id));
        const cleanNodes = (rec.targetNodeIds || [])
          .map(String)
          .filter((id) => registry.nodeIds.has(id));
        return {
          recommendationId: rec.recommendationId || `REC-ACT-${idx + 1}`,
          detectedIssue: String(rec.detectedIssue || 'Evidence discrepancy requiring review'),
          supportingEvidence:
            cleanEvidence.length > 0
              ? Array.from(new Set(cleanEvidence))
              : agent4Output.verifiedObservations[0]?.verifiedSourceIds || [],
          explanation: String(rec.explanation || ''),
          recommendedAction: String(rec.recommendedAction || ''),
          priority: allowedPriority.includes(rec.priority as RecommendationPriority)
            ? (rec.priority as RecommendationPriority)
            : 'High',
          requiredDocumentation: Array.isArray(rec.requiredDocumentation)
            ? rec.requiredDocumentation.map(String).filter(Boolean)
            : ['Authoritative source documentation'],
          resolutionCriteria: String(rec.resolutionCriteria || 'Independent documentary corroboration verified.'),
          targetNodeIds: Array.from(new Set(cleanNodes)),
        };
      });

    return {
      output: {
        agentId: 'recommendation_strategist',
        recommendations,
        executiveActionSummary:
          String(data.executiveActionSummary || '').trim() ||
          `Generated ${recommendations.length} evidence-backed recommendation(s) prioritized from Agent 4 validated findings.`,
        nextInvestigativeSteps: Array.isArray(data.nextInvestigativeSteps)
          ? data.nextInvestigativeSteps.map(String).filter(Boolean).slice(0, 6)
          : recommendations.slice(0, 3).map((r) => r.recommendedAction),
      },
      modelUsed,
      retryCount,
      deterministicOpsCount,
      degraded: false,
    };
  } catch (err) {
    // Deterministic fallback grounded strictly in validated contradictions & missing requirements
    const fallbackRecs: ActionableRecommendationItem[] = [
      ...agent4Output.contradictionReports.slice(0, 3).map((c, idx) => ({
        recommendationId: `REC-DET-${idx + 1}`,
        detectedIssue: c.topic,
        supportingEvidence: c.conflictingSources,
        explanation: c.impactOnConclusion,
        recommendedAction: `Reconcile conflicting records across ${c.conflictingSources.join(', ')} in Document Verification before finalizing investigation findings.`,
        priority: 'Critical' as RecommendationPriority,
        requiredDocumentation: [
          'Authoritative bank statement / UTR confirmation or signed counterparty ledger confirmation',
        ],
        resolutionCriteria:
          'All conflicting amounts and dates reconciled with signed third-party documentation.',
        targetNodeIds: ['BUS-KAVERI'],
      })),
      ...agent4Output.additionalEvidenceRequirements.slice(0, 2).map((req, idx) => ({
        recommendationId: `REC-GAP-${idx + 1}`,
        detectedIssue: req.requirement,
        supportingEvidence: req.relatedDocumentIds,
        explanation: req.reason,
        recommendedAction: `Upload missing proof (${req.requirement}) via Document Upload and re-run Gemini verification.`,
        priority: 'High' as RecommendationPriority,
        requiredDocumentation: [req.requirement],
        resolutionCriteria: 'Required completeness checklist field verified as present and readable.',
        targetNodeIds: ['BUS-KAVERI'],
      })),
    ];

    return {
      output: {
        agentId: 'recommendation_strategist',
        recommendations: fallbackRecs,
        executiveActionSummary: `Produced ${fallbackRecs.length} deterministic recommendation(s) from verified EvidenceOS contradictions and missing documentation.`,
        nextInvestigativeSteps: fallbackRecs.map((r) => r.recommendedAction),
      },
      modelUsed: 'deterministic-recommendation-fallback',
      retryCount: 2,
      deterministicOpsCount,
      degraded: true,
      error: err instanceof Error ? err.message : 'Agent 5 recommendation call failed.',
    };
  }
}
