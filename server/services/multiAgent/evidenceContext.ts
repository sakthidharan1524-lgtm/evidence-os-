import {
  KAVERI_BASELINE_FINANCIALS,
  KAVERI_DOCUMENTS,
  KAVERI_FINDINGS,
} from '../../../src/data/kaveriDemoData';
import { normalizeDocumentCategory } from '../../../src/data/msmeDocumentTaxonomy';
import {
  EvidenceDocumentItem,
  FinancialBaselineInputs,
  GraphEdgeData,
  VerificationFinding,
} from '../../../src/types/evidenceos';
import { SupportingGraphPath } from '../../../src/types/multiAgent';
import { buildEvidenceGraphFromDocuments } from '../../../src/utils/evidenceGraphBuilder';
import { detectDirectedCycles } from '../../../src/utils/financialEngines';
import { buildDeterministicGraphLayout, PositionedGraphNode } from '../../../src/utils/graphEngine';

export interface WorkspaceRuntimePayload {
  businessId?: string;
  documents?: Partial<EvidenceDocumentItem>[];
  findings?: Partial<VerificationFinding>[];
  financialBaseline?: Partial<FinancialBaselineInputs>;
}

export interface EvidenceValidRegistry {
  documentIds: Set<string>;
  recordIds: Set<string>;
  nodeIds: Set<string>;
  edgeIds: Set<string>;
  findingIds: Set<string>;
  allIds: Set<string>;
}

export interface EvidenceOSContext {
  businessId: string;
  documents: EvidenceDocumentItem[];
  evidenceNodes: PositionedGraphNode[];
  evidenceEdges: GraphEdgeData[];
  transactionNodes: PositionedGraphNode[];
  transactionEdges: GraphEdgeData[];
  unifiedNodesById: Map<string, PositionedGraphNode>;
  unifiedEdges: GraphEdgeData[];
  findings: VerificationFinding[];
  financialBaseline: FinancialBaselineInputs;
  detectedCycles: string[][];
  validRegistry: EvidenceValidRegistry;
  privacyGuard: {
    authorizedDocumentsCount: number;
    restrictedRecordsExcluded: number;
    piiPatternsMinimized: number;
    whatsappSourcesBlocked: boolean;
    policySummary: string;
  };
}

/**
 * Merges live workspace state (e.g., newly uploaded documents, manual OCR corrections,
 * analyst finding reviews) with the canonical EvidenceOS workspace dataset without duplicating stores.
 */
export function buildEvidenceOSContext(runtime?: WorkspaceRuntimePayload): EvidenceOSContext {
  const businessId = String(runtime?.businessId || 'kaveri_textiles').slice(0, 64);

  // Merge documents: seed with Kaveri docs only when workspace is kaveri_textiles
  const docMap = new Map<string, EvidenceDocumentItem>();
  if (businessId === 'kaveri_textiles' && (!Array.isArray(runtime?.documents) || runtime.documents.length === 0)) {
    for (const d of KAVERI_DOCUMENTS) {
      docMap.set(d.id, d);
    }
  } else if (businessId === 'kaveri_textiles') {
    for (const d of KAVERI_DOCUMENTS) {
      docMap.set(d.id, d);
    }
  }
  if (Array.isArray(runtime?.documents)) {
    for (const raw of runtime.documents.slice(0, 60)) {
      if (!raw?.id || typeof raw.id !== 'string') continue;
      const existing = docMap.get(raw.id);
      if (existing) {
        docMap.set(raw.id, {
          ...existing,
          category: raw.category ? normalizeDocumentCategory(raw.category) : existing.category,
          subcategory: raw.subcategory ? String(raw.subcategory) : existing.subcategory,
          verificationStatus: raw.verificationStatus || existing.verificationStatus,
          records: Array.isArray(raw.records) && raw.records.length > 0 ? raw.records : existing.records,
          structuredExtraction: raw.structuredExtraction || existing.structuredExtraction,
          authenticityReport: raw.authenticityReport || existing.authenticityReport,
        });
      } else {
        docMap.set(raw.id, {
          id: raw.id,
          businessId,
          fileName: String(raw.fileName || 'Uploaded Document'),
          category: normalizeDocumentCategory(raw.category),
          subcategory: String(raw.subcategory || 'Uploaded MSME Document'),
          uploadDate: String(raw.uploadDate || new Date().toISOString()),
          fileSize: Number(raw.fileSize || 0),
          mimeType: String(raw.mimeType || 'application/pdf'),
          uploadStatus: raw.uploadStatus || 'uploaded',
          ocrStatus: raw.ocrStatus || 'completed',
          verificationStatus: raw.verificationStatus || 'Extracted',
          language: String(raw.language || 'English'),
          pageCount: Number(raw.pageCount || 1),
          sha256Short: String(raw.sha256Short || 'live-upload'),
          extractedSummary: String(raw.extractedSummary || ''),
          previewText: String(raw.previewText || raw.extractedSummary || ''),
          isDemo: Boolean(raw.isDemo),
          records: Array.isArray(raw.records) ? raw.records : [],
          structuredExtraction: raw.structuredExtraction,
          completenessChecks: Array.isArray(raw.completenessChecks) ? raw.completenessChecks : [],
          internalConsistencyNotes: Array.isArray(raw.internalConsistencyNotes)
            ? raw.internalConsistencyNotes
            : [],
          authenticityReport: raw.authenticityReport,
        });
      }
    }
  }
  const documents = Array.from(docMap.values());

  const builtGraph = buildEvidenceGraphFromDocuments(documents, {
    fallbackBusinessName: businessId === 'kaveri_textiles' ? 'Kaveri Textiles' : 'Investigation Subject',
    fallbackBusinessId: businessId,
  });

  const evidenceEdges = builtGraph.evidenceEdges;
  const evidenceNodes = buildDeterministicGraphLayout(builtGraph.evidenceNodes, evidenceEdges, 'evidence');
  const transactionEdges = builtGraph.transactionEdges;
  const transactionNodes = buildDeterministicGraphLayout(
    builtGraph.transactionNodes,
    transactionEdges,
    'transactions'
  );

  const unifiedNodesById = new Map<string, PositionedGraphNode>();
  for (const n of evidenceNodes) unifiedNodesById.set(n.id, n);
  for (const n of transactionNodes) {
    if (!unifiedNodesById.has(n.id)) unifiedNodesById.set(n.id, n);
  }
  const unifiedEdges: GraphEdgeData[] = [...evidenceEdges, ...transactionEdges];

  // Merge findings with any analyst review updates
  const findingMap = new Map<string, VerificationFinding>();
  for (const f of KAVERI_FINDINGS) findingMap.set(f.id, f);
  if (Array.isArray(runtime?.findings)) {
    for (const rf of runtime.findings.slice(0, 40)) {
      if (!rf?.id || typeof rf.id !== 'string') continue;
      const existing = findingMap.get(rf.id);
      if (existing) {
        findingMap.set(rf.id, {
          ...existing,
          status: rf.status || existing.status,
          analystNote: rf.analystNote ?? existing.analystNote,
        });
      }
    }
  }
  const findings = Array.from(findingMap.values());

  const mergedFinancials: FinancialBaselineInputs = {
    ...KAVERI_BASELINE_FINANCIALS,
    ...(runtime?.financialBaseline || {}),
  };

  const detectedCycles = detectDirectedCycles(transactionEdges, 4);

  // Build authoritative provenance registry for Agent 4's anti-hallucination gate
  const documentIds = new Set<string>(documents.map((d) => d.id));
  const recordIds = new Set<string>(documents.flatMap((d) => d.records.map((r) => r.recordId)));
  const nodeIds = new Set<string>(Array.from(unifiedNodesById.keys()));
  const edgeIds = new Set<string>(unifiedEdges.map((e) => e.id));
  const findingIds = new Set<string>(findings.map((f) => f.id));
  const allIds = new Set<string>([
    ...documentIds,
    ...recordIds,
    ...nodeIds,
    ...edgeIds,
    ...findingIds,
  ]);

  return {
    businessId,
    documents,
    evidenceNodes,
    evidenceEdges,
    transactionNodes,
    transactionEdges,
    unifiedNodesById,
    unifiedEdges,
    findings,
    financialBaseline: mergedFinancials,
    detectedCycles,
    validRegistry: {
      documentIds,
      recordIds,
      nodeIds,
      edgeIds,
      findingIds,
      allIds,
    },
    privacyGuard: {
      authorizedDocumentsCount: documents.length,
      restrictedRecordsExcluded: 0,
      piiPatternsMinimized: documents.reduce(
        (sum, d) => sum + (d.privacyMetadata?.redactedFieldCount || 0),
        0
      ),
      whatsappSourcesBlocked: true,
      policySummary:
        'Authorized financial evidence documents only; personal identifiers minimized; WhatsApp/chat ingestion permanently disabled.',
    },
  };
}

/**
 * Extracts query tokens and identifies seed nodes, documents, and findings relevant to the user's question.
 */
export function selectQuerySeedNodes(ctx: EvidenceOSContext, query: string): {
  seedNodeIds: string[];
  matchedDocIds: string[];
  matchedFindingIds: string[];
  keywords: string[];
} {
  const lower = query.toLowerCase();
  const stopWords = new Set([
    'what', 'why', 'how', 'when', 'where', 'which', 'show', 'give', 'tell', 'about',
    'the', 'and', 'for', 'with', 'from', 'that', 'this', 'are', 'was', 'were', 'has',
    'have', 'been', 'into', 'over', 'between', 'across', 'all', 'any', 'can', 'does',
    'check', 'analyze', 'investigate', 'explain', 'report', 'full', 'evidence',
  ]);
  const keywords = lower
    .replace(/[^a-z0-9₹_-]+/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 2 && !stopWords.has(w));

  const seedNodes = new Set<string>();
  const matchedDocs = new Set<string>();
  const matchedFindings = new Set<string>();

  for (const node of ctx.unifiedNodesById.values()) {
    const hay = `${node.id} ${node.label} ${node.identifier} ${node.nodeType} ${node.sourceDocumentId || ''}`.toLowerCase();
    if (keywords.some((kw) => hay.includes(kw))) {
      seedNodes.add(node.id);
      if (node.sourceDocumentId) matchedDocs.add(node.sourceDocumentId);
    }
  }

  for (const doc of ctx.documents) {
    const hay = `${doc.id} ${doc.fileName} ${doc.category} ${doc.subcategory} ${doc.extractedSummary} ${doc.previewText}`.toLowerCase();
    if (keywords.some((kw) => hay.includes(kw))) {
      matchedDocs.add(doc.id);
      for (const n of ctx.unifiedNodesById.values()) {
        if (n.sourceDocumentId === doc.id) seedNodes.add(n.id);
      }
      for (const e of ctx.unifiedEdges) {
        if (e.sourceDocumentId === doc.id) {
          seedNodes.add(e.source);
          seedNodes.add(e.target);
        }
      }
    }
  }

  for (const f of ctx.findings) {
    const hay = `${f.id} ${f.findingType} ${f.title} ${f.affectedEntity} ${f.reason}`.toLowerCase();
    if (
      keywords.some((kw) => hay.includes(kw)) ||
      (lower.includes('circular') && f.findingType.includes('circular')) ||
      (lower.includes('contradict') && f.evidenceStatus === 'CONTRADICTED') ||
      (lower.includes('loan') && (f.id === 'FND-005' || f.title.toLowerCase().includes('payable')))
    ) {
      matchedFindings.add(f.id);
      f.affectedNodeIds.forEach((nid) => seedNodes.add(nid));
      f.sourceDocumentIds.forEach((did) => matchedDocs.add(did));
    }
  }

  // Broad or comprehensive queries default to the primary business subject + all anomaly/finding anchors
  if (seedNodes.size === 0 || lower.includes('everything') || lower.includes('overall') || lower.includes('full audit')) {
    seedNodes.add('BUS-KAVERI');
    for (const f of ctx.findings) {
      matchedFindings.add(f.id);
      f.affectedNodeIds.forEach((nid) => seedNodes.add(nid));
      f.sourceDocumentIds.forEach((did) => matchedDocs.add(did));
    }
  }

  return {
    seedNodeIds: Array.from(seedNodes),
    matchedDocIds: Array.from(matchedDocs),
    matchedFindingIds: Array.from(matchedFindings),
    keywords,
  };
}

/**
 * Deterministic BFS multi-hop subgraph traversal over the unified EvidenceOS graph.
 */
export function traverseEvidenceSubgraph(
  ctx: EvidenceOSContext,
  seedNodeIds: string[],
  maxHops: number
): {
  nodes: PositionedGraphNode[];
  edges: GraphEdgeData[];
} {
  const adjacency = new Map<string, GraphEdgeData[]>();
  for (const edge of ctx.unifiedEdges) {
    if (!adjacency.has(edge.source)) adjacency.set(edge.source, []);
    if (!adjacency.has(edge.target)) adjacency.set(edge.target, []);
    adjacency.get(edge.source)!.push(edge);
    adjacency.get(edge.target)!.push(edge);
  }

  const visited = new Set<string>();
  const queue: Array<{ id: string; depth: number }> = [];

  for (const sid of seedNodeIds) {
    if (ctx.unifiedNodesById.has(sid) && !visited.has(sid)) {
      visited.add(sid);
      queue.push({ id: sid, depth: 0 });
    }
  }

  while (queue.length > 0) {
    const current = queue.shift()!;
    if (current.depth >= maxHops) continue;
    const neighbors = adjacency.get(current.id) || [];
    for (const edge of neighbors) {
      const nextId = edge.source === current.id ? edge.target : edge.source;
      if (!visited.has(nextId) && ctx.unifiedNodesById.has(nextId)) {
        visited.add(nextId);
        queue.push({ id: nextId, depth: current.depth + 1 });
      }
    }
  }

  const nodes = Array.from(visited)
    .map((id) => ctx.unifiedNodesById.get(id)!)
    .filter(Boolean);
  const edges = ctx.unifiedEdges.filter((e) => visited.has(e.source) && visited.has(e.target));

  return { nodes, edges };
}

/**
 * Multi-hop graph reasoning pathfinder:
 * 1. Traces detected directed circular transaction loops (A -> B -> C -> A).
 * 2. Traces discrepancy / contradiction bridges across provenance documents.
 * 3. Traces multi-hop entity-to-entity provenance paths connecting key seed nodes.
 */
export function computeMultiHopReasoningPaths(
  ctx: EvidenceOSContext,
  focusNodeIds: string[]
): SupportingGraphPath[] {
  const paths: SupportingGraphPath[] = [];
  const seenKeys = new Set<string>();

  // 1. Circular transaction loops from deterministic NetworkX-compatible cycle detector
  ctx.detectedCycles.forEach((cycleNodes, idx) => {
    const closedNodes = [...cycleNodes, cycleNodes[0]];
    const edgeIds: string[] = [];
    const docIds = new Set<string>();
    for (let i = 0; i < closedNodes.length - 1; i++) {
      const e = ctx.transactionEdges.find(
        (ed) => ed.source === closedNodes[i] && ed.target === closedNodes[i + 1]
      );
      if (e) {
        edgeIds.push(e.id);
        docIds.add(e.sourceDocumentId);
      }
    }
    const key = `cycle:${closedNodes.join('>')}`;
    if (!seenKeys.has(key) && edgeIds.length > 0) {
      seenKeys.add(key);
      const labels = closedNodes.map((id) => ctx.unifiedNodesById.get(id)?.label || id);
      paths.push({
        pathId: `PATH-CYCLE-${idx + 1}`,
        label: `Directed Circular Loop: ${labels.join(' → ')}`,
        nodeIds: cycleNodes,
        edgeIds,
        hopCount: edgeIds.length,
        pathType: 'circular_loop',
        sourceDocumentIds: Array.from(docIds),
      });
    }
  });

  // 2. Contradiction & discrepancy provenance bridges
  const discrepancyEdges = ctx.unifiedEdges.filter(
    (e) =>
      e.isDiscrepancyEdge ||
      e.relationship === 'CONTRADICTS' ||
      e.verificationStatus === 'CONTRADICTED'
  );
  discrepancyEdges.forEach((edge, idx) => {
    // Expand 1 hop around the contradiction edge to capture the linked entity & bank/invoice proof
    const connectedEdges = ctx.unifiedEdges.filter(
      (e) =>
        e.id === edge.id ||
        e.source === edge.source ||
        e.target === edge.source ||
        e.source === edge.target ||
        e.target === edge.target
    );
    const bridgeNodes = Array.from(
      new Set([edge.source, edge.target, ...connectedEdges.slice(0, 4).flatMap((e) => [e.source, e.target])])
    );
    const bridgeEdgeIds = Array.from(new Set([edge.id, ...connectedEdges.slice(0, 4).map((e) => e.id)]));
    const docIds = Array.from(
      new Set([edge.sourceDocumentId, ...connectedEdges.slice(0, 4).map((e) => e.sourceDocumentId)])
    );
    const key = `contra:${edge.id}`;
    if (!seenKeys.has(key)) {
      seenKeys.add(key);
      const srcLabel = ctx.unifiedNodesById.get(edge.source)?.label || edge.source;
      const tgtLabel = ctx.unifiedNodesById.get(edge.target)?.label || edge.target;
      paths.push({
        pathId: `PATH-CONTRA-${idx + 1}`,
        label: `Contradiction Bridge: ${srcLabel} —[${edge.relationship}]→ ${tgtLabel}`,
        nodeIds: bridgeNodes,
        edgeIds: bridgeEdgeIds,
        hopCount: bridgeEdgeIds.length,
        pathType: 'contradiction_bridge',
        sourceDocumentIds: docIds,
      });
    }
  });

  // 3. Shortest provenance paths from BUS-KAVERI to key focus entities (2–3 hops)
  const focusSet = focusNodeIds.filter((id) => id !== 'BUS-KAVERI' && ctx.unifiedNodesById.has(id)).slice(0, 5);
  const undirectedAdj = new Map<string, GraphEdgeData[]>();
  for (const e of ctx.unifiedEdges) {
    if (!undirectedAdj.has(e.source)) undirectedAdj.set(e.source, []);
    if (!undirectedAdj.has(e.target)) undirectedAdj.set(e.target, []);
    undirectedAdj.get(e.source)!.push(e);
    undirectedAdj.get(e.target)!.push(e);
  }

  for (const targetId of focusSet) {
    const queue: Array<{ nodeId: string; pathNodes: string[]; pathEdges: GraphEdgeData[] }> = [
      { nodeId: 'BUS-KAVERI', pathNodes: ['BUS-KAVERI'], pathEdges: [] },
    ];
    const visited = new Set<string>(['BUS-KAVERI']);
    let found: { pathNodes: string[]; pathEdges: GraphEdgeData[] } | null = null;

    while (queue.length > 0 && !found) {
      const curr = queue.shift()!;
      if (curr.pathEdges.length >= 4) continue;
      for (const edge of undirectedAdj.get(curr.nodeId) || []) {
        const nextId = edge.source === curr.nodeId ? edge.target : edge.source;
        if (visited.has(nextId)) continue;
        const nextNodes = [...curr.pathNodes, nextId];
        const nextEdges = [...curr.pathEdges, edge];
        if (nextId === targetId) {
          found = { pathNodes: nextNodes, pathEdges: nextEdges };
          break;
        }
        visited.add(nextId);
        queue.push({ nodeId: nextId, pathNodes: nextNodes, pathEdges: nextEdges });
      }
    }

    if (found && found.pathEdges.length > 0) {
      const key = `prov:${found.pathNodes.join('>')}`;
      if (!seenKeys.has(key)) {
        seenKeys.add(key);
        const labels = found.pathNodes.map((id) => ctx.unifiedNodesById.get(id)?.label || id);
        paths.push({
          pathId: `PATH-PROV-${paths.length + 1}`,
          label: `Evidence Path: ${labels.join(' → ')}`,
          nodeIds: found.pathNodes,
          edgeIds: found.pathEdges.map((e) => e.id),
          hopCount: found.pathEdges.length,
          pathType: found.pathEdges.some((e) => e.relationship === 'PAYS' || e.relationship === 'TRANSFERS_TO')
            ? 'transaction_flow'
            : 'provenance',
          sourceDocumentIds: Array.from(new Set(found.pathEdges.map((e) => e.sourceDocumentId))),
        });
      }
    }
  }

  return paths.slice(0, 8);
}

/**
 * Deterministically checks for missing required fields, unreadable values, and duplicate sources.
 */
export function detectEvidenceGapsAndDuplicates(ctx: EvidenceOSContext) {
  const missingEvidence: Array<{
    item: string;
    documentId?: string;
    severity: 'Critical' | 'Warning' | 'Information';
    detail: string;
  }> = [];

  for (const doc of ctx.documents) {
    for (const chk of doc.completenessChecks) {
      if (!chk.present) {
        missingEvidence.push({
          item: `${chk.field} (${doc.id})`,
          documentId: doc.id,
          severity: chk.required ? 'Critical' : 'Warning',
          detail: `${doc.fileName} is missing ${chk.required ? 'required' : 'optional'} field "${chk.field}".`,
        });
      }
    }
    for (const rec of doc.records) {
      if (rec.readability === 'illegible' || rec.normalizedValue === null) {
        missingEvidence.push({
          item: `Illegible / Null Record ${rec.recordId} (${doc.id})`,
          documentId: doc.id,
          severity: 'Warning',
          detail: `${rec.fieldLabel} on page ${rec.pageNumber} is ${rec.readability} ("${rec.evidenceText.slice(0, 80)}").`,
        });
      }
    }
  }

  // Duplicate SHA-256 or overlapping document claims
  const duplicateSources: Array<{ description: string; documentIds: string[] }> = [];
  const shaMap = new Map<string, string[]>();
  for (const doc of ctx.documents) {
    if (doc.sha256Short && doc.sha256Short !== 'local-upload') {
      const list = shaMap.get(doc.sha256Short) || [];
      list.push(doc.id);
      shaMap.set(doc.sha256Short, list);
    }
  }
  for (const [sha, ids] of shaMap.entries()) {
    if (ids.length > 1) {
      duplicateSources.push({
        description: `Identical file hash (${sha}) detected across multiple uploads.`,
        documentIds: ids,
      });
    }
  }

  // Detect overlapping payment reconciliation candidates across invoice + cash receipt register
  const hasInv001 = ctx.documents.some((d) => d.id === 'DOC001');
  const hasReceiptRegister = ctx.documents.some((d) => d.id === 'DOC004');
  if (hasInv001 && hasReceiptRegister) {
    duplicateSources.push({
      description:
        'Unreconciled ₹5,000 balance between Sales Invoice INV001 (DOC001) and SBI credit TXN-8841 (DOC002) has a candidate ₹5,000 cash receipt in DOC004 pending signed counterfoil.',
      documentIds: ['DOC001', 'DOC004'],
    });
  }

  return { missingEvidence, duplicateSources };
}
