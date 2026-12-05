import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  BankAccountRecord,
  BankTransactionRecord,
  BranchDashboardMetrics,
  BranchGraphHighlight,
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
import {
  executeBranchDatasetSeed,
  SeedingProgressStep,
  syncAlertStatusToFirestore,
  syncCaseToFirestore,
  syncSimulationRunToFirestore,
} from '../services/firestoreBranchService';
import { useWorkspace } from './WorkspaceContext';

export interface AccountInvestigationDetail {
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

interface BranchIntelligenceContextValue {
  loading: boolean;
  isSeeding: boolean;
  seedingProgress: SeedingProgressStep | null;
  statusBanner: { type: 'success' | 'info' | 'warning'; text: string } | null;
  clearStatusBanner: () => void;
  metrics: BranchDashboardMetrics | null;
  clusters: SuspiciousClusterRecord[];
  alerts: FraudAlertRecord[];
  cases: InvestigationCaseRecord[];
  merchants: MerchantRecord[];
  metadata: {
    version: string;
    seed: number;
    lastSeededAt: string;
    lastDetectionRunAt: string;
    processingTimeMs: number;
    firestoreSynced: boolean;
    firestoreCollectionCounts: Record<string, number>;
  } | null;

  // Graph State
  graphViewMode: GraphViewMode;
  setGraphViewMode: (mode: GraphViewMode) => void;
  graphFocalAccountId: string;
  setGraphFocalAccountId: (id: string) => void;
  graphHopDepth: number;
  setGraphHopDepth: (hops: number) => void;
  graphSourceAccountId: string;
  setGraphSourceAccountId: (id: string) => void;
  graphTargetAccountId: string;
  setGraphTargetAccountId: (id: string) => void;
  graphClusterId: string;
  setGraphClusterId: (id: string) => void;
  graphChannelFilter: string;
  setGraphChannelFilter: (ch: string) => void;
  graphRiskFilter: string;
  setGraphRiskFilter: (risk: string) => void;
  graphSearchQuery: string;
  setGraphSearchQuery: (q: string) => void;
  currentGraph: BranchGraphPayload | null;
  graphLoading: boolean;
  refreshGraph: () => Promise<void>;

  // Whole-Graph Problem Highlight State
  graphHighlight: BranchGraphHighlight | null;
  setGraphHighlight: (highlight: BranchGraphHighlight | null) => void;
  clearGraphHighlight: () => void;
  selectAlertAndHighlightOnGraph: (alert: FraudAlertRecord, navigateToGraph?: boolean) => void;

  // Account Investigation State
  selectedAccountId: string;
  setSelectedAccountId: (id: string) => void;
  accountDetail: AccountInvestigationDetail | null;
  accountLoading: boolean;

  // Selected Alert / Transaction Evidence Drawer
  inspectedAlert: FraudAlertRecord | null;
  setInspectedAlert: (al: FraudAlertRecord | null) => void;
  inspectedTransactionId: string | null;
  setInspectedTransactionId: (txId: string | null) => void;

  // Simulation Lab State
  activeSimulation: SimulationRunResult | null;
  simulationHistory: SimulationRunResult[];
  simRunning: boolean;

  // Evaluation Report State
  evaluationReport: EvaluationMetricsReport | null;
  evaluationLoading: boolean;
  fetchEvaluationReport: () => Promise<void>;

  // Actions & Navigation Flows (BANK BRANCH -> SUSPICIOUS NETWORK -> ACCOUNT -> TRANSACTION -> EVIDENCE)
  refreshBranchOverview: (filters?: {
    startDate?: string;
    endDate?: string;
    channel?: string;
  }) => Promise<void>;
  handleSeedDataset: (forceReset?: boolean, transactionCount?: number) => Promise<void>;
  handleRerunDetection: () => Promise<void>;
  navigateToAccountInvestigation: (accountId: string) => void;
  locateAccountOnNetworkGraph: (
    accountId: string,
    opts?: { viewMode?: GraphViewMode; navigateToGraph?: boolean }
  ) => void;
  navigateToNetworkGraph: (opts: {
    viewMode: GraphViewMode;
    accountId?: string;
    clusterId?: string;
    sourceAccountId?: string;
    targetAccountId?: string;
  }) => void;
  handleUpdateAlertStatus: (
    alertId: string,
    status: FraudAlertRecord['status']
  ) => Promise<void>;
  handleRemediateAlert: (alertId: string, analystNote?: string) => Promise<void>;
  handleCorrectDatasetRecord: (params: {
    entityType: 'transaction' | 'account' | 'merchant';
    entityId: string;
    updates: Record<string, unknown>;
    reason?: string;
  }) => Promise<void>;
  handleCreateCaseFromAlert: (alert: FraudAlertRecord) => Promise<void>;
  handleCreateCustomCase: (input: {
    title: string;
    primary_account_id: string;
    priority: RiskLevel;
    summary: string;
    assigned_investigator?: string;
    linked_alert_ids?: string[];
    linked_account_ids?: string[];
    linked_transaction_ids?: string[];
  }) => Promise<void>;
  handleUpdateCaseStatus: (
    caseId: string,
    status: InvestigationCaseRecord['status']
  ) => Promise<void>;
  handleAddCaseNote: (caseId: string, author: string, noteText: string) => Promise<void>;
  handleRunSimulation: (scenarioType: SimulationScenarioType) => Promise<void>;
  handleResetSimulation: () => Promise<void>;
}

const BranchIntelligenceContext = createContext<BranchIntelligenceContextValue | null>(null);

export function BranchIntelligenceProvider({ children }: { children: React.ReactNode }) {
  const { setActivePage } = useWorkspace();

  const [loading, setLoading] = useState(true);
  const [isSeeding, setIsSeeding] = useState(false);
  const [seedingProgress, setSeedingProgress] = useState<SeedingProgressStep | null>(null);
  const [statusBanner, setStatusBanner] = useState<{
    type: 'success' | 'info' | 'warning';
    text: string;
  } | null>(null);

  const [metrics, setMetrics] = useState<BranchDashboardMetrics | null>(null);
  const [clusters, setClusters] = useState<SuspiciousClusterRecord[]>([]);
  const [alerts, setAlerts] = useState<FraudAlertRecord[]>([]);
  const [cases, setCases] = useState<InvestigationCaseRecord[]>([]);
  const [merchants, setMerchants] = useState<MerchantRecord[]>([]);
  const [metadata, setMetadata] = useState<BranchIntelligenceContextValue['metadata']>(null);

  // Graph Controls
  const [graphViewMode, setGraphViewMode] = useState<GraphViewMode>('branch_overview');
  const [graphFocalAccountId, setGraphFocalAccountId] = useState<string>('ACC-CBE-0020');
  const [graphHopDepth, setGraphHopDepth] = useState<number>(1);
  const [graphSourceAccountId, setGraphSourceAccountId] = useState<string>('ACC-CBE-0011');
  const [graphTargetAccountId, setGraphTargetAccountId] = useState<string>('ACC-CBE-0098');
  const [graphClusterId, setGraphClusterId] = useState<string>('ALL');
  const [graphChannelFilter, setGraphChannelFilter] = useState<string>('ALL');
  const [graphRiskFilter, setGraphRiskFilter] = useState<string>('ALL');
  const [graphSearchQuery, setGraphSearchQuery] = useState<string>('');
  const [currentGraph, setCurrentGraph] = useState<BranchGraphPayload | null>(null);
  const [graphLoading, setGraphLoading] = useState<boolean>(false);
  const [graphHighlight, setGraphHighlight] = useState<BranchGraphHighlight | null>(null);

  // Account Investigation Controls
  const [selectedAccountId, setSelectedAccountId] = useState<string>('ACC-CBE-0020');
  const [accountDetail, setAccountDetail] = useState<AccountInvestigationDetail | null>(null);
  const [accountLoading, setAccountLoading] = useState<boolean>(false);

  // Evidence Drawers
  const [inspectedAlert, setInspectedAlert] = useState<FraudAlertRecord | null>(null);
  const [inspectedTransactionId, setInspectedTransactionId] = useState<string | null>(null);

  // Simulation Lab
  const [activeSimulation, setActiveSimulation] = useState<SimulationRunResult | null>(null);
  const [simulationHistory, setSimulationHistory] = useState<SimulationRunResult[]>([]);
  const [simRunning, setSimRunning] = useState<boolean>(false);

  // Evaluation Report
  const [evaluationReport, setEvaluationReport] = useState<EvaluationMetricsReport | null>(null);
  const [evaluationLoading, setEvaluationLoading] = useState<boolean>(false);

  const clearStatusBanner = useCallback(() => setStatusBanner(null), []);
  const clearGraphHighlight = useCallback(() => setGraphHighlight(null), []);

  const refreshBranchOverview = useCallback(
    async (filters?: { startDate?: string; endDate?: string; channel?: string }) => {
      try {
        setLoading(true);
        const params = new URLSearchParams();
        if (filters?.startDate) params.set('startDate', filters.startDate);
        if (filters?.endDate) params.set('endDate', filters.endDate);
        if (filters?.channel) params.set('channel', filters.channel);

        const [overviewRes, merRes] = await Promise.all([
          fetch(`/api/v1/branch/overview?${params.toString()}`),
          fetch('/api/v1/branch/merchants'),
        ]);
        if (overviewRes.ok) {
          const data = await overviewRes.json();
          setMetrics(data.metrics);
          setClusters(data.clusters || []);
          setAlerts(data.alerts || []);
          setCases(data.cases || []);
          setMetadata(data.metadata || null);
          setActiveSimulation(data.activeSimulation || null);
          setSimulationHistory(data.simulationHistory || []);
        }
        if (merRes.ok) {
          const mData = await merRes.json();
          setMerchants(mData.merchants || []);
        }
      } catch (err) {
        console.error('[BranchIntelligence] Failed to load overview:', err);
      } finally {
        setLoading(false);
      }
    },
    []
  );

  const refreshGraph = useCallback(async () => {
    try {
      setGraphLoading(true);
      const params = new URLSearchParams({
        viewMode: graphViewMode,
        accountId: graphFocalAccountId,
        hopDepth: String(graphHopDepth),
        sourceAccountId: graphSourceAccountId,
        targetAccountId: graphTargetAccountId,
        clusterId: graphClusterId,
        channelFilter: graphChannelFilter,
        minRiskLevel: graphRiskFilter,
        searchQuery: graphSearchQuery,
      });
      const res = await fetch(`/api/v1/branch/graph?${params.toString()}`);
      if (res.ok) {
        const data = await res.json();
        setCurrentGraph(data.graph);
      }
    } catch (err) {
      console.error('[BranchIntelligence] Failed to fetch graph:', err);
    } finally {
      setGraphLoading(false);
    }
  }, [
    graphViewMode,
    graphFocalAccountId,
    graphHopDepth,
    graphSourceAccountId,
    graphTargetAccountId,
    graphClusterId,
    graphChannelFilter,
    graphRiskFilter,
    graphSearchQuery,
  ]);

  const fetchAccountDetail = useCallback(async (accId: string) => {
    if (!accId) return;
    try {
      setAccountLoading(true);
      const res = await fetch(`/api/v1/branch/accounts/${encodeURIComponent(accId)}`);
      if (res.ok) {
        const data = await res.json();
        setAccountDetail(data);
      }
    } catch (err) {
      console.error('[BranchIntelligence] Failed to load account detail:', err);
    } finally {
      setAccountLoading(false);
    }
  }, []);

  const fetchEvaluationReport = useCallback(async () => {
    try {
      setEvaluationLoading(true);
      const res = await fetch('/api/v1/branch/evaluation');
      if (res.ok) {
        const data = await res.json();
        setEvaluationReport(data.report);
      }
    } catch (err) {
      console.error('[BranchIntelligence] Failed to load evaluation report:', err);
    } finally {
      setEvaluationLoading(false);
    }
  }, []);

  useEffect(() => {
    refreshBranchOverview();
    fetchEvaluationReport();
  }, [refreshBranchOverview, fetchEvaluationReport]);

  useEffect(() => {
    refreshGraph();
  }, [refreshGraph]);

  useEffect(() => {
    fetchAccountDetail(selectedAccountId);
  }, [selectedAccountId, fetchAccountDetail]);

  const handleSeedDataset = useCallback(
    async (forceReset: boolean = false, transactionCount: number = 425) => {
      try {
        setIsSeeding(true);
        setGraphHighlight(null);
        const result = await executeBranchDatasetSeed({
          forceReset,
          transactionCount,
          onProgress: (p) => setSeedingProgress(p),
        });
        setMetrics(result.overview.metrics);
        setClusters(result.overview.clusters || []);
        setAlerts(result.overview.alerts || []);
        setCases(result.overview.cases || []);
        setMetadata(result.overview.metadata || null);
        await Promise.all([
          refreshGraph(),
          fetchAccountDetail(selectedAccountId),
          fetchEvaluationReport(),
        ]);
        setStatusBanner({
          type: result.alreadyExisted ? 'info' : 'success',
          text: result.message,
        });
      } catch (err) {
        setStatusBanner({
          type: 'warning',
          text: err instanceof Error ? err.message : 'Dataset seeding encountered an issue.',
        });
      } finally {
        setIsSeeding(false);
        setTimeout(() => setSeedingProgress(null), 1500);
      }
    },
    [refreshGraph, fetchAccountDetail, selectedAccountId, fetchEvaluationReport]
  );

  const handleRerunDetection = useCallback(async () => {
    try {
      setLoading(true);
      const res = await fetch('/api/v1/branch/rerun-detection', { method: 'POST' });
      if (res.ok) {
        const data = await res.json();
        setMetrics(data.metrics);
        setClusters(data.clusters || []);
        setAlerts(data.alerts || []);
        setCases(data.cases || []);
        setMetadata(data.metadata || null);
        await Promise.all([refreshGraph(), fetchEvaluationReport()]);
        setStatusBanner({ type: 'success', text: data.message });
      }
    } finally {
      setLoading(false);
    }
  }, [refreshGraph, fetchEvaluationReport]);

  const navigateToAccountInvestigation = useCallback(
    (accountId: string) => {
      setSelectedAccountId(accountId);
      setGraphFocalAccountId(accountId);
      setActivePage('account-investigation');
    },
    [setActivePage]
  );

  const locateAccountOnNetworkGraph = useCallback(
    (accountId: string, opts?: { viewMode?: GraphViewMode; navigateToGraph?: boolean }) => {
      const targetViewMode = opts?.viewMode ?? 'branch_overview';
      const shouldNavigate = opts?.navigateToGraph ?? true;

      // Reset stale filters so the target account and its subgraph are guaranteed visible
      setGraphClusterId('ALL');
      setGraphChannelFilter('ALL');
      setGraphRiskFilter('ALL');
      setGraphSearchQuery('');
      setSelectedAccountId(accountId);
      setGraphFocalAccountId(accountId);
      setGraphViewMode(targetViewMode);

      if (targetViewMode === 'account_investigation') {
        // Ego-graph mode already centers strictly on this account; clear any stale alert highlight
        setGraphHighlight(null);
      } else {
        const linkedAlert = alerts.find(
          (al) =>
            al.primary_account_id === accountId || al.related_account_ids.includes(accountId)
        );
        const topAcc = metrics?.topSuspiciousAccounts.find((a) => a.account_id === accountId);

        setGraphHighlight({
          id: accountId,
          alertId: linkedAlert?.alert_id,
          clusterId: topAcc?.cluster_id || linkedAlert?.cluster_id,
          title: topAcc
            ? `${accountId} — ${topAcc.customer_name} (Risk ${topAcc.risk_score}/100)`
            : `Account Neighborhood: ${accountId}`,
          subtitle: linkedAlert
            ? `Linked Alert ${linkedAlert.alert_id}: ${linkedAlert.category_label} • Showing account + all direct transaction corridors`
            : `Highlighting ${accountId} and all direct branch counterparties inside the whole network`,
          severity: topAcc?.risk_level ?? linkedAlert?.severity ?? 'High',
          // Pass just the focal account ID with empty edgeIds so the canvas highlights it + every 1-hop incident edge & neighbor!
          nodeIds: [accountId],
          edgeIds: [],
        });
      }

      if (shouldNavigate) {
        setActivePage('transaction-network');
      }
    },
    [alerts, metrics, setActivePage]
  );

  const navigateToNetworkGraph = useCallback(
    (opts: {
      viewMode: GraphViewMode;
      accountId?: string;
      clusterId?: string;
      sourceAccountId?: string;
      targetAccountId?: string;
    }) => {
      // Clear stale highlight and filters so navigation never shows an old faded/unrelated graph
      setGraphHighlight(null);
      setGraphSearchQuery('');
      setGraphChannelFilter('ALL');
      setGraphRiskFilter('ALL');
      setGraphClusterId(opts.clusterId ?? 'ALL');
      setGraphViewMode(opts.viewMode);
      if (opts.accountId) {
        setGraphFocalAccountId(opts.accountId);
        setSelectedAccountId(opts.accountId);
      }
      if (opts.sourceAccountId) setGraphSourceAccountId(opts.sourceAccountId);
      if (opts.targetAccountId) setGraphTargetAccountId(opts.targetAccountId);
      setActivePage('transaction-network');
    },
    [setActivePage]
  );

  const selectAlertAndHighlightOnGraph = useCallback(
    (alert: FraudAlertRecord, navigateToGraph: boolean = false) => {
      // Ensure the whole graph is loaded if a cluster or search filter would hide the highlighted problem
      if (graphClusterId !== 'ALL' && graphClusterId !== alert.cluster_id) {
        setGraphClusterId('ALL');
      }
      if (
        graphViewMode === 'account_investigation' &&
        !alert.related_account_ids.includes(graphFocalAccountId)
      ) {
        setGraphViewMode('branch_overview');
      }
      if (graphSearchQuery.trim()) {
        setGraphSearchQuery('');
      }

      const nodeIds = Array.from(
        new Set(
          [
            alert.primary_account_id,
            ...alert.related_account_ids,
            alert.merchant_id,
            alert.device_id,
          ].filter(Boolean) as string[]
        )
      );

      const edgeIds = [...alert.related_transaction_ids];
      if (alert.merchant_id && alert.primary_account_id) {
        edgeIds.push(`SETTLE-${alert.merchant_id}->${alert.primary_account_id}`);
      }
      if (alert.device_id) {
        for (const accId of alert.related_account_ids) {
          edgeIds.push(`DEVLINK-${alert.device_id}->${accId}`);
        }
      }

      setGraphHighlight({
        id: alert.alert_id,
        title: alert.title,
        subtitle: `${alert.category_label} • Primary: ${alert.primary_account_id} • ₹${alert.total_flagged_amount.toLocaleString('en-IN')}`,
        severity: alert.severity,
        nodeIds,
        edgeIds,
        clusterId: alert.cluster_id,
      });

      if (navigateToGraph) {
        setActivePage('transaction-network');
      }
    },
    [graphClusterId, graphViewMode, graphFocalAccountId, graphSearchQuery, setActivePage]
  );

  const handleUpdateAlertStatus = useCallback(
    async (alertId: string, status: FraudAlertRecord['status']) => {
      const res = await fetch(`/api/v1/branch/alerts/${encodeURIComponent(alertId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const data = await res.json();
        setAlerts((prev) => prev.map((a) => (a.alert_id === alertId ? data.alert : a)));
        await syncAlertStatusToFirestore(data.alert);
        setStatusBanner({
          type: 'success',
          text: `Updated alert ${alertId} status to ${status}.`,
        });
      }
    },
    []
  );

  const handleRemediateAlert = useCallback(
    async (alertId: string, analystNote?: string) => {
      const res = await fetch(`/api/v1/branch/alerts/${encodeURIComponent(alertId)}/remediate`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ analystNote }),
      });
      if (res.ok) {
        const data = await res.json();
        setMetrics(data.metrics);
        setClusters(data.clusters || []);
        setAlerts(data.alerts || []);
        setCases(data.cases || []);
        setMetadata(data.metadata || null);
        if (data.alert) {
          await syncAlertStatusToFirestore(data.alert);
        }
        await Promise.all([
          refreshGraph(),
          fetchAccountDetail(selectedAccountId),
          fetchEvaluationReport(),
        ]);
        setStatusBanner({
          type: 'success',
          text: data.message || `Applied dataset fix and cleared alert ${alertId}.`,
        });
      }
    },
    [refreshGraph, fetchAccountDetail, selectedAccountId, fetchEvaluationReport]
  );

  const handleCorrectDatasetRecord = useCallback(
    async (params: {
      entityType: 'transaction' | 'account' | 'merchant';
      entityId: string;
      updates: Record<string, unknown>;
      reason?: string;
    }) => {
      const res = await fetch('/api/v1/branch/dataset/correct', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(params),
      });
      if (res.ok) {
        const data = await res.json();
        setMetrics(data.metrics);
        setClusters(data.clusters || []);
        setAlerts(data.alerts || []);
        setCases(data.cases || []);
        setMetadata(data.metadata || null);
        await Promise.all([
          refreshGraph(),
          fetchAccountDetail(selectedAccountId),
          fetchEvaluationReport(),
        ]);
        setStatusBanner({
          type: 'success',
          text: data.message || `Updated ${params.entityType} ${params.entityId} in branch dataset.`,
        });
      }
    },
    [refreshGraph, fetchAccountDetail, selectedAccountId, fetchEvaluationReport]
  );

  const handleCreateCaseFromAlert = useCallback(
    async (alert: FraudAlertRecord) => {
      const res = await fetch('/api/v1/branch/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          title: `Investigation: ${alert.title}`,
          primary_account_id: alert.primary_account_id,
          priority: alert.severity,
          summary: alert.detection_reason,
          linked_alert_ids: [alert.alert_id],
          linked_account_ids: alert.related_account_ids,
          linked_transaction_ids: alert.related_transaction_ids,
        }),
      });
      if (res.ok) {
        const data = await res.json();
        setCases((prev) => [data.caseRecord, ...prev]);
        await syncCaseToFirestore(data.caseRecord);
        setStatusBanner({
          type: 'success',
          text: `Created Investigation Case ${data.caseRecord.case_id} for ${alert.primary_account_id}.`,
        });
        setActivePage('investigation-cases');
      }
    },
    [setActivePage]
  );

  const handleCreateCustomCase = useCallback(
    async (input: {
      title: string;
      primary_account_id: string;
      priority: RiskLevel;
      summary: string;
      assigned_investigator?: string;
      linked_alert_ids?: string[];
      linked_account_ids?: string[];
      linked_transaction_ids?: string[];
    }) => {
      const res = await fetch('/api/v1/branch/cases', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(input),
      });
      if (res.ok) {
        const data = await res.json();
        setCases((prev) => [data.caseRecord, ...prev]);
        await syncCaseToFirestore(data.caseRecord);
        setStatusBanner({
          type: 'success',
          text: `Created Investigation Case ${data.caseRecord.case_id}.`,
        });
      }
    },
    []
  );

  const handleUpdateCaseStatus = useCallback(
    async (caseId: string, status: InvestigationCaseRecord['status']) => {
      const res = await fetch(`/api/v1/branch/cases/${encodeURIComponent(caseId)}/status`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status }),
      });
      if (res.ok) {
        const data = await res.json();
        setCases((prev) => prev.map((c) => (c.case_id === caseId ? data.caseRecord : c)));
        await syncCaseToFirestore(data.caseRecord);
        setStatusBanner({
          type: 'success',
          text: `Case ${caseId} moved to "${status}".`,
        });
      }
    },
    []
  );

  const handleAddCaseNote = useCallback(
    async (caseId: string, author: string, noteText: string) => {
      const res = await fetch(`/api/v1/branch/cases/${encodeURIComponent(caseId)}/notes`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ author, note_text: noteText }),
      });
      if (res.ok) {
        const data = await res.json();
        setCases((prev) => prev.map((c) => (c.case_id === caseId ? data.caseRecord : c)));
      }
    },
    []
  );

  const handleRunSimulation = useCallback(async (scenarioType: SimulationScenarioType) => {
    try {
      setSimRunning(true);
      const res = await fetch('/api/v1/branch/simulate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scenarioType }),
      });
      if (res.ok) {
        const data = await res.json();
        setActiveSimulation(data.simulation);
        setSimulationHistory((prev) => [data.simulation, ...prev]);
        await syncSimulationRunToFirestore(data.simulation);
      }
    } finally {
      setSimRunning(false);
    }
  }, []);

  const handleResetSimulation = useCallback(async () => {
    await fetch('/api/v1/branch/simulate/reset', { method: 'POST' });
    setActiveSimulation(null);
    setStatusBanner({
      type: 'info',
      text: 'Cleared active sandbox simulation. Baseline branch dataset remains untouched.',
    });
  }, []);

  return (
    <BranchIntelligenceContext.Provider
      value={{
        loading,
        isSeeding,
        seedingProgress,
        statusBanner,
        clearStatusBanner,
        metrics,
        clusters,
        alerts,
        cases,
        merchants,
        metadata,
        graphViewMode,
        setGraphViewMode,
        graphFocalAccountId,
        setGraphFocalAccountId,
        graphHopDepth,
        setGraphHopDepth,
        graphSourceAccountId,
        setGraphSourceAccountId,
        graphTargetAccountId,
        setGraphTargetAccountId,
        graphClusterId,
        setGraphClusterId,
        graphChannelFilter,
        setGraphChannelFilter,
        graphRiskFilter,
        setGraphRiskFilter,
        graphSearchQuery,
        setGraphSearchQuery,
        currentGraph,
        graphLoading,
        refreshGraph,
        graphHighlight,
        setGraphHighlight,
        clearGraphHighlight,
        selectAlertAndHighlightOnGraph,
        selectedAccountId,
        setSelectedAccountId,
        accountDetail,
        accountLoading,
        inspectedAlert,
        setInspectedAlert,
        inspectedTransactionId,
        setInspectedTransactionId,
        activeSimulation,
        simulationHistory,
        simRunning,
        evaluationReport,
        evaluationLoading,
        fetchEvaluationReport,
        refreshBranchOverview,
        handleSeedDataset,
        handleRerunDetection,
        navigateToAccountInvestigation,
        locateAccountOnNetworkGraph,
        navigateToNetworkGraph,
        handleUpdateAlertStatus,
        handleRemediateAlert,
        handleCorrectDatasetRecord,
        handleCreateCaseFromAlert,
        handleCreateCustomCase,
        handleUpdateCaseStatus,
        handleAddCaseNote,
        handleRunSimulation,
        handleResetSimulation,
      }}
    >
      {children}
    </BranchIntelligenceContext.Provider>
  );
}

export function useBranchIntelligence(): BranchIntelligenceContextValue {
  const ctx = useContext(BranchIntelligenceContext);
  if (!ctx) {
    throw new Error('useBranchIntelligence must be used within a BranchIntelligenceProvider');
  }
  return ctx;
}
