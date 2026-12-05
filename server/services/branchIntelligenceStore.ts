/**
 * EvidenceOS — Server-Side Branch Intelligence Store
 *
 * Coordinates the Coimbatore Commercial Bank – RS Puram Branch runtime state,
 * deterministic fraud analysis, case workflows, isolated simulations, and
 * delegates case seeding, dataset remediation, and Copilot synthesis to focused
 * domain services under `server/services/branch/`.
 */

import {
  DEFAULT_DATASET_SEED,
  DEFAULT_TRANSACTION_COUNT,
  DEMO_BRANCH_ID,
  DEMO_BRANCH_NAME,
  DEMO_DATASET_VERSION,
  GeneratedBranchDataset,
  generateSyntheticBankDataset,
} from '../../shared/branchDatasetGenerator';
import {
  BankAccountRecord,
  BankTransactionRecord,
  BranchDashboardMetrics,
  BranchGraphPayload,
  EvaluationMetricsReport,
  FraudAlertRecord,
  GraphViewMode,
  InvestigationCaseRecord,
  InvestigationNoteRecord,
  MerchantRecord,
  RiskLevel,
  SimulationRunResult,
  SimulationScenarioType,
} from '../../shared/branchIntelligenceTypes';
import {
  buildBranchGraphPayload,
  computeBranchDashboardMetrics,
  FraudAnalysisOutput,
  runFraudDetectionEngine,
  runIsolatedFraudSimulation,
} from '../../shared/fraudDetectionEngine';
import { evaluateFraudDetectionPerformance } from '../../shared/fraudEvaluationEngine';
import { createInitialCases } from './branch/initialCases';
import {
  applyAlertRemediationToDataset,
  applyRecordCorrectionToDataset,
  type DatasetRecordCorrectionParams,
} from './branch/remediationService';
import {
  executeBranchInvestigationCopilot,
  type CopilotQueryParams,
  type CopilotQueryResult,
} from './branch/copilotService';

export interface BranchRuntimeState {
  isSeeded: boolean;
  seed: number;
  version: string;
  lastSeededAt: string;
  lastDetectionRunAt: string;
  firestoreSynced: boolean;
  firestoreCollectionCounts: Record<string, number>;
  rawDataset: GeneratedBranchDataset;
  analysis: FraudAnalysisOutput;
  cases: InvestigationCaseRecord[];
  activeSimulation: SimulationRunResult | null;
  simulationHistory: SimulationRunResult[];
  remediatedAlerts: Record<string, FraudAlertRecord>;
}

let branchState: BranchRuntimeState | null = null;

export function ensureBranchInitialized(): BranchRuntimeState {
  if (branchState) return branchState;
  return seedOrResetBranchDataset({
    seed: DEFAULT_DATASET_SEED,
    transactionCount: DEFAULT_TRANSACTION_COUNT,
    forceReset: true,
  }).state;
}

export function seedOrResetBranchDataset(params?: {
  seed?: number;
  transactionCount?: number;
  forceReset?: boolean;
  firestoreSynced?: boolean;
}): {
  alreadyExisted: boolean;
  message: string;
  state: BranchRuntimeState;
} {
  const seed = params?.seed ?? DEFAULT_DATASET_SEED;
  const txCount = params?.transactionCount ?? DEFAULT_TRANSACTION_COUNT;

  if (branchState && branchState.isSeeded && !params?.forceReset) {
    if (params?.firestoreSynced) {
      branchState.firestoreSynced = true;
    }
    return {
      alreadyExisted: true,
      message: `Dataset ${branchState.version} is already seeded in ${DEMO_BRANCH_NAME}. Use "Reset & Reseed" to regenerate.`,
      state: branchState,
    };
  }

  const rawDataset = generateSyntheticBankDataset(seed, txCount);
  const analysis = runFraudDetectionEngine({
    branch: rawDataset.branch,
    accounts: rawDataset.accounts,
    merchants: rawDataset.merchants,
    devices: rawDataset.devices,
    beneficiaries: rawDataset.beneficiaries,
    transactions: rawDataset.transactions,
  });

  const cases = createInitialCases(analysis.alerts);
  const now = new Date().toISOString();

  branchState = {
    isSeeded: true,
    seed,
    version: DEMO_DATASET_VERSION,
    lastSeededAt: now,
    lastDetectionRunAt: now,
    firestoreSynced: Boolean(params?.firestoreSynced),
    firestoreCollectionCounts: {
      branches: 1,
      accounts: analysis.accounts.length,
      transactions: analysis.transactions.length,
      merchants: analysis.merchants.length,
      beneficiaries: analysis.beneficiaries.length,
      devices: analysis.devices.length,
      fraud_alerts: analysis.alerts.length,
      investigations: cases.length,
      investigation_notes: cases.reduce((s, c) => s + c.notes.length, 0),
      simulation_runs: 0,
      dataset_metadata: 1,
    },
    rawDataset,
    analysis,
    cases,
    activeSimulation: null,
    simulationHistory: [],
    remediatedAlerts: {},
  };

  return {
    alreadyExisted: false,
    message: `Successfully generated and analysed ${analysis.accounts.length.toLocaleString()} accounts, ${analysis.transactions.length.toLocaleString()} transactions, ${analysis.merchants.length} merchants, and ${analysis.devices.length} devices for ${DEMO_BRANCH_NAME}.`,
    state: branchState,
  };
}

export function rerunBranchFraudDetection(): BranchRuntimeState {
  const state = ensureBranchInitialized();
  const prevStatusById = new Map<string, FraudAlertRecord>();
  for (const al of state.analysis.alerts) {
    prevStatusById.set(al.alert_id, al);
  }

  const nextAnalysis = runFraudDetectionEngine({
    branch: state.rawDataset.branch,
    accounts: state.rawDataset.accounts,
    merchants: state.rawDataset.merchants,
    devices: state.rawDataset.devices,
    beneficiaries: state.rawDataset.beneficiaries,
    transactions: state.rawDataset.transactions,
  });

  // Preserve custom statuses or merge remediated alerts so fixed problems stay visible in the "Cleared / Fixed" filter
  const mergedAlerts: FraudAlertRecord[] = [];
  const seenIds = new Set<string>();

  for (const al of nextAnalysis.alerts) {
    const remediated = state.remediatedAlerts[al.alert_id];
    if (remediated) {
      mergedAlerts.push(remediated);
      seenIds.add(al.alert_id);
      continue;
    }
    const prev = prevStatusById.get(al.alert_id);
    if (prev && prev.status !== 'OPEN') {
      al.status = prev.status;
      al.resolution_note = prev.resolution_note;
      al.remediated_at = prev.remediated_at;
      al.remediation_actions_applied = prev.remediation_actions_applied;
    }
    mergedAlerts.push(al);
    seenIds.add(al.alert_id);
  }

  for (const [remId, remAlert] of Object.entries(state.remediatedAlerts)) {
    if (!seenIds.has(remId)) {
      mergedAlerts.push(remAlert);
      seenIds.add(remId);
    }
  }

  nextAnalysis.alerts = mergedAlerts;
  state.analysis = nextAnalysis;
  state.lastDetectionRunAt = new Date().toISOString();
  state.firestoreCollectionCounts.fraud_alerts = state.analysis.alerts.length;
  return state;
}

export function remediateAlertInDataset(params: {
  alertId: string;
  analystNote?: string;
}): {
  alert: FraudAlertRecord;
  actionsApplied: string[];
  state: BranchRuntimeState;
} | null {
  const state = ensureBranchInitialized();
  const targetAlert =
    state.analysis.alerts.find((a) => a.alert_id === params.alertId) ||
    state.remediatedAlerts[params.alertId];
  if (!targetAlert) return null;

  const { resolvedAlert, actionsApplied } = applyAlertRemediationToDataset(
    state.rawDataset,
    targetAlert,
    params.analystNote
  );

  state.remediatedAlerts[resolvedAlert.alert_id] = resolvedAlert;
  rerunBranchFraudDetection();

  return {
    alert: resolvedAlert,
    actionsApplied,
    state,
  };
}

export function correctDatasetRecord(params: DatasetRecordCorrectionParams): {
  updatedEntity: unknown;
  summary: string;
  state: BranchRuntimeState;
} | null {
  const state = ensureBranchInitialized();
  const result = applyRecordCorrectionToDataset(state.rawDataset, params);
  if (!result) return null;

  rerunBranchFraudDetection();
  return {
    updatedEntity: result.updatedEntity,
    summary: result.summary,
    state,
  };
}

export function getBranchDashboardOverview(options?: {
  startDate?: string;
  endDate?: string;
  channel?: string;
}): {
  metrics: BranchDashboardMetrics;
  clusters: FraudAnalysisOutput['clusters'];
  alerts: FraudAlertRecord[];
  metadata: {
    version: string;
    seed: number;
    lastSeededAt: string;
    lastDetectionRunAt: string;
    processingTimeMs: number;
    firestoreSynced: boolean;
    firestoreCollectionCounts: Record<string, number>;
  };
} {
  const state = ensureBranchInitialized();
  const metrics = computeBranchDashboardMetrics(state.analysis, state.cases, options);
  return {
    metrics,
    clusters: state.analysis.clusters,
    alerts: state.analysis.alerts,
    metadata: {
      version: state.version,
      seed: state.seed,
      lastSeededAt: state.lastSeededAt,
      lastDetectionRunAt: state.lastDetectionRunAt,
      processingTimeMs: state.analysis.processingTimeMs,
      firestoreSynced: state.firestoreSynced,
      firestoreCollectionCounts: state.firestoreCollectionCounts,
    },
  };
}

export function getBranchGraph(options: {
  viewMode: GraphViewMode;
  accountId?: string;
  hopDepth?: number;
  sourceAccountId?: string;
  targetAccountId?: string;
  clusterId?: string;
  channelFilter?: string;
  minRiskLevel?: string;
  searchQuery?: string;
}): BranchGraphPayload {
  const state = ensureBranchInitialized();
  return buildBranchGraphPayload(state.analysis, options);
}

export function getAccountInvestigationDetail(accountId: string): {
  account: BankAccountRecord;
  incomingTransactions: BankTransactionRecord[];
  outgoingTransactions: BankTransactionRecord[];
  connectedAccounts: BankAccountRecord[];
  connectedMerchants: MerchantRecord[];
  devicesUsed: Array<{
    device_id: string;
    is_registered: boolean;
    transaction_count: number;
    device_type: string;
    ip_subnet: string;
    primary_location: string;
    risk_score: number;
  }>;
  relatedAlerts: FraudAlertRecord[];
  egoGraph: BranchGraphPayload;
} | null {
  const state = ensureBranchInitialized();
  const account = state.analysis.accounts.find((a) => a.account_id === accountId);
  if (!account) return null;

  const incomingTransactions = state.analysis.transactions
    .filter((t) => t.receiver_account_id === accountId && t.sender_account_id !== accountId)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const outgoingTransactions = state.analysis.transactions
    .filter((t) => t.sender_account_id === accountId)
    .sort((a, b) => b.timestamp.localeCompare(a.timestamp));

  const neighborAccIds = new Set<string>();
  const neighborMerIds = new Set<string>();
  const deviceTxCount = new Map<string, number>();

  for (const tx of [...incomingTransactions, ...outgoingTransactions]) {
    if (tx.sender_account_id !== accountId) neighborAccIds.add(tx.sender_account_id);
    if (tx.receiver_account_id !== accountId) neighborAccIds.add(tx.receiver_account_id);
    if (tx.merchant_id) neighborMerIds.add(tx.merchant_id);
    if (tx.sender_account_id === accountId) {
      deviceTxCount.set(tx.device_id, (deviceTxCount.get(tx.device_id) ?? 0) + 1);
    }
  }

  if (!deviceTxCount.has(account.registered_device_id)) {
    deviceTxCount.set(account.registered_device_id, 0);
  }

  const connectedAccounts = state.analysis.accounts
    .filter((a) => neighborAccIds.has(a.account_id))
    .sort((a, b) => b.risk_score - a.risk_score);

  const connectedMerchants = state.analysis.merchants
    .filter((m) => neighborMerIds.has(m.merchant_id) || m.settlement_account_id === accountId)
    .sort((a, b) => b.risk_score - a.risk_score);

  const devicesUsed = Array.from(deviceTxCount.entries()).map(([devId, count]) => {
    const dev = state.analysis.devices.find((d) => d.device_id === devId);
    return {
      device_id: devId,
      is_registered: devId === account.registered_device_id,
      transaction_count: count,
      device_type: dev?.device_type ?? 'Android Mobile',
      ip_subnet: dev?.ip_subnet ?? '103.42.10.0/24',
      primary_location: dev?.primary_location ?? account.city,
      risk_score: dev?.risk_score ?? 10,
    };
  });

  const relatedAlerts = state.analysis.alerts.filter(
    (al) =>
      al.primary_account_id === accountId || al.related_account_ids.includes(accountId)
  );

  const egoGraph = buildBranchGraphPayload(state.analysis, {
    viewMode: 'account_investigation',
    accountId,
    hopDepth: 1,
  });

  return {
    account,
    incomingTransactions,
    outgoingTransactions,
    connectedAccounts,
    connectedMerchants,
    devicesUsed,
    relatedAlerts,
    egoGraph,
  };
}

export function updateFraudAlertStatus(
  alertId: string,
  status: FraudAlertRecord['status']
): FraudAlertRecord | null {
  const state = ensureBranchInitialized();
  const alert = state.analysis.alerts.find((a) => a.alert_id === alertId);
  if (!alert) return null;
  alert.status = status;
  return alert;
}

export function createInvestigationCase(input: {
  title: string;
  primary_account_id: string;
  priority: RiskLevel;
  summary: string;
  assigned_investigator?: string;
  linked_alert_ids?: string[];
  linked_account_ids?: string[];
  linked_transaction_ids?: string[];
}): InvestigationCaseRecord {
  const state = ensureBranchInitialized();
  const now = new Date().toISOString();
  const caseId = `CASE-CBE-${String(state.cases.length + 1).padStart(3, '0')}`;

  const newCase: InvestigationCaseRecord = {
    case_id: caseId,
    branch_id: DEMO_BRANCH_ID,
    title: input.title.trim() || `Investigation Case on ${input.primary_account_id}`,
    status: 'Open',
    priority: input.priority || 'High',
    primary_account_id: input.primary_account_id,
    linked_alert_ids: input.linked_alert_ids ?? [],
    linked_account_ids: Array.from(
      new Set([input.primary_account_id, ...(input.linked_account_ids ?? [])])
    ),
    linked_transaction_ids: input.linked_transaction_ids ?? [],
    summary: input.summary,
    assigned_investigator:
      input.assigned_investigator || 'R. Balasubramanian (Senior Fraud Investigator)',
    created_at: now,
    updated_at: now,
    notes: [],
    audit_trail: [
      {
        timestamp: now,
        actor: input.assigned_investigator || 'Branch Fraud Investigator',
        action: 'CASE_CREATED',
        detail: `Created investigation case for primary account ${input.primary_account_id}.`,
      },
    ],
  };

  state.cases.unshift(newCase);
  state.firestoreCollectionCounts.investigations = state.cases.length;
  return newCase;
}

export function updateInvestigationCaseStatus(
  caseId: string,
  status: InvestigationCaseRecord['status'],
  actor: string = 'Branch Fraud Investigator'
): InvestigationCaseRecord | null {
  const state = ensureBranchInitialized();
  const found = state.cases.find((c) => c.case_id === caseId);
  if (!found) return null;
  if (found.status === 'Closed') {
    throw new Error('Case is Closed (terminal state) and cannot be reopened.');
  }
  const prev = found.status;
  found.status = status;
  found.updated_at = new Date().toISOString();
  found.audit_trail.unshift({
    timestamp: found.updated_at,
    actor,
    action: 'STATUS_UPDATED',
    detail: `Transitioned case status from "${prev}" to "${status}".`,
  });
  return found;
}

export function addNoteToInvestigationCase(
  caseId: string,
  author: string,
  noteText: string
): InvestigationCaseRecord | null {
  const state = ensureBranchInitialized();
  const found = state.cases.find((c) => c.case_id === caseId);
  if (!found) return null;
  const now = new Date().toISOString();
  const note: InvestigationNoteRecord = {
    note_id: `NOTE-CBE-${String(Date.now()).slice(-6)}`,
    case_id: caseId,
    author: author.trim() || 'Branch Fraud Investigator',
    note_text: noteText.trim(),
    created_at: now,
  };
  found.notes.unshift(note);
  found.updated_at = now;
  found.audit_trail.unshift({
    timestamp: now,
    actor: note.author,
    action: 'NOTE_ADDED',
    detail: `Appended investigator finding note (${note.note_id}).`,
  });
  state.firestoreCollectionCounts.investigation_notes = state.cases.reduce(
    (s, c) => s + c.notes.length,
    0
  );
  return found;
}

export function triggerBranchSimulationScenario(
  scenarioType: SimulationScenarioType
): SimulationRunResult {
  const state = ensureBranchInitialized();
  const result = runIsolatedFraudSimulation(state.analysis, scenarioType);
  state.activeSimulation = result;
  state.simulationHistory.unshift(result);
  state.firestoreCollectionCounts.simulation_runs = state.simulationHistory.length;
  return result;
}

export function resetBranchSimulation(): void {
  const state = ensureBranchInitialized();
  state.activeSimulation = null;
}

export function getBranchEvaluationReport(): EvaluationMetricsReport {
  const state = ensureBranchInitialized();
  return evaluateFraudDetectionPerformance(
    state.analysis,
    state.rawDataset.evaluationGroundTruth
  );
}

export async function queryBranchInvestigationCopilot(
  params: CopilotQueryParams
): Promise<CopilotQueryResult> {
  const state = ensureBranchInitialized();
  return executeBranchInvestigationCopilot(state.analysis, params);
}
