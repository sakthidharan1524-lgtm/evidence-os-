/**
 * Workspace-isolated Express routes:
 * - Privacy, retention policies & legacy migration quarantine
 * - Workspace documents & classification updates
 * - Verification findings & dynamic evidence/transaction graphs
 * - Single-agent & multi-agent AI investigations (JSON + SSE stream)
 */

import { Router } from 'express';
import {
  KAVERI_DOCUMENTS,
  KAVERI_EVIDENCE_EDGES,
  KAVERI_EVIDENCE_NODES,
  KAVERI_FINDINGS,
  KAVERI_TRANSACTION_EDGES,
} from '../../src/data/kaveriDemoData';
import { suggestMsmeClassification } from '../../src/data/msmeDocumentTaxonomy';
import { EvidenceDocumentItem } from '../../src/types/evidenceos';
import { buildEvidenceGraphFromDocuments } from '../../src/utils/evidenceGraphBuilder';
import { detectDirectedCycles } from '../../src/utils/financialEngines';
import {
  OCR_LITE_MODEL,
  REASONING_MODEL,
  runInvestigatorAgent,
} from '../services/geminiService';
import {
  getWorkspaceDocuments,
  getWorkspaceGraph,
  removeWorkspaceDocument,
  updateWorkspaceDocumentClassification,
} from '../services/documentStore';
import {
  AGENT_REGISTRY_METADATA,
  orchestrateMultiAgentInvestigation,
} from '../services/multiAgent/orchestrator';
import { getMultiAgentRunById, listMultiAgentRuns } from '../services/multiAgent/runStore';
import { resolveWorkspaceScope } from '../services/privacy/privacyPolicy';
import { assertWorkspaceAccess, extractActorContext } from '../services/privacy/privacyLayer';
import {
  applyLegacyRecordDisposition,
  getRetentionPolicy,
  listDeletedDocumentIds,
  listLegacyQuarantinedRecords,
  markDocumentDeleted,
  updateRetentionPolicy,
} from '../services/privacy/legacyMigrationStore';

export type PythonProxyFn = (
  endpoint: string,
  method: string,
  body?: unknown
) => Promise<{ status: number; data: unknown } | null>;

/**
 * Validates and extracts a non-empty investigation query bounded to 1,000 chars.
 */
function parseInvestigationQuery(rawQuery: unknown): { query?: string; error?: string } {
  const queryText = String(rawQuery || '').trim();
  if (!queryText) {
    return { error: 'Investigation query cannot be empty.' };
  }
  if (queryText.length > 1000) {
    return { error: 'Investigation query exceeds 1000 character limit.' };
  }
  return { query: queryText };
}

/**
 * Extracts optional multi-agent runtime overrides from a request body.
 */
function extractMultiAgentRuntime(body: Record<string, unknown> | undefined) {
  return {
    businessId: typeof body?.businessId === 'string' ? body.businessId : 'kaveri_textiles',
    documents: Array.isArray(body?.documents) ? body.documents : undefined,
    findings: Array.isArray(body?.findings) ? body.findings : undefined,
    financialBaseline:
      body?.financialBaseline && typeof body.financialBaseline === 'object'
        ? (body.financialBaseline as Record<string, unknown>)
        : undefined,
  };
}

export function createWorkspaceRouter(tryProxyPythonBackend: PythonProxyFn): Router {
  const router = Router();

  // ---------------------------------------------------------------------------
  // Privacy, Retention Policy & Legacy Quarantine Endpoints
  // ---------------------------------------------------------------------------

  router.get('/api/v1/privacy/policy', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'read');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    return res.json({
      businessId: scope.businessId,
      retentionPolicy: getRetentionPolicy(),
      deletedDocumentIds: listDeletedDocumentIds(),
    });
  });

  router.put('/api/v1/privacy/retention', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'manage_policy');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    const nextPolicy = updateRetentionPolicy(
      {
        defaultRetentionDays: req.body?.defaultRetentionDays,
        autoRedactPersonalIdentifiers: req.body?.autoRedactPersonalIdentifiers,
        requireSubmitterAuthorization: req.body?.requireSubmitterAuthorization,
        restrictRawDocumentToPrivilegedRoles: req.body?.restrictRawDocumentToPrivilegedRoles,
      },
      { userId: actor.userId, role: actor.role }
    );
    return res.json({ retentionPolicy: nextPolicy });
  });

  router.get('/api/v1/privacy/legacy-migration', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'read');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    return res.json({
      businessId: scope.businessId,
      records: listLegacyQuarantinedRecords(scope.businessId),
    });
  });

  router.post('/api/v1/privacy/legacy-migration/:recordId/disposition', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'manage_policy');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    const disposition =
      req.body?.disposition === 'purge_authorized'
        ? 'purge_authorized'
        : 'archive_compliance_receipt';
    const updated = applyLegacyRecordDisposition({
      recordId: String(req.params.recordId || ''),
      disposition,
      note: String(req.body?.note || ''),
      actor: { userId: actor.userId, role: actor.role },
    });
    if (!updated) {
      return res.status(404).json({ error: 'Legacy quarantined record not found.' });
    }
    return res.json({ record: updated });
  });

  // ---------------------------------------------------------------------------
  // Workspace-Isolated Documents & Classification Endpoints
  // ---------------------------------------------------------------------------

  router.post('/api/v1/documents/classify', (req, res) => {
    const fileName = String(req.body?.fileName || '').trim();
    const textHint = typeof req.body?.textHint === 'string' ? req.body.textHint : undefined;
    if (!fileName) {
      return res.status(400).json({ error: 'fileName is required for classification suggestion.' });
    }
    const suggestion = suggestMsmeClassification(fileName, textHint);
    return res.json({
      suggestedCategory: suggestion.category,
      suggestedSubcategory: suggestion.subcategory,
      confidence: suggestion.confidencePct,
    });
  });

  router.get('/api/v1/documents', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/documents', 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const documents = getWorkspaceDocuments(scope.scopeKey, scope.businessId);
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      businessId: scope.businessId,
      documents,
    });
  });

  router.get('/api/v1/documents/:documentId', async (req, res) => {
    const proxied = await tryProxyPythonBackend(`/api/v1/documents/${req.params.documentId}`, 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const docs = getWorkspaceDocuments(scope.scopeKey, scope.businessId);
    const found = docs.find((d) => d.id === req.params.documentId);
    if (!found) return res.status(404).json({ error: 'Document not found in this workspace.' });
    return res.json({ businessId: scope.businessId, document: found });
  });

  router.patch('/api/v1/documents/:documentId/classification', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'upload');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });

    const { category, subcategory } = req.body || {};
    if (!category || typeof category !== 'string') {
      return res.status(400).json({ error: 'Valid MSME document category is required.' });
    }
    const updated = updateWorkspaceDocumentClassification(
      scope.scopeKey,
      scope.businessId,
      String(req.params.documentId),
      category,
      typeof subcategory === 'string' ? subcategory : undefined
    );
    if (!updated) {
      return res.status(404).json({ error: 'Document not found in this workspace.' });
    }
    return res.json({
      document: updated.document,
      graphSummary: updated.graph.stats,
    });
  });

  router.delete('/api/v1/documents/:documentId', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'delete');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });

    const docId = String(req.params.documentId);
    const reason = String(req.body?.reason || 'Authorized retention / deletion request');
    const result = removeWorkspaceDocument(scope.scopeKey, scope.businessId, docId);
    markDocumentDeleted(docId, scope.businessId, reason, {
      userId: actor.userId,
      role: actor.role,
    });
    return res.json({
      removed: result.removed,
      documentId: docId,
      graphSummary: result.graph.stats,
    });
  });

  // ---------------------------------------------------------------------------
  // Verification & Workspace Graph Endpoints
  // ---------------------------------------------------------------------------

  router.get('/api/v1/verification/findings', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/verification/findings', 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    const findings =
      scope.businessId === 'kaveri_textiles' ? KAVERI_FINDINGS : graph.reconciliationFindings;
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      businessId: scope.businessId,
      findings,
    });
  });

  router.post('/api/v1/verification/run', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/verification/run', 'POST');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    const findings =
      scope.businessId === 'kaveri_textiles' ? KAVERI_FINDINGS : graph.reconciliationFindings;
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      findingsCount: findings.length,
      findings,
    });
  });

  router.get('/api/v1/graph/evidence', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/graph/evidence', 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      businessId: scope.businessId,
      graphType: 'evidence_knowledge_graph',
      nodes: graph.evidenceNodes,
      edges: graph.evidenceEdges,
      stats: graph.stats,
    });
  });

  router.get('/api/v1/graph/transactions', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/graph/transactions', 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      businessId: scope.businessId,
      graphType: 'financial_transaction_graph',
      nodes: graph.transactionNodes,
      edges: graph.transactionEdges,
      stats: graph.stats,
    });
  });

  router.post('/api/v1/graph/build', (req, res) => {
    const docs = Array.isArray(req.body?.documents)
      ? (req.body.documents as EvidenceDocumentItem[])
      : [];
    const businessName =
      typeof req.body?.businessName === 'string' ? req.body.businessName : undefined;
    const businessId = typeof req.body?.businessId === 'string' ? req.body.businessId : undefined;
    const built = buildEvidenceGraphFromDocuments(docs, {
      fallbackBusinessName: businessName,
      fallbackBusinessId: businessId,
    });
    return res.json(built);
  });

  router.post('/api/v1/graph/detect-cycles', async (req, res) => {
    const proxied = await tryProxyPythonBackend('/api/v1/graph/detect-cycles', 'POST');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const graph = getWorkspaceGraph(scope.scopeKey, scope.businessId);
    const cycles = detectDirectedCycles(graph.transactionEdges, 4);
    return res.json({
      demoMode: scope.businessId === 'kaveri_textiles',
      engine: 'EvidenceOS-CycleDetector (NetworkX-compatible)',
      cycleCount: cycles.length,
      cycles,
    });
  });

  // ---------------------------------------------------------------------------
  // AI Investigator & Multi-Agent Orchestration Endpoints
  // ---------------------------------------------------------------------------

  router.post('/api/v1/investigations/:investigationId/query', async (req, res) => {
    try {
      const parsed = parseInvestigationQuery(req.body?.query);
      if (parsed.error || !parsed.query) {
        return res.status(400).json({ error: parsed.error });
      }
      const mode =
        req.body?.mode === 'fast_lite' || req.body?.mode === 'search_grounded'
          ? req.body.mode
          : 'deep_thinking';

      const investigation = await runInvestigatorAgent({ query: parsed.query, mode });
      return res.json({ investigation });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI Investigator failed.';
      return res.status(500).json({ error: message });
    }
  });

  router.get('/api/v1/multi-agent/architecture', (_req, res) => {
    return res.json({
      orchestratorVersion: 'evidenceos-multi-agent-v1',
      agentCount: AGENT_REGISTRY_METADATA.length,
      agents: AGENT_REGISTRY_METADATA,
      connectedInfrastructure: {
        graphEngine: 'NetworkX-compatible MultiDiGraph (src/utils/graphEngine.ts)',
        cycleDetector: 'Deterministic Directed Cycle Detector (src/utils/financialEngines.ts)',
        reconciliationEngine: 'Deterministic Cross-Document Reconciliation Engine',
        aiModels: {
          fastStructured: OCR_LITE_MODEL,
          reasoning: REASONING_MODEL,
        },
        canonicalCounts: {
          documents: KAVERI_DOCUMENTS.length,
          evidenceNodes: KAVERI_EVIDENCE_NODES.length,
          evidenceEdges: KAVERI_EVIDENCE_EDGES.length,
          transactionEdges: KAVERI_TRANSACTION_EDGES.length,
          findings: KAVERI_FINDINGS.length,
        },
      },
      persistedRunsCount: listMultiAgentRuns().length,
    });
  });

  router.post('/api/v1/multi-agent/investigate', async (req, res) => {
    try {
      const parsed = parseInvestigationQuery(req.body?.query);
      if (parsed.error || !parsed.query) {
        return res.status(400).json({ error: parsed.error });
      }

      const run = await orchestrateMultiAgentInvestigation({
        query: parsed.query,
        runtime: extractMultiAgentRuntime(req.body),
      });
      return res.json({ run });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Multi-agent orchestration failed.';
      return res.status(500).json({ error: message });
    }
  });

  router.post('/api/v1/multi-agent/investigate/stream', async (req, res) => {
    const parsed = parseInvestigationQuery(req.body?.query);
    if (parsed.error || !parsed.query) {
      return res.status(400).json({ error: parsed.error });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (eventName: string, payload: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const run = await orchestrateMultiAgentInvestigation({
        query: parsed.query,
        runtime: extractMultiAgentRuntime(req.body),
        onProgress: (evt) => writeEvent('progress', evt),
      });

      writeEvent('result', { run });
      res.end();
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Multi-agent orchestration failed.';
      writeEvent('error', { error: message });
      res.end();
    }
  });

  router.get('/api/v1/multi-agent/runs', (req, res) => {
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId : undefined;
    return res.json({ runs: listMultiAgentRuns(businessId) });
  });

  router.get('/api/v1/multi-agent/runs/:runId', (req, res) => {
    const run = getMultiAgentRunById(String(req.params.runId || ''));
    if (!run) {
      return res.status(404).json({ error: 'Multi-agent run not found.' });
    }
    return res.json({ run });
  });

  return router;
}
