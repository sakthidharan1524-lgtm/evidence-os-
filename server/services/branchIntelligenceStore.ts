/**
 * EvidenceOS — Server-Side Branch Intelligence Store & Investigation Copilot Service
 * Manages the Coimbatore Rural Bank – Demo Branch dataset, graph builder,
 * fraud detection engine, case management, isolated simulations, evaluation metrics,
 * and Gemini Investigation Copilot.
 */

import { GoogleGenAI } from '@google/genai';
import {
  DEFAULT_DATASET_SEED,
  DEFAULT_TRANSACTION_COUNT,
  DEMO_BRANCH_ID,
  DEMO_BRANCH_NAME,
  DEMO_DATASET_VERSION,
  FOREIGN_PROXY_DEVICE_ID,
  GeneratedBranchDataset,
  generateSyntheticBankDataset,
  SHARED_EMULATOR_DEVICE_ID,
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
import { OCR_LITE_MODEL } from './geminiService';

interface BranchRuntimeState {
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

function createInitialCases(alerts: FraudAlertRecord[]): InvestigationCaseRecord[] {
  const now = new Date().toISOString();
  if (alerts.length === 0) return [];

  const cases: InvestigationCaseRecord[] = [];

  const muleAlert = alerts.find((a) => a.alert_category === 'MULE_ACCOUNT_NETWORK') ?? alerts[0];
  if (muleAlert) {
    cases.push({
      case_id: 'CASE-CBE-101',
      branch_id: DEMO_BRANCH_ID,
      title: `Mule Ring & 2-Tier Relay Probe: ${muleAlert.primary_account_id}`,
      status: 'Under Review',
      priority: 'Critical',
      primary_account_id: muleAlert.primary_account_id,
      linked_alert_ids: [muleAlert.alert_id],
      linked_account_ids: muleAlert.related_account_ids.slice(0, 12),
      linked_transaction_ids: muleAlert.related_transaction_ids.slice(0, 15),
      summary: muleAlert.detection_reason,
      assigned_investigator: 'N. Soundararajan (Senior Financial Crime Analyst)',
      created_at: now,
      updated_at: now,
      notes: [
        {
          note_id: 'NOTE-CBE-101',
          case_id: 'CASE-CBE-101',
          author: 'N. Soundararajan',
          note_text: `Confirmed 6-feeder fan-in into ${muleAlert.primary_account_id} followed by immediate 98% IMPS/NEFT layering exit. Debit freeze verification initiated pending KYC source-of-funds review.`,
          created_at: now,
        },
      ],
      audit_trail: [
        {
          timestamp: now,
          actor: 'EvidenceOS Detection Engine',
          action: 'CASE_INITIALIZED',
          detail: `Auto-generated case from alert ${muleAlert.alert_id} (Risk Score ${muleAlert.risk_score}/100).`,
        },
      ],
    });
  }

  const circularAlert =
    alerts.find((a) => a.alert_category === 'CIRCULAR_TRANSACTION' && a.related_account_ids.length >= 4) ??
    alerts.find((a) => a.alert_category === 'CIRCULAR_TRANSACTION');
  if (circularAlert) {
    cases.push({
      case_id: 'CASE-CBE-102',
      branch_id: DEMO_BRANCH_ID,
      title: `Rapid Circular Layering Investigation: ${circularAlert.primary_account_id}`,
      status: 'Escalated',
      priority: 'Critical',
      primary_account_id: circularAlert.primary_account_id,
      linked_alert_ids: [circularAlert.alert_id],
      linked_account_ids: circularAlert.related_account_ids,
      linked_transaction_ids: circularAlert.related_transaction_ids,
      summary: circularAlert.detection_reason,
      assigned_investigator: 'P. Dharani (Regional AML & FIU Compliance Lead)',
      created_at: now,
      updated_at: now,
      notes: [
        {
          note_id: 'NOTE-CBE-102',
          case_id: 'CASE-CBE-102',
          author: 'P. Dharani',
          note_text: `Directed cycle returned >96% capital within <6 hours across commercial current accounts with no corresponding GST e-way bills. Escalated for statutory STR assessment.`,
          created_at: now,
        },
      ],
      audit_trail: [
        {
          timestamp: now,
          actor: 'P. Dharani',
          action: 'STATUS_ESCALATED',
          detail: `Escalated circular transfer ring ${circularAlert.alert_id} to Regional AML Desk.`,
        },
      ],
    });
  }

  const atoAlert = alerts.find((a) => a.alert_category === 'ACCOUNT_TAKEOVER');
  if (atoAlert) {
    cases.push({
      case_id: 'CASE-CBE-103',
      branch_id: DEMO_BRANCH_ID,
      title: `Midnight ATO & Proxy Drain: ${atoAlert.primary_account_id}`,
      status: 'Open',
      priority: 'Critical',
      primary_account_id: atoAlert.primary_account_id,
      linked_alert_ids: [atoAlert.alert_id],
      linked_account_ids: atoAlert.related_account_ids,
      linked_transaction_ids: atoAlert.related_transaction_ids,
      summary: atoAlert.detection_reason,
      assigned_investigator: 'M. Gowtham (Cyber & Digital Channels Specialist)',
      created_at: now,
      updated_at: now,
      notes: [
        {
          note_id: 'NOTE-CBE-103',
          case_id: 'CASE-CBE-103',
          author: 'M. Gowtham',
          note_text: `Foreign proxy ${atoAlert.device_id ?? FOREIGN_PROXY_DEVICE_ID} bypassed customer registered mobile telemetry at 01:40 UTC and drained ₹${atoAlert.total_flagged_amount.toLocaleString('en-IN')}. Customer callback requested.`,
          created_at: now,
        },
      ],
      audit_trail: [
        {
          timestamp: now,
          actor: 'EvidenceOS Detection Engine',
          action: 'CASE_OPENED',
          detail: `Flagged device switch to foreign proxy ${atoAlert.device_id ?? FOREIGN_PROXY_DEVICE_ID} on ${atoAlert.primary_account_id}.`,
        },
      ],
    });
  }

  const sharedDevAlert = alerts.find((a) => a.alert_category === 'SHARED_DEVICE_IDENTITY');
  if (sharedDevAlert) {
    cases.push({
      case_id: 'CASE-CBE-104',
      branch_id: DEMO_BRANCH_ID,
      title: `Shared-Emulator Coordinated Identity Ring (${sharedDevAlert.device_id ?? SHARED_EMULATOR_DEVICE_ID})`,
      status: 'Open',
      priority: 'Critical',
      primary_account_id: sharedDevAlert.primary_account_id,
      linked_alert_ids: [sharedDevAlert.alert_id],
      linked_account_ids: sharedDevAlert.related_account_ids.slice(0, 12),
      linked_transaction_ids: sharedDevAlert.related_transaction_ids.slice(0, 15),
      summary: sharedDevAlert.detection_reason,
      assigned_investigator: 'M. Gowtham (Cyber & Digital Channels Specialist)',
      created_at: now,
      updated_at: now,
      notes: [],
      audit_trail: [
        {
          timestamp: now,
          actor: 'EvidenceOS Detection Engine',
          action: 'CASE_OPENED',
          detail: `Detected shared device fingerprint ${sharedDevAlert.device_id ?? SHARED_EMULATOR_DEVICE_ID} operating ${sharedDevAlert.related_account_ids.length} linked accounts.`,
        },
      ],
    });
  }

  const merchAlert = alerts.find((a) => a.alert_category === 'SUSPICIOUS_MERCHANT');
  if (merchAlert) {
    cases.push({
      case_id: 'CASE-CBE-105',
      branch_id: DEMO_BRANCH_ID,
      title: `Collusive Midnight Bullion Merchant Review (${merchAlert.merchant_id ?? 'MER-CBE-019'})`,
      status: 'Under Review',
      priority: 'Critical',
      primary_account_id: merchAlert.primary_account_id,
      linked_alert_ids: [merchAlert.alert_id],
      linked_account_ids: merchAlert.related_account_ids.slice(0, 12),
      linked_transaction_ids: merchAlert.related_transaction_ids.slice(0, 15),
      summary: merchAlert.detection_reason,
      assigned_investigator: 'S. Bhuvaneswari (Merchant Risk & Acquiring Officer)',
      created_at: now,
      updated_at: now,
      notes: [
        {
          note_id: 'NOTE-CBE-104',
          case_id: 'CASE-CBE-105',
          author: 'S. Bhuvaneswari',
          note_text: `Auditing midnight POS/UPI ticket surge and elevated reversal rate on ${merchAlert.merchant_id ?? 'MER-CBE-019'} (settlement ${merchAlert.primary_account_id}). Cross-overlap with mule account detected.`,
          created_at: now,
        },
      ],
      audit_trail: [
        {
          timestamp: now,
          actor: 'S. Bhuvaneswari',
          action: 'EDD_INITIATED',
          detail: `Placed settlement account ${merchAlert.primary_account_id} under Enhanced Due Diligence review.`,
        },
      ],
    });
  }

  return cases;
}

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

/**
 * Applies deterministic dataset remediation for a specific fraud alert / graph problem:
 * 1. Reverses the anomalous transactions in the branch dataset (`status = 'REVERSED'`).
 * 2. Applies category-specific account/device/balance corrections in `state.rawDataset`.
 * 3. Marks the alert as `RESOLVED` with audit notes and applied actions.
 * 4. Re-runs the deterministic fraud detection & graph engine so risk scores and graph edges update live.
 */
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

  const actionsApplied: string[] = [];
  const txIdSet = new Set(targetAlert.related_transaction_ids);
  let reversedCount = 0;

  for (const tx of state.rawDataset.transactions) {
    if (txIdSet.has(tx.transaction_id) && tx.status !== 'REVERSED') {
      tx.status = 'REVERSED';
      reversedCount++;
    }
  }
  if (reversedCount > 0) {
    actionsApplied.push(
      `Reversed ${reversedCount} flagged transaction(s) in branch ledger (status -> REVERSED)`
    );
  }

  const primaryAcc = state.rawDataset.accounts.find(
    (a) => a.account_id === targetAlert.primary_account_id
  );

  if (targetAlert.alert_category === 'ACCOUNT_TAKEOVER') {
    if (primaryAcc) {
      primaryAcc.current_balance += targetAlert.total_flagged_amount;
      primaryAcc.kyc_status = 'VERIFIED';
      primaryAcc.status = 'ACTIVE';
      actionsApplied.push(
        `Restored drained balance of ₹${targetAlert.total_flagged_amount.toLocaleString('en-IN')} to victim account ${primaryAcc.account_id}`
      );
    }
    const devId = targetAlert.device_id || FOREIGN_PROXY_DEVICE_ID;
    for (const tx of state.rawDataset.transactions) {
      if (txIdSet.has(tx.transaction_id) && tx.device_id === devId && primaryAcc) {
        tx.device_id = primaryAcc.registered_device_id;
      }
    }
    actionsApplied.push(
      `Revoked unauthorized foreign proxy session (${devId}) and restored registered device binding`
    );
  } else if (targetAlert.alert_category === 'SHARED_DEVICE_IDENTITY') {
    const devId = targetAlert.device_id || SHARED_EMULATOR_DEVICE_ID;
    let unlinkedAccounts = 0;
    const maxNormalDevs = Math.max(1, state.rawDataset.devices.length - 2);
    targetAlert.related_account_ids.forEach((accId, idx) => {
      const acc = state.rawDataset.accounts.find((a) => a.account_id === accId);
      if (acc) {
        const replacementDevId = `DEV-CBE-${String((idx % maxNormalDevs) + 1).padStart(3, '0')}`;
        if (acc.registered_device_id === devId) {
          acc.registered_device_id = replacementDevId;
        }
        acc.kyc_status = 'ENHANCED_DUE_DILIGENCE';
        unlinkedAccounts++;
      }
    });
    for (const tx of state.rawDataset.transactions) {
      if (txIdSet.has(tx.transaction_id)) {
        const sender = state.rawDataset.accounts.find((a) => a.account_id === tx.sender_account_id);
        if (sender) {
          tx.device_id = sender.registered_device_id;
        }
      }
    }
    actionsApplied.push(
      `Unlinked shared emulator device ${devId} across ${unlinkedAccounts} accounts and enforced Enhanced Due Diligence`
    );
  } else {
    if (primaryAcc) {
      primaryAcc.status = 'RESTRICTED';
      primaryAcc.kyc_status = 'ENHANCED_DUE_DILIGENCE';
      actionsApplied.push(
        `Restricted primary account ${primaryAcc.account_id} (status -> RESTRICTED, kyc_status -> ENHANCED_DUE_DILIGENCE)`
      );
    }
  }

  const now = new Date().toISOString();
  const resolvedAlert: FraudAlertRecord = {
    ...targetAlert,
    status: 'RESOLVED',
    remediated_at: now,
    resolution_note:
      params.analystNote?.trim() ||
      `Dataset anomaly corrected and ${reversedCount} flagged transaction(s) reversed in branch ledger.`,
    remediation_actions_applied: actionsApplied,
  };

  state.remediatedAlerts[resolvedAlert.alert_id] = resolvedAlert;
  rerunBranchFraudDetection();

  return {
    alert: resolvedAlert,
    actionsApplied,
    state,
  };
}

/**
 * Directly modifies a transaction, account, or merchant record in the branch dataset
 * and re-runs deterministic fraud detection so investigators can see the immediate impact.
 */
export function correctDatasetRecord(params: {
  entityType: 'transaction' | 'account' | 'merchant';
  entityId: string;
  updates: {
    status?: string;
    kyc_status?: string;
    registered_device_id?: string;
    current_balance?: number;
    amount?: number;
    device_id?: string;
  };
  reason?: string;
}): {
  updatedEntity: unknown;
  summary: string;
  state: BranchRuntimeState;
} | null {
  const state = ensureBranchInitialized();
  const id = params.entityId.trim().toUpperCase();
  let updatedEntity: unknown = null;
  let summary = '';

  if (params.entityType === 'transaction') {
    const tx = state.rawDataset.transactions.find((t) => t.transaction_id === id);
    if (!tx) return null;
    if (
      params.updates.status &&
      ['COMPLETED', 'FAILED', 'PENDING', 'REVERSED'].includes(params.updates.status)
    ) {
      tx.status = params.updates.status as BankTransactionRecord['status'];
    }
    if (typeof params.updates.amount === 'number' && params.updates.amount > 0) {
      tx.amount = params.updates.amount;
    }
    if (typeof params.updates.device_id === 'string' && params.updates.device_id.trim()) {
      tx.device_id = params.updates.device_id.trim().toUpperCase();
    }
    updatedEntity = tx;
    summary = `Updated transaction ${tx.transaction_id} (status: ${tx.status}, amount: ₹${tx.amount.toLocaleString('en-IN')}) and recomputed branch network graph.`;
  } else if (params.entityType === 'account') {
    const acc = state.rawDataset.accounts.find((a) => a.account_id === id);
    if (!acc) return null;
    if (
      params.updates.status &&
      ['ACTIVE', 'DORMANT', 'RESTRICTED', 'UNDER_REVIEW'].includes(params.updates.status)
    ) {
      acc.status = params.updates.status as BankAccountRecord['status'];
    }
    if (
      params.updates.kyc_status &&
      ['VERIFIED', 'PENDING_REKYC', 'ENHANCED_DUE_DILIGENCE'].includes(params.updates.kyc_status)
    ) {
      acc.kyc_status = params.updates.kyc_status as BankAccountRecord['kyc_status'];
    }
    if (
      typeof params.updates.registered_device_id === 'string' &&
      params.updates.registered_device_id.trim()
    ) {
      acc.registered_device_id = params.updates.registered_device_id.trim().toUpperCase();
    }
    if (typeof params.updates.current_balance === 'number' && params.updates.current_balance >= 0) {
      acc.current_balance = params.updates.current_balance;
    }
    updatedEntity = acc;
    summary = `Updated account ${acc.account_id} (status: ${acc.status}, KYC: ${acc.kyc_status}) and recomputed branch network graph.`;
  } else if (params.entityType === 'merchant') {
    const mer = state.rawDataset.merchants.find((m) => m.merchant_id === id);
    if (!mer) return null;
    const settleAcc = state.rawDataset.accounts.find(
      (a) => a.account_id === mer.settlement_account_id
    );
    if (
      settleAcc &&
      params.updates.status &&
      ['ACTIVE', 'DORMANT', 'RESTRICTED', 'UNDER_REVIEW'].includes(params.updates.status)
    ) {
      settleAcc.status = params.updates.status as BankAccountRecord['status'];
      settleAcc.kyc_status = 'ENHANCED_DUE_DILIGENCE';
    }
    updatedEntity = mer;
    summary = `Updated merchant ${mer.merchant_id} settlement controls (${mer.settlement_account_id}) and recomputed branch network graph.`;
  }

  rerunBranchFraudDetection();
  return {
    updatedEntity,
    summary,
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

/**
 * Grounded AI Investigation Copilot
 * Answers natural-language investigation questions using ONLY retrieved branch records,
 * alerts, accounts, merchants, and transactions.
 */
export async function queryBranchInvestigationCopilot(params: {
  question: string;
  focusAccountId?: string;
  focusAlertId?: string;
}): Promise<{
  answerMarkdown: string;
  citedAccountIds: string[];
  citedTransactionIds: string[];
  citedAlertIds: string[];
  verifiedFacts: string[];
  riskIndicators: string[];
  investigativeHypotheses: string[];
  recommendedActions: string[];
  modelUsed: string;
}> {
  const state = ensureBranchInitialized();
  const q = params.question.trim();

  // Retrieve relevant alerts, accounts, clusters, and transactions matching the query
  const mentionedAccMatches = q.match(/ACC-CBE-\d{4}/gi) ?? [];
  const mentionedAlertMatches = q.match(/ALT-CBE-\d{4}/gi) ?? [];
  const mentionedMerMatches = q.match(/MER-CBE-\d{3}/gi) ?? [];

  const targetAccIds = new Set<string>(
    [params.focusAccountId, ...mentionedAccMatches.map((m) => m.toUpperCase())].filter(
      Boolean
    ) as string[]
  );
  const targetAlertIds = new Set<string>(
    [params.focusAlertId, ...mentionedAlertMatches.map((m) => m.toUpperCase())].filter(
      Boolean
    ) as string[]
  );

  // If no explicit ID was typed, include top alerts & clusters relevant to keywords
  const relevantAlerts =
    targetAlertIds.size > 0
      ? state.analysis.alerts.filter((a) => targetAlertIds.has(a.alert_id))
      : targetAccIds.size > 0
      ? state.analysis.alerts.filter(
          (a) =>
            targetAccIds.has(a.primary_account_id) ||
            a.related_account_ids.some((id) => targetAccIds.has(id))
        )
      : state.analysis.alerts.slice(0, 11);

  for (const al of relevantAlerts) {
    targetAccIds.add(al.primary_account_id);
    for (const rId of al.related_account_ids.slice(0, 4)) targetAccIds.add(rId);
  }

  const relevantAccounts = state.analysis.accounts
    .filter((a) => targetAccIds.has(a.account_id))
    .slice(0, 14);

  const relevantTxIds = new Set<string>();
  for (const al of relevantAlerts) {
    for (const tId of al.related_transaction_ids.slice(0, 6)) relevantTxIds.add(tId);
  }
  const relevantTransactions = state.analysis.transactions
    .filter((t) => relevantTxIds.has(t.transaction_id))
    .slice(0, 20);

  const relevantMerchants =
    mentionedMerMatches.length > 0
      ? state.analysis.merchants.filter((m) =>
          mentionedMerMatches.map((x) => x.toUpperCase()).includes(m.merchant_id)
        )
      : state.analysis.merchants.filter((m) => m.risk_score >= 60);

  // Build deterministic fallback/grounded facts, indicators, hypotheses, and actions
  const verifiedFacts: string[] = [
    `Branch Environment: ${state.analysis.branch.branch_name} (${state.analysis.branch.branch_id}) with ${state.analysis.accounts.length.toLocaleString()} accounts and ${state.analysis.transactions.length.toLocaleString()} transactions analysed.`,
    ...relevantAlerts.slice(0, 4).map(
      (al) =>
        `[${al.alert_id}] ${al.title}: ${al.related_transaction_ids.length} verified transactions totalling ₹${al.total_flagged_amount.toLocaleString('en-IN')} (Primary Account: ${al.primary_account_id}).`
    ),
  ];

  const riskIndicators: string[] = relevantAlerts.slice(0, 4).map(
    (al) =>
      `${al.category_label} (${al.risk_score}/100 ${al.severity}): ${al.detection_reason}`
  );

  const muleAccs = state.analysis.alerts
    .filter((a) => a.alert_category === 'MULE_ACCOUNT_NETWORK')
    .map((a) => a.primary_account_id);
  const circAccs = state.analysis.alerts
    .filter((a) => a.alert_category === 'CIRCULAR_TRANSACTION')
    .map((a) => a.primary_account_id);
  const atoAlerts = state.analysis.alerts.filter((a) => a.alert_category === 'ACCOUNT_TAKEOVER');
  const sharedAlerts = state.analysis.alerts.filter(
    (a) => a.alert_category === 'SHARED_DEVICE_IDENTITY'
  );
  const merchAlerts = state.analysis.alerts.filter(
    (a) => a.alert_category === 'SUSPICIOUS_MERCHANT'
  );

  const investigativeHypotheses: string[] = [
    muleAccs.length > 0
      ? `Coordinated feeder-to-mule aggregation (${muleAccs.join(', ')}) indicates potential layering of pooled funds prior to IMPS/NEFT clearing exit.`
      : 'Multi-hop fan-in transfer topologies warrant review for potential mule aggregation.',
    circAccs.length > 0
      ? `Closed rapid circular loops (${circAccs.join(', ')}) completing within <6 hours with >96% capital conservation indicate potential artificial turnover or round-trip layering rather than multi-week trade settlement.`
      : 'Rapid closed-loop transfer paths should be verified against GST invoices and e-way bills.',
    atoAlerts.length > 0
      ? `Foreign proxy device ${atoAlerts[0].device_id ?? FOREIGN_PROXY_DEVICE_ID} replacing registered telemetry on ${atoAlerts.map((a) => a.primary_account_id).join(', ')} prior to rapid balance drain is consistent with credential compromise / Account Takeover.`
      : 'Unregistered device switches coupled with off-hour high-value transfers indicate potential credential compromise.',
  ];

  const recommendedActions: string[] = [
    muleAccs.length > 0 || atoAlerts.length > 0
      ? `Place temporary debit holds on primary aggregator accounts (${muleAccs.join(', ') || 'flagged hubs'}) and compromised ATO accounts (${atoAlerts.map((a) => a.primary_account_id).join(', ') || 'flagged victims'}).`
      : 'Apply Enhanced Due Diligence (EDD) and temporary monitoring holds on Critical-risk accounts.',
    circAccs.length > 0
      ? `Request commercial tax invoices and waybills for circular transfer loops anchored on ${circAccs.join(', ')}.`
      : 'Verify commercial documentation on high-value B2B transfer loops.',
    `Block shared emulator device fingerprint ${sharedAlerts[0]?.device_id ?? SHARED_EMULATOR_DEVICE_ID} and remote proxy device ${atoAlerts[0]?.device_id ?? FOREIGN_PROXY_DEVICE_ID} across branch Internet & mobile banking channels.`,
    merchAlerts.length > 0
      ? `Open formal Enhanced Due Diligence (EDD) review on high-risk merchant(s) ${merchAlerts.map((m) => `${m.merchant_id} (${m.primary_account_id})`).join(', ')}.`
      : 'Audit high-ticket off-hour merchant settlement spikes and reversal clusters.',
  ];

  const citedAccountIds = Array.from(new Set(relevantAccounts.map((a) => a.account_id)));
  const citedTransactionIds = Array.from(
    new Set(relevantTransactions.map((t) => t.transaction_id))
  );
  const citedAlertIds = Array.from(new Set(relevantAlerts.map((a) => a.alert_id)));

  // Try Gemini grounding with retrieved evidence context; gracefully fall back to deterministic synthesis if API key is missing
  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const contextPayload = {
        branch: state.analysis.branch.branch_name,
        totalAccounts: state.analysis.accounts.length,
        totalTransactions: state.analysis.transactions.length,
        alerts: relevantAlerts.map((a) => ({
          alert_id: a.alert_id,
          category: a.alert_category,
          title: a.title,
          risk_score: a.risk_score,
          primary_account_id: a.primary_account_id,
          related_account_ids: a.related_account_ids,
          related_transaction_ids: a.related_transaction_ids.slice(0, 8),
          detection_reason: a.detection_reason,
          evidence_points: a.evidence_points,
        })),
        accounts: relevantAccounts.map((a) => ({
          account_id: a.account_id,
          customer_name: a.customer_name,
          account_type: a.account_type,
          current_balance: a.current_balance,
          risk_score: a.risk_score,
          risk_level: a.risk_level,
          registered_device_id: a.registered_device_id,
          city: a.city,
        })),
        merchants: relevantMerchants.map((m) => ({
          merchant_id: m.merchant_id,
          merchant_name: m.merchant_name,
          settlement_account_id: m.settlement_account_id,
          risk_score: m.risk_score,
          total_volume: m.total_volume,
          reversal_rate: m.reversal_rate,
        })),
        sampleTransactions: relevantTransactions.slice(0, 12).map((t) => ({
          transaction_id: t.transaction_id,
          sender: t.sender_account_id,
          receiver: t.receiver_account_id,
          amount: t.amount,
          channel: t.channel,
          timestamp: t.timestamp,
          device_id: t.device_id,
          risk_score: t.risk_score,
          flag_reasons: t.flag_reasons,
        })),
      };

      const prompt = `You are the EvidenceOS Financial Fraud Investigation Copilot for ${DEMO_BRANCH_NAME}.
STRICT RULES:
1. Base every statement strictly on the retrieved JSON evidence below.
2. Never invent transaction IDs, account IDs, merchant IDs, or balances.
3. Explicitly cite exact Account IDs (ACC-CBE-xxxx), Transaction IDs (TXN-CBE-xxxxx), Merchant IDs (MER-CBE-xxx), Device IDs (DEV-CBE-xxx), and Alert IDs (ALT-CBE-xxxx).
4. Clearly distinguish between: (a) Verified Transaction Facts, (b) Deterministic Risk Indicators, and (c) Investigative Hypotheses. Never declare legal guilt.

RETRIEVED EVIDENCE CONTEXT:
${JSON.stringify(contextPayload, null, 2)}

INVESTIGATOR QUESTION:
${q}`;

      const response = await ai.models.generateContent({
        model: OCR_LITE_MODEL,
        contents: prompt,
      });

      const text = response.text?.trim();
      if (text && text.length > 40) {
        return {
          answerMarkdown: text,
          citedAccountIds,
          citedTransactionIds,
          citedAlertIds,
          verifiedFacts,
          riskIndicators,
          investigativeHypotheses,
          recommendedActions,
          modelUsed: OCR_LITE_MODEL,
        };
      }
    } catch (err) {
      console.warn('[EvidenceOS Copilot] Gemini call fell back to deterministic synthesis:', err);
    }
  }

  // Deterministic grounded markdown synthesis
  const deterministicMarkdown = `### Evidence-Backed Investigation Summary (${DEMO_BRANCH_NAME})

**Query Analysed:** *"${q}"*

#### 1. Verified Transaction & Account Facts
${verifiedFacts.map((f) => `- ${f}`).join('\n')}

#### 2. Deterministic Risk Indicators & Graph Findings
${riskIndicators.map((r) => `- ${r}`).join('\n')}

#### 3. Key Cited Transactions
${relevantTransactions
  .slice(0, 8)
  .map(
    (t) =>
      `- **${t.transaction_id}**: \`${t.sender_account_id}\` → \`${t.receiver_account_id}\` | **₹${t.amount.toLocaleString('en-IN')}** via **${t.channel}** at \`${t.timestamp}\` (Device: \`${t.device_id}\`, Risk Score: **${t.risk_score}/100**)`
  )
  .join('\n')}

#### 4. Investigative Hypotheses & Recommended Next Actions
${recommendedActions.map((a) => `- ${a}`).join('\n')}

*Note: All findings are derived deterministically from the synthetic branch ledger and require human compliance verification prior to regulatory filing.*`;

  return {
    answerMarkdown: deterministicMarkdown,
    citedAccountIds,
    citedTransactionIds,
    citedAlertIds,
    verifiedFacts,
    riskIndicators,
    investigativeHypotheses,
    recommendedActions,
    modelUsed: 'EvidenceOS Deterministic Grounded Copilot',
  };
}
