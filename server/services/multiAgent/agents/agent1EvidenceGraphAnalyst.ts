import { Type } from '@google/genai';
import { EvidenceGraphAnalystOutput } from '../../../../src/types/multiAgent';
import { runStructuredGeminiJson } from '../../geminiService';
import {
  detectEvidenceGapsAndDuplicates,
  EvidenceOSContext,
  selectQuerySeedNodes,
  traverseEvidenceSubgraph,
} from '../evidenceContext';

export interface Agent1Result {
  output: EvidenceGraphAnalystOutput;
  modelUsed: string;
  retryCount: number;
  deterministicOpsCount: number;
  degraded: boolean;
  error?: string;
}

/**
 * Agent 1: Evidence Graph Analyst
 * - Reads and traverses the actual EvidenceOS MultiDiGraph (BFS up to hopDepth).
 * - Traces origin of extracted records, documents, and findings.
 * - Deterministically detects missing completeness fields, duplicate sources, and contradictions.
 * - Uses Gemini structured JSON output to synthesize an evidence-grounded summary strictly from retrieved records.
 */
export async function runAgent1EvidenceGraphAnalyst(params: {
  query: string;
  ctx: EvidenceOSContext;
  hopDepth?: number;
}): Promise<Agent1Result> {
  const { query, ctx } = params;
  const hopDepth = Math.min(3, Math.max(1, params.hopDepth ?? 2));
  let deterministicOpsCount = 0;

  // 1. Deterministic seed selection & BFS multi-hop subgraph traversal
  const seeds = selectQuerySeedNodes(ctx, query);
  deterministicOpsCount += 1;

  const subgraph = traverseEvidenceSubgraph(ctx, seeds.seedNodeIds, hopDepth);
  deterministicOpsCount += 1;

  // 2. Collect all linked documents, extracted records, and findings referenced by the subgraph
  const docIdSet = new Set<string>(seeds.matchedDocIds);
  for (const n of subgraph.nodes) {
    if (n.sourceDocumentId) docIdSet.add(n.sourceDocumentId);
  }
  for (const e of subgraph.edges) {
    if (e.sourceDocumentId) docIdSet.add(e.sourceDocumentId);
  }
  // If subgraph is broad or query asks about overall workspace, ensure all active documents are considered
  if (docIdSet.size < 3) {
    for (const d of ctx.documents) docIdSet.add(d.id);
  }

  const relevantDocs = ctx.documents.filter((d) => docIdSet.has(d.id));
  const relevantRecords = relevantDocs.flatMap((d) => d.records);
  const relevantFindings = ctx.findings.filter(
    (f) =>
      seeds.matchedFindingIds.includes(f.id) ||
      f.sourceDocumentIds.some((id) => docIdSet.has(id)) ||
      f.affectedNodeIds.some((nid) => subgraph.nodes.some((sn) => sn.id === nid))
  );
  deterministicOpsCount += 1;

  // 3. Deterministic missing evidence, duplicate sources & contradiction extraction
  const { missingEvidence, duplicateSources } = detectEvidenceGapsAndDuplicates(ctx);
  const filteredMissing = missingEvidence.filter(
    (m) => !m.documentId || docIdSet.has(m.documentId)
  );
  const contradictions = [
    ...relevantFindings
      .filter((f) => f.evidenceStatus === 'CONTRADICTED' || f.severity === 'Critical')
      .map((f) => ({
        id: f.id,
        title: f.title,
        sourceDocumentIds: f.sourceDocumentIds,
        detail: f.reason,
      })),
    ...subgraph.edges
      .filter((e) => e.relationship === 'CONTRADICTS' || e.isDiscrepancyEdge)
      .filter((e) => !relevantFindings.some((f) => f.affectedEdgeIds.includes(e.id)))
      .map((e) => ({
        id: e.id,
        title: `Graph Discrepancy Edge (${e.source} → ${e.target})`,
        sourceDocumentIds: [e.sourceDocumentId],
        detail: e.description,
      })),
  ];
  deterministicOpsCount += 2;

  const corroboratedNodeCount = subgraph.nodes.filter(
    (n) => n.verificationStatus === 'CORROBORATED'
  ).length;
  const contradictedNodeCount = subgraph.nodes.filter(
    (n) =>
      n.verificationStatus === 'CONTRADICTED' || n.verificationStatus === 'POSSIBLE_ANOMALY'
  ).length;
  const manualReviewRecordCount = relevantRecords.filter((r) => r.needsManualReview).length;
  const missingRequiredFieldCount = filteredMissing.filter(
    (m) => m.severity === 'Critical'
  ).length;

  const baseConfidence = Math.max(
    35,
    Math.min(
      95,
      Math.round(
        82 -
          contradictedNodeCount * 7 -
          manualReviewRecordCount * 4 -
          missingRequiredFieldCount * 6 +
          Math.min(12, corroboratedNodeCount * 2)
      )
    )
  );

  const deterministicOutput: EvidenceGraphAnalystOutput = {
    agentId: 'evidence_graph_analyst',
    queryFocus: query,
    traversalHopDepth: hopDepth,
    relevantNodes: subgraph.nodes.map((n) => ({
      nodeId: n.id,
      label: n.label,
      nodeType: n.nodeType,
      verificationStatus: n.verificationStatus,
      inDegree: n.inDegree,
      outDegree: n.outDegree,
      degreeCentrality: n.degreeCentrality,
      sourceDocumentId: n.sourceDocumentId,
    })),
    relevantRelationships: subgraph.edges.map((e) => ({
      edgeId: e.id,
      source: e.source,
      target: e.target,
      relationship: e.relationship,
      amount: e.amount,
      date: e.date,
      verificationStatus: e.verificationStatus,
      sourceDocumentId: e.sourceDocumentId,
      isCycleEdge: e.isCycleEdge,
      isDiscrepancyEdge: e.isDiscrepancyEdge,
      description: e.description,
    })),
    extractedInformation: relevantRecords.slice(0, 24).map((r) => ({
      recordId: r.recordId,
      documentId: r.documentId,
      fieldLabel: r.fieldLabel,
      normalizedValue: r.correctedValue ?? r.normalizedValue,
      readability: r.readability,
      needsManualReview: r.needsManualReview,
      evidenceText: r.evidenceText,
    })),
    evidenceSourceIds: {
      documentIds: Array.from(docIdSet),
      recordIds: relevantRecords.map((r) => r.recordId),
      findingIds: relevantFindings.map((f) => f.id),
    },
    missingEvidence: filteredMissing.slice(0, 12),
    contradictions,
    duplicateSources,
    confidenceAndVerification: {
      overallConfidencePct: baseConfidence,
      corroboratedNodeCount,
      contradictedNodeCount,
      manualReviewRecordCount,
      missingRequiredFieldCount,
      summary: `Traversed ${subgraph.nodes.length} graph nodes and ${subgraph.edges.length} relationships across ${relevantDocs.length} documents (${corroboratedNodeCount} corroborated nodes, ${contradictedNodeCount} anomaly/contradicted nodes, ${manualReviewRecordCount} manual-review records).`,
    },
    evidenceSummary: `Retrieved ${subgraph.nodes.length} connected nodes, ${subgraph.edges.length} directed relationships, ${relevantRecords.length} structured records, and ${contradictions.length} contradiction/anomaly signal(s) grounded in ${Array.from(docIdSet).join(', ')}.`,
  };

  // 4. Gemini Structured Evidence Summary & Focus Synthesis (strictly constrained to retrieved IDs)
  try {
    const promptPayload = {
      userQuery: query,
      hopDepth,
      nodes: deterministicOutput.relevantNodes.slice(0, 16),
      relationships: deterministicOutput.relevantRelationships.slice(0, 22),
      documents: relevantDocs.map((d) => ({
        id: d.id,
        fileName: d.fileName,
        subcategory: d.subcategory,
        verificationStatus: d.verificationStatus,
        summary: d.extractedSummary,
      })),
      extractedRecords: deterministicOutput.extractedInformation.slice(0, 16),
      contradictions: deterministicOutput.contradictions,
      missingEvidence: deterministicOutput.missingEvidence,
      duplicateSources: deterministicOutput.duplicateSources,
    };

    const { data, modelUsed, retryCount } = await runStructuredGeminiJson<{
      evidenceSummary: string;
      confidenceSummary: string;
      queryFocus: string;
    }>({
      modelPreference: 'lite',
      systemInstruction: `You are Agent 1 (Evidence Graph Analyst) in EvidenceOS.
Your job is to summarize ONLY the actual graph nodes, relationships, authorized business documents, extracted records, missing evidence, duplicates, and contradictions provided in the JSON payload.
STRICT RULES:
1. NEVER invent any document ID, record ID, node ID, entity name, or financial figure not explicitly present in the input JSON.
2. Cite exact document IDs (e.g., DOC001, DOC002) and node/record IDs.
3. Explicitly note missing evidence, unreadable records, and contradictions without declaring fraud.
4. PRIVACY & DATA MINIMISATION: Operate exclusively on authorized business financial, transaction, and operational records. Never request or surface private chat logs or unredacted personal identifiers (personal phones, personal emails, Aadhaar, residential addresses).`,
      prompt: `Produce a concise, structured evidence graph summary answering the analyst's scope.\n\nINPUT GRAPH DATA:\n${JSON.stringify(promptPayload)}`,
      responseSchema: {
        type: Type.OBJECT,
        properties: {
          queryFocus: { type: Type.STRING },
          evidenceSummary: { type: Type.STRING },
          confidenceSummary: { type: Type.STRING },
        },
        required: ['queryFocus', 'evidenceSummary', 'confidenceSummary'],
      },
    });

    if (data.evidenceSummary?.trim()) {
      deterministicOutput.evidenceSummary = data.evidenceSummary.trim();
    }
    if (data.queryFocus?.trim()) {
      deterministicOutput.queryFocus = data.queryFocus.trim();
    }
    if (data.confidenceSummary?.trim()) {
      deterministicOutput.confidenceAndVerification.summary = data.confidenceSummary.trim();
    }

    return {
      output: deterministicOutput,
      modelUsed,
      retryCount,
      deterministicOpsCount,
      degraded: false,
    };
  } catch (err) {
    return {
      output: deterministicOutput,
      modelUsed: 'deterministic-graph-fallback',
      retryCount: 2,
      deterministicOpsCount,
      degraded: true,
      error: err instanceof Error ? err.message : 'Agent 1 Gemini synthesis failed; used deterministic graph output.',
    };
  }
}
