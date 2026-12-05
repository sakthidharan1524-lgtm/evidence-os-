/**
 * EvidenceOS — Strongly-Typed Branch Intelligence API Client
 *
 * Centralizes all `/api/v1/branch/*` HTTP requests, query parameter encoding,
 * response parsing, and descriptive error handling for the React workspace.
 */

import type {
  BankAccountRecord,
  BankTransactionRecord,
  BranchDashboardMetrics,
  BranchGraphPayload,
  EvaluationMetricsReport,
  FraudAlertRecord,
  GraphViewMode,
  InvestigationCaseRecord,
  MerchantRecord,
  RiskLevel,
  SimulationRunResult,
  SimulationScenarioType,
  SuspiciousClusterRecord,
} from '../../shared/branchIntelligenceTypes';

export interface BranchMetadataSummary {
  version: string;
  seed: number;
  lastSeededAt: string;
  lastDetectionRunAt: string;
  processingTimeMs: number;
  firestoreSynced: boolean;
  firestoreCollectionCounts: Record<string, number>;
}

export interface BranchOverviewSnapshot {
  metrics: BranchDashboardMetrics;
  clusters?: SuspiciousClusterRecord[];
  alerts?: FraudAlertRecord[];
  cases?: InvestigationCaseRecord[];
  metadata?: BranchMetadataSummary | null;
  activeSimulation?: SimulationRunResult | null;
  simulationHistory?: SimulationRunResult[];
  message?: string;
}

export interface AccountDetailResponse {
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
}

export interface GraphQueryParams {
  viewMode: GraphViewMode;
  accountId: string;
  hopDepth: number;
  sourceAccountId: string;
  targetAccountId: string;
  clusterId: string;
  channelFilter: string;
  minRiskLevel: string;
  searchQuery: string;
}

export interface CreateCasePayload {
  title: string;
  primary_account_id: string;
  priority: RiskLevel;
  summary: string;
  assigned_investigator?: string;
  linked_alert_ids?: string[];
  linked_account_ids?: string[];
  linked_transaction_ids?: string[];
}

export interface DatasetCorrectionPayload {
  entityType: 'transaction' | 'account' | 'merchant';
  entityId: string;
  updates: Record<string, unknown>;
  reason?: string;
}

export class BranchApiError extends Error {
  readonly status: number;

  constructor(message: string, status: number) {
    super(message);
    this.name = 'BranchApiError';
    this.status = status;
  }
}

async function requestJson<T>(url: string, init?: RequestInit): Promise<T> {
  const res = await fetch(url, init);
  if (!res.ok) {
    let errorMessage = `Request failed (${res.status})`;
    try {
      const errBody = (await res.json()) as { error?: string; message?: string };
      if (errBody.error || errBody.message) {
        errorMessage = errBody.error || errBody.message || errorMessage;
      }
    } catch {
      // Fallback to HTTP status message if response body is not JSON
    }
    throw new BranchApiError(errorMessage, res.status);
  }
  return (await res.json()) as T;
}

const JSON_HEADERS: HeadersInit = { 'Content-Type': 'application/json' };

export const branchApiClient = {
  fetchOverview(filters?: { startDate?: string; endDate?: string; channel?: string }) {
    const params = new URLSearchParams();
    if (filters?.startDate) params.set('startDate', filters.startDate);
    if (filters?.endDate) params.set('endDate', filters.endDate);
    if (filters?.channel) params.set('channel', filters.channel);
    const qs = params.toString();
    return requestJson<BranchOverviewSnapshot>(
      qs ? `/api/v1/branch/overview?${qs}` : '/api/v1/branch/overview'
    );
  },

  fetchMerchants() {
    return requestJson<{ merchants: MerchantRecord[] }>('/api/v1/branch/merchants');
  },

  fetchGraph(query: GraphQueryParams) {
    const params = new URLSearchParams({
      viewMode: query.viewMode,
      accountId: query.accountId,
      hopDepth: String(query.hopDepth),
      sourceAccountId: query.sourceAccountId,
      targetAccountId: query.targetAccountId,
      clusterId: query.clusterId,
      channelFilter: query.channelFilter,
      minRiskLevel: query.minRiskLevel,
      searchQuery: query.searchQuery,
    });
    return requestJson<{ graph: BranchGraphPayload }>(`/api/v1/branch/graph?${params.toString()}`);
  },

  fetchAccountDetail(accountId: string) {
    return requestJson<AccountDetailResponse>(
      `/api/v1/branch/accounts/${encodeURIComponent(accountId)}`
    );
  },

  fetchEvaluationReport() {
    return requestJson<{ report: EvaluationMetricsReport }>('/api/v1/branch/evaluation');
  },

  rerunDetection() {
    return requestJson<BranchOverviewSnapshot>('/api/v1/branch/rerun-detection', {
      method: 'POST',
    });
  },

  updateAlertStatus(alertId: string, status: FraudAlertRecord['status']) {
    return requestJson<{ alert: FraudAlertRecord }>(
      `/api/v1/branch/alerts/${encodeURIComponent(alertId)}/status`,
      {
        method: 'PATCH',
        headers: JSON_HEADERS,
        body: JSON.stringify({ status }),
      }
    );
  },

  remediateAlert(alertId: string, analystNote?: string) {
    return requestJson<BranchOverviewSnapshot & { alert?: FraudAlertRecord }>(
      `/api/v1/branch/alerts/${encodeURIComponent(alertId)}/remediate`,
      {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ analystNote }),
      }
    );
  },

  correctDatasetRecord(payload: DatasetCorrectionPayload) {
    return requestJson<BranchOverviewSnapshot>('/api/v1/branch/dataset/correct', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    });
  },

  createCase(payload: CreateCasePayload) {
    return requestJson<{ caseRecord: InvestigationCaseRecord }>('/api/v1/branch/cases', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify(payload),
    });
  },

  updateCaseStatus(caseId: string, status: InvestigationCaseRecord['status']) {
    return requestJson<{ caseRecord: InvestigationCaseRecord }>(
      `/api/v1/branch/cases/${encodeURIComponent(caseId)}/status`,
      {
        method: 'PATCH',
        headers: JSON_HEADERS,
        body: JSON.stringify({ status }),
      }
    );
  },

  addCaseNote(caseId: string, author: string, noteText: string) {
    return requestJson<{ caseRecord: InvestigationCaseRecord }>(
      `/api/v1/branch/cases/${encodeURIComponent(caseId)}/notes`,
      {
        method: 'POST',
        headers: JSON_HEADERS,
        body: JSON.stringify({ author, note_text: noteText }),
      }
    );
  },

  runSimulation(scenarioType: SimulationScenarioType) {
    return requestJson<{ simulation: SimulationRunResult }>('/api/v1/branch/simulate', {
      method: 'POST',
      headers: JSON_HEADERS,
      body: JSON.stringify({ scenarioType }),
    });
  },

  resetSimulation() {
    return requestJson<{ ok: boolean }>('/api/v1/branch/simulate/reset', {
      method: 'POST',
    });
  },
};
