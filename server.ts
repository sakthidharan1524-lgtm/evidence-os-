import 'dotenv/config';
import express from 'express';
import path from 'path';
import { createServer as createViteServer } from 'vite';
import {
  KAVERI_DOCUMENTS,
  KAVERI_EVIDENCE_EDGES,
  KAVERI_EVIDENCE_NODES,
  KAVERI_FINDINGS,
  KAVERI_TRANSACTION_EDGES,
} from './src/data/kaveriDemoData';
import { suggestMsmeClassification } from './src/data/msmeDocumentTaxonomy';
import { EvidenceDocumentItem } from './src/types/evidenceos';
import { buildEvidenceGraphFromDocuments } from './src/utils/evidenceGraphBuilder';
import { detectDirectedCycles } from './src/utils/financialEngines';
import {
  OCR_LITE_MODEL,
  REASONING_MODEL,
  runInvestigatorAgent,
} from './server/services/geminiService';
import {
  getWorkspaceDocuments,
  getWorkspaceGraph,
  removeWorkspaceDocument,
  updateWorkspaceDocumentClassification,
} from './server/services/documentStore';
import {
  AGENT_REGISTRY_METADATA,
  orchestrateMultiAgentInvestigation,
} from './server/services/multiAgent/orchestrator';
import { getMultiAgentRunById, listMultiAgentRuns } from './server/services/multiAgent/runStore';
import {
  resolveWorkspaceScope,
  RETENTION_POLICY_DAYS,
} from './server/services/privacy/privacyPolicy';
import {
  assertWorkspaceAccess,
  extractActorContext,
} from './server/services/privacy/privacyLayer';
import {
  applyLegacyRecordDisposition,
  getRetentionPolicy,
  listDeletedDocumentIds,
  listLegacyQuarantinedRecords,
  markDocumentDeleted,
  updateRetentionPolicy,
} from './server/services/privacy/legacyMigrationStore';
import {
  addNoteToInvestigationCase,
  correctDatasetRecord,
  createInvestigationCase,
  ensureBranchInitialized,
  getAccountInvestigationDetail,
  getBranchDashboardOverview,
  getBranchEvaluationReport,
  getBranchGraph,
  queryBranchInvestigationCopilot,
  remediateAlertInDataset,
  rerunBranchFraudDetection,
  resetBranchSimulation,
  seedOrResetBranchDataset,
  triggerBranchSimulationScenario,
  updateFraudAlertStatus,
  updateInvestigationCaseStatus,
} from './server/services/branchIntelligenceStore';
import { GraphViewMode, RiskLevel, SimulationScenarioType } from './shared/branchIntelligenceTypes';

const PORT = 3000;
const PYTHON_BACKEND_URL = (process.env.PYTHON_BACKEND_URL || '').trim();
const BACKEND_SERVICE_TOKEN = (process.env.BACKEND_SERVICE_TOKEN || '').trim();
const DEMO_MODE = process.env.DEMO_MODE !== 'false';

/**
 * Optional proxy helper: forwards to external Python FastAPI backend if PYTHON_BACKEND_URL is configured.
 * Returns null if unconfigured or unreachable so the Node BFF handles the request directly.
 */
async function tryProxyPythonBackend(
  endpoint: string,
  method: string,
  body?: unknown
): Promise<{ status: number; data: unknown } | null> {
  if (!PYTHON_BACKEND_URL) return null;
  try {
    const res = await fetch(`${PYTHON_BACKEND_URL.replace(/\/$/, '')}${endpoint}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        ...(BACKEND_SERVICE_TOKEN ? { Authorization: `Bearer ${BACKEND_SERVICE_TOKEN}` } : {}),
      },
      body: body !== undefined ? JSON.stringify(body) : undefined,
      signal: AbortSignal.timeout(4000),
    });
    const data = await res.json();
    return { status: res.status, data };
  } catch {
    return null;
  }
}

async function startServer() {
  const app = express();
  app.use(express.json({ limit: '25mb' }));

  // Health Endpoint (both /health and /api/health)
  const healthHandler = async (_req: express.Request, res: express.Response) => {
    const pyCheck = await tryProxyPythonBackend('/health', 'GET');
    res.json({
      status: 'ok',
      service: 'evidenceos-node-bff',
      demoMode: !pyCheck && DEMO_MODE,
      pythonBackendConfigured: Boolean(PYTHON_BACKEND_URL),
      pythonBackendReachable: Boolean(pyCheck && pyCheck.status === 200),
      privacyLayerEnabled: true,
      whatsappDecommissioned: true,
      geminiModel: OCR_LITE_MODEL,
      geminiReasoningModel: REASONING_MODEL,
      retentionPolicyDays: getRetentionPolicy().defaultRetentionDays || RETENTION_POLICY_DAYS,
      timestamp: new Date().toISOString(),
    });
  };
  app.get('/health', healthHandler);
  app.get('/api/health', healthHandler);

  // Privacy, Retention Policy & Non-Destructive Legacy WhatsApp Quarantine Endpoints
  app.get('/api/v1/privacy/policy', (req, res) => {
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

  app.put('/api/v1/privacy/retention', (req, res) => {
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

  app.get('/api/v1/privacy/legacy-migration', (req, res) => {
    const scope = resolveWorkspaceScope(req);
    const actor = extractActorContext(req.headers as Record<string, unknown>, scope.businessId);
    const access = assertWorkspaceAccess(actor, scope.businessId, 'read');
    if (!access.allowed) return res.status(access.status).json({ error: access.error });
    return res.json({
      businessId: scope.businessId,
      records: listLegacyQuarantinedRecords(scope.businessId),
    });
  });

  app.post('/api/v1/privacy/legacy-migration/:recordId/disposition', (req, res) => {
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

  // Instant MSME Document Classification Suggestion Endpoint
  app.post('/api/v1/documents/classify', (req, res) => {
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

  // Workspace-isolated Documents API
  app.get('/api/v1/documents', async (req, res) => {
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

  app.get('/api/v1/documents/:documentId', async (req, res) => {
    const proxied = await tryProxyPythonBackend(`/api/v1/documents/${req.params.documentId}`, 'GET');
    if (proxied) return res.status(proxied.status).json(proxied.data);
    const scope = resolveWorkspaceScope(req);
    const docs = getWorkspaceDocuments(scope.scopeKey, scope.businessId);
    const found = docs.find((d) => d.id === req.params.documentId);
    if (!found) return res.status(404).json({ error: 'Document not found in this workspace.' });
    return res.json({ businessId: scope.businessId, document: found });
  });

  // Allow user to correct document classification and rebuild evidence graph
  app.patch('/api/v1/documents/:documentId/classification', (req, res) => {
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

  // Authorized document removal + dynamic graph rebuild
  app.delete('/api/v1/documents/:documentId', (req, res) => {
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

  // Verification Findings
  app.get('/api/v1/verification/findings', async (req, res) => {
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

  app.post('/api/v1/verification/run', async (req, res) => {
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

  // Dynamic Workspace-Isolated Graph Endpoints (built from actual uploaded documents)
  app.get('/api/v1/graph/evidence', async (req, res) => {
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

  app.get('/api/v1/graph/transactions', async (req, res) => {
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

  // Stateless on-demand graph builder from client documents
  app.post('/api/v1/graph/build', (req, res) => {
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

  app.post('/api/v1/graph/detect-cycles', async (req, res) => {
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

  // AI Investigator Agent Endpoint
  app.post('/api/v1/investigations/:investigationId/query', async (req, res) => {
    try {
      const queryText = String(req.body?.query || '').trim();
      if (!queryText) {
        return res.status(400).json({ error: 'Investigation query cannot be empty.' });
      }
      if (queryText.length > 1000) {
        return res.status(400).json({ error: 'Investigation query exceeds 1000 character limit.' });
      }
      const mode =
        req.body?.mode === 'fast_lite' || req.body?.mode === 'search_grounded'
          ? req.body.mode
          : 'deep_thinking';

      const investigation = await runInvestigatorAgent({ query: queryText, mode });
      return res.json({ investigation });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'AI Investigator failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Multi-Agent AI Architecture Metadata & Connected EvidenceOS Stats
  app.get('/api/v1/multi-agent/architecture', (_req, res) => {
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

  // Multi-Agent Orchestrated Investigation (Standard JSON response)
  app.post('/api/v1/multi-agent/investigate', async (req, res) => {
    try {
      const queryText = String(req.body?.query || '').trim();
      if (!queryText) {
        return res.status(400).json({ error: 'Investigation query cannot be empty.' });
      }
      if (queryText.length > 1000) {
        return res.status(400).json({ error: 'Investigation query exceeds 1000 character limit.' });
      }

      const runtime = {
        businessId: typeof req.body?.businessId === 'string' ? req.body.businessId : 'kaveri_textiles',
        documents: Array.isArray(req.body?.documents) ? req.body.documents : undefined,
        findings: Array.isArray(req.body?.findings) ? req.body.findings : undefined,
        financialBaseline:
          req.body?.financialBaseline && typeof req.body.financialBaseline === 'object'
            ? req.body.financialBaseline
            : undefined,
      };

      const run = await orchestrateMultiAgentInvestigation({ query: queryText, runtime });
      return res.json({ run });
    } catch (err) {
      const message = err instanceof Error ? err.message : 'Multi-agent orchestration failed.';
      return res.status(500).json({ error: message });
    }
  });

  // Multi-Agent Orchestrated Investigation (Server-Sent Events real-time per-agent progress stream)
  app.post('/api/v1/multi-agent/investigate/stream', async (req, res) => {
    const queryText = String(req.body?.query || '').trim();
    if (!queryText) {
      return res.status(400).json({ error: 'Investigation query cannot be empty.' });
    }
    if (queryText.length > 1000) {
      return res.status(400).json({ error: 'Investigation query exceeds 1000 character limit.' });
    }

    res.setHeader('Content-Type', 'text/event-stream');
    res.setHeader('Cache-Control', 'no-cache');
    res.setHeader('Connection', 'keep-alive');
    res.flushHeaders?.();

    const writeEvent = (eventName: string, payload: unknown) => {
      res.write(`event: ${eventName}\ndata: ${JSON.stringify(payload)}\n\n`);
    };

    try {
      const runtime = {
        businessId: typeof req.body?.businessId === 'string' ? req.body.businessId : 'kaveri_textiles',
        documents: Array.isArray(req.body?.documents) ? req.body.documents : undefined,
        findings: Array.isArray(req.body?.findings) ? req.body.findings : undefined,
        financialBaseline:
          req.body?.financialBaseline && typeof req.body.financialBaseline === 'object'
            ? req.body.financialBaseline
            : undefined,
      };

      const run = await orchestrateMultiAgentInvestigation({
        query: queryText,
        runtime,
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

  // Persisted Multi-Agent Execution History
  app.get('/api/v1/multi-agent/runs', (req, res) => {
    const businessId = typeof req.query.businessId === 'string' ? req.query.businessId : undefined;
    return res.json({ runs: listMultiAgentRuns(businessId) });
  });

  app.get('/api/v1/multi-agent/runs/:runId', (req, res) => {
    const run = getMultiAgentRunById(String(req.params.runId || ''));
    if (!run) {
      return res.status(404).json({ error: 'Multi-agent run not found.' });
    }
    return res.json({ run });
  });

  // ============================================================================
  // FINANCIAL FRAUD INTELLIGENCE NETWORK — COIMBATORE RURAL BANK – DEMO BRANCH
  // ============================================================================

  // 1. Branch Overview, KPIs, Charts, Clusters, Alerts & Metadata
  app.get('/api/v1/branch/overview', (req, res) => {
    const startDate = typeof req.query.startDate === 'string' ? req.query.startDate : undefined;
    const endDate = typeof req.query.endDate === 'string' ? req.query.endDate : undefined;
    const channel = typeof req.query.channel === 'string' ? req.query.channel : undefined;
    const overview = getBranchDashboardOverview({ startDate, endDate, channel });
    const state = ensureBranchInitialized();
    return res.json({
      ...overview,
      cases: state.cases,
      activeSimulation: state.activeSimulation,
      simulationHistory: state.simulationHistory,
    });
  });

  // 2. Seed / Generate Demo Bank Dataset (Idempotent unless forceReset=true)
  app.post('/api/v1/branch/seed', (req, res) => {
    const forceReset = Boolean(req.body?.forceReset);
    const seed = typeof req.body?.seed === 'number' ? req.body.seed : undefined;
    const transactionCount =
      typeof req.body?.transactionCount === 'number' ? req.body.transactionCount : 5000;
    const firestoreSynced = Boolean(req.body?.firestoreSynced);

    const result = seedOrResetBranchDataset({
      seed,
      transactionCount,
      forceReset,
      firestoreSynced,
    });
    const overview = getBranchDashboardOverview();
    return res.json({
      alreadyExisted: result.alreadyExisted,
      message: result.message,
      ...overview,
      cases: result.state.cases,
    });
  });

  // 3. Re-run Deterministic Fraud Detection & Graph Analysis
  app.post('/api/v1/branch/rerun-detection', (_req, res) => {
    const state = rerunBranchFraudDetection();
    const overview = getBranchDashboardOverview();
    return res.json({
      message: `Re-evaluated ${state.analysis.accounts.length.toLocaleString()} accounts and ${state.analysis.transactions.length.toLocaleString()} transactions in ${state.analysis.processingTimeMs}ms.`,
      ...overview,
      cases: state.cases,
    });
  });

  // 4. Firestore Sync Payload Endpoint (returns full records for client Firestore batch sync & audit)
  app.get('/api/v1/branch/firestore-payload', (_req, res) => {
    const state = ensureBranchInitialized();
    const investigationNotes = state.cases.flatMap((c) => c.notes || []);
    return res.json({
      branch: state.analysis.branch,
      version: state.version,
      seed: state.seed,
      accounts: state.analysis.accounts,
      merchants: state.analysis.merchants,
      devices: state.analysis.devices,
      beneficiaries: state.analysis.beneficiaries,
      alerts: state.analysis.alerts,
      cases: state.cases,
      investigation_notes: investigationNotes,
      transactions: state.analysis.transactions,
      transactionsSampleForClientBatch: [
        ...state.analysis.transactions.filter((t) => t.is_suspicious),
        ...state.analysis.transactions.filter((t) => !t.is_suspicious).slice(0, 250),
      ],
      totalTransactionsCount: state.analysis.transactions.length,
    });
  });

  // 5. Transaction Network Graph Builder (4 Views)
  app.get('/api/v1/branch/graph', (req, res) => {
    const viewMode = (req.query.viewMode as GraphViewMode) || 'branch_overview';
    const accountId = typeof req.query.accountId === 'string' ? req.query.accountId : undefined;
    const hopDepth =
      typeof req.query.hopDepth === 'string' ? parseInt(req.query.hopDepth, 10) : undefined;
    const sourceAccountId =
      typeof req.query.sourceAccountId === 'string' ? req.query.sourceAccountId : undefined;
    const targetAccountId =
      typeof req.query.targetAccountId === 'string' ? req.query.targetAccountId : undefined;
    const clusterId = typeof req.query.clusterId === 'string' ? req.query.clusterId : undefined;
    const channelFilter =
      typeof req.query.channelFilter === 'string' ? req.query.channelFilter : undefined;
    const minRiskLevel =
      typeof req.query.minRiskLevel === 'string' ? req.query.minRiskLevel : undefined;
    const searchQuery =
      typeof req.query.searchQuery === 'string' ? req.query.searchQuery : undefined;

    const graph = getBranchGraph({
      viewMode,
      accountId,
      hopDepth,
      sourceAccountId,
      targetAccountId,
      clusterId,
      channelFilter,
      minRiskLevel,
      searchQuery,
    });
    return res.json({ graph });
  });

  // 6. Accounts Directory & Paginated Search
  app.get('/api/v1/branch/accounts', (req, res) => {
    const state = ensureBranchInitialized();
    const search = String(req.query.search || '').trim().toLowerCase();
    const typeFilter = String(req.query.type || 'ALL');
    const riskFilter = String(req.query.risk || 'ALL');
    const limit = Math.min(1000, Math.max(10, parseInt(String(req.query.limit || '200'), 10)));

    let list = state.analysis.accounts;
    if (search) {
      list = list.filter(
        (a) =>
          a.account_id.toLowerCase().includes(search) ||
          a.customer_name.toLowerCase().includes(search) ||
          a.city.toLowerCase().includes(search)
      );
    }
    if (typeFilter !== 'ALL') {
      list = list.filter((a) => a.account_type === typeFilter);
    }
    if (riskFilter !== 'ALL') {
      list = list.filter((a) => a.risk_level === riskFilter);
    }

    const sorted = [...list].sort((a, b) => b.risk_score - a.risk_score);
    return res.json({
      totalMatched: sorted.length,
      accounts: sorted.slice(0, limit),
    });
  });

  // 7. Single Account Deep Investigation Workspace
  app.get('/api/v1/branch/accounts/:accountId', (req, res) => {
    const detail = getAccountInvestigationDetail(String(req.params.accountId || '').toUpperCase());
    if (!detail) {
      return res.status(404).json({ error: 'Account not found in Coimbatore Rural Bank – Demo Branch.' });
    }
    return res.json(detail);
  });

  // 8. Single Transaction Inspector
  app.get('/api/v1/branch/transactions/:transactionId', (req, res) => {
    const state = ensureBranchInitialized();
    const txId = String(req.params.transactionId || '').toUpperCase();
    const tx = state.analysis.transactions.find((t) => t.transaction_id === txId);
    if (!tx) {
      return res.status(404).json({ error: 'Transaction not found.' });
    }
    const sender = state.analysis.accounts.find((a) => a.account_id === tx.sender_account_id);
    const receiver = state.analysis.accounts.find((a) => a.account_id === tx.receiver_account_id);
    const merchant = tx.merchant_id
      ? state.analysis.merchants.find((m) => m.merchant_id === tx.merchant_id)
      : null;
    const device = state.analysis.devices.find((d) => d.device_id === tx.device_id);
    return res.json({
      transaction: tx,
      sender,
      receiver,
      merchant,
      device,
    });
  });

  // 9. Merchant Intelligence Directory & Inspector
  app.get('/api/v1/branch/merchants', (req, res) => {
    const state = ensureBranchInitialized();
    const search = String(req.query.search || '').trim().toLowerCase();
    const riskFilter = String(req.query.risk || 'ALL');
    let list = state.analysis.merchants;
    if (search) {
      list = list.filter(
        (m) =>
          m.merchant_id.toLowerCase().includes(search) ||
          m.merchant_name.toLowerCase().includes(search) ||
          m.category.toLowerCase().includes(search) ||
          m.settlement_account_id.toLowerCase().includes(search)
      );
    }
    if (riskFilter !== 'ALL') {
      list = list.filter((m) => m.risk_level === riskFilter);
    }
    const sorted = [...list].sort(
      (a, b) => b.risk_score - a.risk_score || b.total_volume - a.total_volume
    );
    return res.json({
      totalMerchants: sorted.length,
      merchants: sorted,
    });
  });

  // 10. Fraud Intelligence Alerts Register & Status Updates
  app.get('/api/v1/branch/alerts', (_req, res) => {
    const state = ensureBranchInitialized();
    return res.json({
      alerts: state.analysis.alerts,
      clusters: state.analysis.clusters,
    });
  });

  app.patch('/api/v1/branch/alerts/:alertId/status', (req, res) => {
    const status = req.body?.status;
    if (!['OPEN', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED', 'DISMISSED'].includes(status)) {
      return res.status(400).json({ error: 'Invalid alert status.' });
    }
    const updated = updateFraudAlertStatus(String(req.params.alertId || ''), status);
    if (!updated) return res.status(404).json({ error: 'Alert not found.' });
    return res.json({ alert: updated });
  });

  // 10b. Remediate Alert Problem in Dataset (Reverses anomalous txns, restricts mule/settlement accounts, restores ATO victim balance, re-runs graph)
  app.post('/api/v1/branch/alerts/:alertId/remediate', (req, res) => {
    const alertId = String(req.params.alertId || '').trim();
    const analystNote =
      typeof req.body?.analystNote === 'string' ? req.body.analystNote : undefined;
    const result = remediateAlertInDataset({ alertId, analystNote });
    if (!result) {
      return res.status(404).json({ error: 'Alert not found in branch dataset.' });
    }
    const overview = getBranchDashboardOverview();
    return res.json({
      alert: result.alert,
      actionsApplied: result.actionsApplied,
      message: `Remediated ${alertId} in branch dataset: ${result.actionsApplied.join('; ')}`,
      ...overview,
      cases: result.state.cases,
    });
  });

  // 10c. Direct Dataset Record Correction (Edit transaction status/amount/device, account status/KYC/device, or merchant controls & recompute graph)
  app.post('/api/v1/branch/dataset/correct', (req, res) => {
    const entityType = req.body?.entityType;
    const entityId = String(req.body?.entityId || '').trim();
    const updates = req.body?.updates || {};
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;

    if (!['transaction', 'account', 'merchant'].includes(entityType) || !entityId) {
      return res
        .status(400)
        .json({ error: 'Valid entityType (transaction | account | merchant) and entityId are required.' });
    }

    const result = correctDatasetRecord({
      entityType,
      entityId,
      updates,
      reason,
    });

    if (!result) {
      return res.status(404).json({ error: `Record ${entityId} (${entityType}) not found.` });
    }

    const overview = getBranchDashboardOverview();
    return res.json({
      updatedEntity: result.updatedEntity,
      message: result.summary,
      ...overview,
      cases: result.state.cases,
    });
  });

  // 11. Investigation Case Management
  app.get('/api/v1/branch/cases', (_req, res) => {
    const state = ensureBranchInitialized();
    return res.json({ cases: state.cases });
  });

  app.post('/api/v1/branch/cases', (req, res) => {
    const primaryAcc = String(req.body?.primary_account_id || '').trim();
    if (!primaryAcc) {
      return res.status(400).json({ error: 'primary_account_id is required to open a case.' });
    }
    const created = createInvestigationCase({
      title: String(req.body?.title || `Fraud Investigation: ${primaryAcc}`),
      primary_account_id: primaryAcc,
      priority: (req.body?.priority as RiskLevel) || 'High',
      summary: String(req.body?.summary || 'Opened from Fraud Intelligence alert workspace.'),
      assigned_investigator: req.body?.assigned_investigator,
      linked_alert_ids: Array.isArray(req.body?.linked_alert_ids) ? req.body.linked_alert_ids : [],
      linked_account_ids: Array.isArray(req.body?.linked_account_ids)
        ? req.body.linked_account_ids
        : [],
      linked_transaction_ids: Array.isArray(req.body?.linked_transaction_ids)
        ? req.body.linked_transaction_ids
        : [],
    });
    return res.json({ caseRecord: created });
  });

  app.patch('/api/v1/branch/cases/:caseId/status', (req, res) => {
    try {
      const status = req.body?.status;
      if (!['Open', 'Under Review', 'Escalated', 'Resolved', 'Closed'].includes(status)) {
        return res.status(400).json({ error: 'Invalid case status.' });
      }
      const updated = updateInvestigationCaseStatus(
        String(req.params.caseId || ''),
        status,
        req.body?.actor
      );
      if (!updated) return res.status(404).json({ error: 'Case not found.' });
      return res.json({ caseRecord: updated });
    } catch (err) {
      return res.status(400).json({ error: err instanceof Error ? err.message : 'Status update failed.' });
    }
  });

  app.post('/api/v1/branch/cases/:caseId/notes', (req, res) => {
    const noteText = String(req.body?.note_text || '').trim();
    if (!noteText) return res.status(400).json({ error: 'Note text cannot be empty.' });
    const updated = addNoteToInvestigationCase(
      String(req.params.caseId || ''),
      String(req.body?.author || 'Branch Fraud Investigator'),
      noteText
    );
    if (!updated) return res.status(404).json({ error: 'Case not found.' });
    return res.json({ caseRecord: updated });
  });

  // 12. Fraud Simulation Lab (Isolated Sandbox)
  app.post('/api/v1/branch/simulate', (req, res) => {
    const scenarioType = (req.body?.scenarioType as SimulationScenarioType) || 'mule_network';
    const simulation = triggerBranchSimulationScenario(scenarioType);
    return res.json({ simulation });
  });

  app.post('/api/v1/branch/simulate/reset', (_req, res) => {
    resetBranchSimulation();
    return res.json({ status: 'reset', activeSimulation: null });
  });

  // 13. Separate Evaluation & Metrics Engine Report
  app.get('/api/v1/branch/evaluation', (_req, res) => {
    const report = getBranchEvaluationReport();
    return res.json({ report });
  });

  // 14. Grounded AI Investigation Copilot
  app.post('/api/v1/branch/copilot', async (req, res) => {
    try {
      const question = String(req.body?.question || '').trim();
      if (!question) {
        return res.status(400).json({ error: 'Question is required.' });
      }
      const response = await queryBranchInvestigationCopilot({
        question,
        focusAccountId: req.body?.focusAccountId,
        focusAlertId: req.body?.focusAlertId,
      });
      return res.json(response);
    } catch (err) {
      return res.status(500).json({
        error: err instanceof Error ? err.message : 'Investigation Copilot failed.',
      });
    }
  });

  // Vite dev middleware or static dist serving
  if (process.env.NODE_ENV !== 'production') {
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(process.cwd(), 'dist');
    app.use(express.static(distPath));
    app.get('*', (_req, res) => {
      res.sendFile(path.join(distPath, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`EvidenceOS server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
