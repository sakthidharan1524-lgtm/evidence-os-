/**
 * Branch Fraud Intelligence Network Express routes
 * (Coimbatore Rural Bank – Demo Branch):
 * - Overview KPIs, seeding/reset, detection rerun, & Firestore sync payload
 * - 4-mode Transaction Network Graph builder
 * - Accounts, transactions, merchants, alerts, remediation & record corrections
 * - Investigation cases, simulation lab, evaluation engine & grounded AI copilot
 */

import { Router } from 'express';
import { DEFAULT_TRANSACTION_COUNT } from '../../shared/branchDatasetGenerator';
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
} from '../services/branchIntelligenceStore';
import {
  GraphViewMode,
  RiskLevel,
  SimulationScenarioType,
} from '../../shared/branchIntelligenceTypes';

const VALID_ALERT_STATUSES = ['OPEN', 'UNDER_REVIEW', 'ESCALATED', 'RESOLVED', 'DISMISSED'] as const;
const VALID_CASE_STATUSES = ['Open', 'Under Review', 'Escalated', 'Resolved', 'Closed'] as const;
const VALID_CORRECTABLE_ENTITIES = ['transaction', 'account', 'merchant'] as const;

function optionalQueryString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

export function createBranchRouter(): Router {
  const router = Router();

  // 1. Branch Overview, KPIs, Charts, Clusters, Alerts & Metadata
  router.get('/api/v1/branch/overview', (req, res) => {
    const overview = getBranchDashboardOverview({
      startDate: optionalQueryString(req.query.startDate),
      endDate: optionalQueryString(req.query.endDate),
      channel: optionalQueryString(req.query.channel),
    });
    const state = ensureBranchInitialized();
    return res.json({
      ...overview,
      cases: state.cases,
      activeSimulation: state.activeSimulation,
      simulationHistory: state.simulationHistory,
    });
  });

  // 2. Seed / Generate Demo Bank Dataset (Idempotent unless forceReset=true)
  router.post('/api/v1/branch/seed', (req, res) => {
    const forceReset = Boolean(req.body?.forceReset);
    const seed = typeof req.body?.seed === 'number' ? req.body.seed : undefined;
    const transactionCount =
      typeof req.body?.transactionCount === 'number'
        ? req.body.transactionCount
        : DEFAULT_TRANSACTION_COUNT;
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
  router.post('/api/v1/branch/rerun-detection', (_req, res) => {
    const state = rerunBranchFraudDetection();
    const overview = getBranchDashboardOverview();
    return res.json({
      message: `Re-evaluated ${state.analysis.accounts.length.toLocaleString()} accounts and ${state.analysis.transactions.length.toLocaleString()} transactions in ${state.analysis.processingTimeMs}ms.`,
      ...overview,
      cases: state.cases,
    });
  });

  // 4. Firestore Sync Payload Endpoint (returns full records for client Firestore batch sync & audit)
  router.get('/api/v1/branch/firestore-payload', (_req, res) => {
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
  router.get('/api/v1/branch/graph', (req, res) => {
    const viewMode = (req.query.viewMode as GraphViewMode) || 'branch_overview';
    const hopDepth =
      typeof req.query.hopDepth === 'string' ? parseInt(req.query.hopDepth, 10) : undefined;

    const graph = getBranchGraph({
      viewMode,
      accountId: optionalQueryString(req.query.accountId),
      hopDepth,
      sourceAccountId: optionalQueryString(req.query.sourceAccountId),
      targetAccountId: optionalQueryString(req.query.targetAccountId),
      clusterId: optionalQueryString(req.query.clusterId),
      channelFilter: optionalQueryString(req.query.channelFilter),
      minRiskLevel: optionalQueryString(req.query.minRiskLevel),
      searchQuery: optionalQueryString(req.query.searchQuery),
    });
    return res.json({ graph });
  });

  // 6. Accounts Directory & Paginated Search
  router.get('/api/v1/branch/accounts', (req, res) => {
    const state = ensureBranchInitialized();
    const search = String(req.query.search || '').trim().toLowerCase();
    const typeFilter = String(req.query.type || 'ALL');
    const riskFilter = String(req.query.risk || 'ALL');
    const parsedLimit = parseInt(String(req.query.limit || '200'), 10);
    const limit = Math.min(1000, Math.max(10, Number.isNaN(parsedLimit) ? 200 : parsedLimit));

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
  router.get('/api/v1/branch/accounts/:accountId', (req, res) => {
    const detail = getAccountInvestigationDetail(String(req.params.accountId || '').toUpperCase());
    if (!detail) {
      return res
        .status(404)
        .json({ error: 'Account not found in Coimbatore Rural Bank – Demo Branch.' });
    }
    return res.json(detail);
  });

  // 8. Single Transaction Inspector
  router.get('/api/v1/branch/transactions/:transactionId', (req, res) => {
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
  router.get('/api/v1/branch/merchants', (req, res) => {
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
  router.get('/api/v1/branch/alerts', (_req, res) => {
    const state = ensureBranchInitialized();
    return res.json({
      alerts: state.analysis.alerts,
      clusters: state.analysis.clusters,
    });
  });

  router.patch('/api/v1/branch/alerts/:alertId/status', (req, res) => {
    const status = req.body?.status;
    if (!VALID_ALERT_STATUSES.includes(status)) {
      return res.status(400).json({ error: 'Invalid alert status.' });
    }
    const updated = updateFraudAlertStatus(String(req.params.alertId || ''), status);
    if (!updated) return res.status(404).json({ error: 'Alert not found.' });
    return res.json({ alert: updated });
  });

  // 10b. Remediate Alert Problem in Dataset
  router.post('/api/v1/branch/alerts/:alertId/remediate', (req, res) => {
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

  // 10c. Direct Dataset Record Correction
  router.post('/api/v1/branch/dataset/correct', (req, res) => {
    const entityType = req.body?.entityType;
    const entityId = String(req.body?.entityId || '').trim();
    const updates = req.body?.updates || {};
    const reason = typeof req.body?.reason === 'string' ? req.body.reason : undefined;

    if (!VALID_CORRECTABLE_ENTITIES.includes(entityType) || !entityId) {
      return res.status(400).json({
        error: 'Valid entityType (transaction | account | merchant) and entityId are required.',
      });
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
  router.get('/api/v1/branch/cases', (_req, res) => {
    const state = ensureBranchInitialized();
    return res.json({ cases: state.cases });
  });

  router.post('/api/v1/branch/cases', (req, res) => {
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

  router.patch('/api/v1/branch/cases/:caseId/status', (req, res) => {
    try {
      const status = req.body?.status;
      if (!VALID_CASE_STATUSES.includes(status)) {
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
      return res
        .status(400)
        .json({ error: err instanceof Error ? err.message : 'Status update failed.' });
    }
  });

  router.post('/api/v1/branch/cases/:caseId/notes', (req, res) => {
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
  router.post('/api/v1/branch/simulate', (req, res) => {
    const scenarioType = (req.body?.scenarioType as SimulationScenarioType) || 'mule_network';
    const simulation = triggerBranchSimulationScenario(scenarioType);
    return res.json({ simulation });
  });

  router.post('/api/v1/branch/simulate/reset', (_req, res) => {
    resetBranchSimulation();
    return res.json({ status: 'reset', activeSimulation: null });
  });

  // 13. Separate Evaluation & Metrics Engine Report
  router.get('/api/v1/branch/evaluation', (_req, res) => {
    const report = getBranchEvaluationReport();
    return res.json({ report });
  });

  // 14. Grounded AI Investigation Copilot
  router.post('/api/v1/branch/copilot', async (req, res) => {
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

  return router;
}
