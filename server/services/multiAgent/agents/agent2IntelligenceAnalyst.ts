import { ThinkingLevel, Type } from '@google/genai';
import {
  EvidenceGraphAnalystOutput,
  IntelligenceAnalysisOutput,
} from '../../../../src/types/multiAgent';
import { runStructuredGeminiJson } from '../../geminiService';
import { EvidenceOSContext } from '../evidenceContext';

export interface Agent2Result {
  output: IntelligenceAnalysisOutput;
  modelUsed: string;
  retryCount: number;
  deterministicOpsCount: number;
  degraded: boolean;
  error?: string;
}

/**
 * Agent 2: Intelligence Analysis Agent
 * - Consumes Agent 1's structured graph output + deterministic credit/financial baseline.
 * - Correlates information across multiple evidence sources.
 * - Identifies patterns, anomalies, entity relationships, supporting vs conflicting evidence.
 * - Explicitly separates verified facts from supported inferences, assumptions, and uncertain claims.
 */
export async function runAgent2IntelligenceAnalyst(params: {
  query: string;
  agent1Output: EvidenceGraphAnalystOutput;
  ctx: EvidenceOSContext;
}): Promise<Agent2Result> {
  const { query, agent1Output, ctx } = params;
  const deterministicOpsCount = 2;

  const financialBaselineSnapshot = {
    verifiedMonthlyRevenue: ctx.financialBaseline.monthlyRevenue,
    fixedOperatingExpenses: ctx.financialBaseline.fixedOperatingExpenses,
    variableOperatingExpenses: ctx.financialBaseline.variableOperatingExpenses,
    outstandingReceivables: ctx.financialBaseline.outstandingReceivables,
    existingMonthlyObligations: ctx.financialBaseline.existingMonthlyObligations,
    cashReserves: ctx.financialBaseline.cashReserves,
    dataCompletenessPct: ctx.financialBaseline.evidenceCompletenessPct,
  };

  const compactInput = {
    query,
    agent1Summary: agent1Output.evidenceSummary,
    nodes: agent1Output.relevantNodes.slice(0, 15),
    relationships: agent1Output.relevantRelationships.slice(0, 20),
    extractedRecords: agent1Output.extractedInformation.slice(0, 16),
    missingEvidence: agent1Output.missingEvidence,
    contradictions: agent1Output.contradictions,
    duplicateSources: agent1Output.duplicateSources,
    validDocumentIds: agent1Output.evidenceSourceIds.documentIds,
    validRecordIds: agent1Output.evidenceSourceIds.recordIds,
    validFindingIds: agent1Output.evidenceSourceIds.findingIds,
    financialBaselineSnapshot,
  };

  try {
    const { data, modelUsed, retryCount } = await runStructuredGeminiJson<
      Omit<IntelligenceAnalysisOutput, 'agentId'>
    >({
      modelPreference: 'reasoning',
      thinkingLevel: ThinkingLevel.LOW,
      systemInstruction: `You are Agent 2 (Intelligence Analysis Agent) in EvidenceOS.
You consume ONLY Agent 1's structured evidence graph output and the deterministic financial baseline snapshot.
Responsibilities:
1. Identify cross-source patterns (discrepancies, circular fund flows, corroborations, completeness gaps, cash-flow correlations).
2. Produce analytical observations and strictly classify EACH as one of: "verified_fact", "supported_inference", "assumption", or "uncertain".
3. Correlate entity relationships across independent documents and state whether corroborated.
4. Separate supporting evidence from contradictory evidence.
5. Assess whether available evidence adequately supports conclusions ("adequate", "partial", or "insufficient").
6. List unresolved questions that still lack authoritative proof.

STRICT PROVENANCE & PRIVACY RULES:
- Cite ONLY IDs that exist in validDocumentIds, validRecordIds, validFindingIds, or nodes/relationships from the input.
- NEVER fabricate document IDs, transactions, entities, or amounts.
- NEVER declare fraud; treat circular flows and discrepancies as investigation signals.
- Analyze ONLY authorized business evidence (financial documents, business transactions, operational records). Never reproduce personal phone numbers, personal emails, residential addresses, or private messaging records.`,
      prompt: `Perform cross-source intelligence analysis on Agent 1's structured evidence output.\n\nINPUT:\n${JSON.stringify(compactInput)}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          identifiedPatterns: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                patternId: { type: Type.STRING },
                title: { type: Type.STRING },
                category: {
                  type: Type.STRING,
                  description: 'One of: discrepancy, circular_flow, cash_flow, completeness_gap, corroboration, anomaly',
                },
                description: { type: Type.STRING },
                supportingEvidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                confidencePct: { type: Type.INTEGER },
              },
              required: ['patternId', 'title', 'category', 'description', 'supportingEvidenceIds', 'confidencePct'],
            },
          },
          analyticalObservations: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                observationId: { type: Type.STRING },
                claim: { type: Type.STRING },
                classification: {
                  type: Type.STRING,
                  description: 'One of: verified_fact, supported_inference, assumption, uncertain',
                },
                confidencePct: { type: Type.INTEGER },
                supportingEvidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
                conflictingEvidenceIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: [
                'observationId',
                'claim',
                'classification',
                'confidencePct',
                'supportingEvidenceIds',
                'conflictingEvidenceIds',
              ],
            },
          },
          entityRelationships: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                fromEntityId: { type: Type.STRING },
                toEntityId: { type: Type.STRING },
                relationshipSummary: { type: Type.STRING },
                crossDocumentSources: { type: Type.ARRAY, items: { type: Type.STRING } },
                corroborated: { type: Type.BOOLEAN },
              },
              required: ['fromEntityId', 'toEntityId', 'relationshipSummary', 'crossDocumentSources', 'corroborated'],
            },
          },
          supportingEvidence: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                evidenceId: { type: Type.STRING },
                documentId: { type: Type.STRING },
                summary: { type: Type.STRING },
              },
              required: ['evidenceId', 'documentId', 'summary'],
            },
          },
          contradictoryEvidence: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                topic: { type: Type.STRING },
                sourceA: { type: Type.STRING },
                sourceB: { type: Type.STRING },
                discrepancyDetail: { type: Type.STRING },
                documentIds: { type: Type.ARRAY, items: { type: Type.STRING } },
              },
              required: ['topic', 'sourceA', 'sourceB', 'discrepancyDetail', 'documentIds'],
            },
          },
          confidenceLevels: {
            type: Type.OBJECT,
            properties: {
              overallConfidencePct: { type: Type.INTEGER },
              adequacyOfSupport: {
                type: Type.STRING,
                description: 'One of: adequate, partial, insufficient',
              },
              rationale: { type: Type.STRING },
            },
            required: ['overallConfidencePct', 'adequacyOfSupport', 'rationale'],
          },
          unresolvedQuestions: {
            type: Type.ARRAY,
            items: {
              type: Type.OBJECT,
              properties: {
                question: { type: Type.STRING },
                missingSourceHint: { type: Type.STRING },
              },
              required: ['question', 'missingSourceHint'],
            },
          },
        },
        required: [
          'identifiedPatterns',
          'analyticalObservations',
          'entityRelationships',
          'supportingEvidence',
          'contradictoryEvidence',
          'confidenceLevels',
          'unresolvedQuestions',
        ],
      },
    });

    const allowedCats = ['discrepancy', 'circular_flow', 'cash_flow', 'completeness_gap', 'corroboration', 'anomaly'] as const;
    const allowedClasses = ['verified_fact', 'supported_inference', 'assumption', 'uncertain'] as const;
    const allowedAdequacy = ['adequate', 'partial', 'insufficient'] as const;

    const normalized: IntelligenceAnalysisOutput = {
      agentId: 'intelligence_analyst',
      identifiedPatterns: (data.identifiedPatterns || []).slice(0, 8).map((p, i) => ({
        patternId: p.patternId || `PAT-${i + 1}`,
        title: String(p.title || 'Evidence Pattern'),
        category: allowedCats.includes(p.category as any) ? (p.category as any) : 'anomaly',
        description: String(p.description || ''),
        supportingEvidenceIds: Array.isArray(p.supportingEvidenceIds)
          ? p.supportingEvidenceIds.map(String)
          : [],
        confidencePct: Math.max(0, Math.min(100, Number(p.confidencePct) || 50)),
      })),
      analyticalObservations: (data.analyticalObservations || []).slice(0, 10).map((o, i) => ({
        observationId: o.observationId || `OBS-${i + 1}`,
        claim: String(o.claim || ''),
        classification: allowedClasses.includes(o.classification as any)
          ? (o.classification as any)
          : 'uncertain',
        confidencePct: Math.max(0, Math.min(100, Number(o.confidencePct) || 50)),
        supportingEvidenceIds: Array.isArray(o.supportingEvidenceIds)
          ? o.supportingEvidenceIds.map(String)
          : [],
        conflictingEvidenceIds: Array.isArray(o.conflictingEvidenceIds)
          ? o.conflictingEvidenceIds.map(String)
          : [],
      })),
      entityRelationships: (data.entityRelationships || []).slice(0, 10).map((r) => ({
        fromEntityId: String(r.fromEntityId || ''),
        toEntityId: String(r.toEntityId || ''),
        relationshipSummary: String(r.relationshipSummary || ''),
        crossDocumentSources: Array.isArray(r.crossDocumentSources)
          ? r.crossDocumentSources.map(String)
          : [],
        corroborated: Boolean(r.corroborated),
      })),
      supportingEvidence: (data.supportingEvidence || []).slice(0, 10).map((s) => ({
        evidenceId: String(s.evidenceId || ''),
        documentId: String(s.documentId || ''),
        summary: String(s.summary || ''),
      })),
      contradictoryEvidence: (data.contradictoryEvidence || []).slice(0, 8).map((c) => ({
        topic: String(c.topic || ''),
        sourceA: String(c.sourceA || ''),
        sourceB: String(c.sourceB || ''),
        discrepancyDetail: String(c.discrepancyDetail || ''),
        documentIds: Array.isArray(c.documentIds) ? c.documentIds.map(String) : [],
      })),
      confidenceLevels: {
        overallConfidencePct: Math.max(
          0,
          Math.min(100, Number(data.confidenceLevels?.overallConfidencePct) || 65)
        ),
        adequacyOfSupport: allowedAdequacy.includes(data.confidenceLevels?.adequacyOfSupport as any)
          ? (data.confidenceLevels.adequacyOfSupport as any)
          : 'partial',
        rationale: String(data.confidenceLevels?.rationale || 'Cross-source evaluation completed.'),
      },
      unresolvedQuestions: (data.unresolvedQuestions || []).slice(0, 8).map((u) => ({
        question: String(u.question || ''),
        missingSourceHint: String(u.missingSourceHint || ''),
      })),
    };

    return {
      output: normalized,
      modelUsed,
      retryCount,
      deterministicOpsCount,
      degraded: false,
    };
  } catch (err) {
    // Deterministic fallback preserving strictly grounded observations from Agent 1
    const fallbackOutput: IntelligenceAnalysisOutput = {
      agentId: 'intelligence_analyst',
      identifiedPatterns: agent1Output.contradictions.map((c, idx) => ({
        patternId: `PAT-DET-${idx + 1}`,
        title: c.title,
        category: c.title.toLowerCase().includes('circular') ? 'circular_flow' : 'discrepancy',
        description: c.detail,
        supportingEvidenceIds: c.sourceDocumentIds,
        confidencePct: 80,
      })),
      analyticalObservations: agent1Output.contradictions.map((c, idx) => ({
        observationId: `OBS-DET-${idx + 1}`,
        claim: `${c.title}: ${c.detail}`,
        classification: 'verified_fact',
        confidencePct: 82,
        supportingEvidenceIds: c.sourceDocumentIds,
        conflictingEvidenceIds: [],
      })),
      entityRelationships: agent1Output.relevantRelationships.slice(0, 6).map((e) => ({
        fromEntityId: e.source,
        toEntityId: e.target,
        relationshipSummary: `${e.relationship}: ${e.description}`,
        crossDocumentSources: [e.sourceDocumentId],
        corroborated: e.verificationStatus === 'CORROBORATED',
      })),
      supportingEvidence: agent1Output.extractedInformation.slice(0, 6).map((r) => ({
        evidenceId: r.recordId,
        documentId: r.documentId,
        summary: `${r.fieldLabel}: ${r.normalizedValue ?? 'null (unreadable)'}`,
      })),
      contradictoryEvidence: agent1Output.contradictions.map((c) => ({
        topic: c.title,
        sourceA: c.sourceDocumentIds[0] || 'DOC001',
        sourceB: c.sourceDocumentIds[1] || c.sourceDocumentIds[0] || 'DOC002',
        discrepancyDetail: c.detail,
        documentIds: c.sourceDocumentIds,
      })),
      confidenceLevels: {
        overallConfidencePct: agent1Output.confidenceAndVerification.overallConfidencePct,
        adequacyOfSupport: agent1Output.missingEvidence.length > 0 ? 'partial' : 'adequate',
        rationale: 'Synthesized deterministically from Agent 1 graph output after transient LLM error.',
      },
      unresolvedQuestions: agent1Output.missingEvidence.slice(0, 4).map((m) => ({
        question: `What authoritative proof resolves "${m.item}"?`,
        missingSourceHint: m.detail,
      })),
    };

    return {
      output: fallbackOutput,
      modelUsed: 'deterministic-intelligence-fallback',
      retryCount: 2,
      deterministicOpsCount,
      degraded: true,
      error: err instanceof Error ? err.message : 'Agent 2 LLM synthesis failed.',
    };
  }
}
