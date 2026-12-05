import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import {
  BranchDashboardMetrics,
  BranchGraphHighlight,
  BranchGraphPayload,
  EvaluationMetricsReport,
  FraudAlertRecord,
  GraphViewMode,
  InvestigationCaseRecord,
  MerchantRecord,
  SimulationRunResult,
  SimulationScenarioType,
  SuspiciousClusterRecord,
} from '../../shared/branchIntelligenceTypes';
import {
  type AccountDetailResponse,
  branchApiClient,
  type BranchMetadataSummary,
  type BranchOverviewSnapshot,
  type CreateCasePayload,
  type DatasetCorrectionPayload,
} from '../services/branchApiClient';
import {
  executeBranchDatasetSeed,
  SeedingProgressStep,
  syncAlertStatusToFirestore,
  syncCaseToFirestore,
  syncSimulationRunToFirestore,
} from '../services/firestoreBranchService';
import { useWorkspace } from './WorkspaceContext';

export type AccountInvestigationDetail = AccountDetailResponse;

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
  metadata: BranchMetadataSummary | null;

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
  handleCorrectDatasetRecord: (params: DatasetCorrectionPayload) => Promise<void>;
  handleCreateCaseFromAlert: (alert: FraudAlertRecord) => Promise<void>;
  handleCreateCustomCase: (input: CreateCasePayload) => Promise<void>;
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
  const [metadata, setMetadata] = useState<BranchMetadataSummary | null>(null);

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

  const applyOverviewSnapshot = useCallback((snapshot: BranchOverviewSnapshot) => {
    setMetrics(snapshot.metrics);
    setClusters(snapshot.clusters || []);
    setAlerts(snapshot.alerts || []);
    setCases(snapshot.cases || []);
    setMetadata(snapshot.metadata || null);
    if (snapshot.activeSimulation !== undefined) {
      setActiveSimulation(snapshot.activeSimulation);
    }
    if (snapshot.simulationHistory !== undefined) {
      setSimulationHistory(snapshot.simulationHistory);
    }
  }, []);

  const reportErrorBanner = useCallback((fallbackMessage: string, err: unknown) => {
    const text = err instanceof Error && err.message ? err.message : fallbackMessage;
    setStatusBanner({ type: 'warning', text });
  }, []);

  const refreshBranchOverview = useCallback(
    async (filters?: { startDate?: string; endDate?: string; channel?: string }) => {
      try {
        setLoading(true);
        const [overviewData, merchantsData] = await Promise.all([
          branchApiClient.fetchOverview(filters),
          branchApiClient.fetchMerchants(),
        ]);
        applyOverviewSnapshot(overviewData);
        setMerchants(merchantsData.merchants || []);
      } catch (err) {
        console.error('[BranchIntelligence] Failed to load overview:', err);
      } finally {
        setLoading(false);
      }
    },
    [applyOverviewSnapshot]
  );

  const refreshGraph = useCallback(async () => {
    try {
      setGraphLoading(true);
      const data = await branchApiClient.fetchGraph({
        viewMode: graphViewMode,
        accountId: graphFocalAccountId,
        hopDepth: graphHopDepth,
        sourceAccountId: graphSourceAccountId,
        targetAccountId: graphTargetAccountId,
        clusterId: graphClusterId,
        channelFilter: graphChannelFilter,
        minRiskLevel: graphRiskFilter,
        searchQuery: graphSearchQuery,
      });
      setCurrentGraph(data.graph);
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
      const data = await branchApiClient.fetchAccountDetail(accId);
      setAccountDetail(data);
    } catch (err) {
      console.error('[BranchIntelligence] Failed to load account detail:', err);
    } finally {
      setAccountLoading(false);
    }
  }, []);

  const fetchEvaluationReport = useCallback(async () => {
    try {
      setEvaluationLoading(true);
      const data = await branchApiClient.fetchEvaluationReport();
      setEvaluationReport(data.report);
    } catch (err) {
      console.error('[BranchIntelligence] Failed to load evaluation report:', err);
    } finally {
      setEvaluationLoading(false);
    }
  }, []);

  const refreshDerivedViews = useCallback(async () => {
    await Promise.all([
      refreshGraph(),
      fetchAccountDetail(selectedAccountId),
      fetchEvaluationReport(),
    ]);
  }, [refreshGraph, fetchAccountDetail, selectedAccountId, fetchEvaluationReport]);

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
        applyOverviewSnapshot(result.overview);
        await refreshDerivedViews();
        setStatusBanner({
          type: result.alreadyExisted ? 'info' : 'success',
          text: result.message,
        });
      } catch (err) {
        reportErrorBanner('Dataset seeding encountered an issue.', err);
      } finally {
        setIsSeeding(false);
        setTimeout(() => setSeedingProgress(null), 1500);
      }
    },
    [applyOverviewSnapshot, refreshDerivedViews, reportErrorBanner]
  );

  const handleRerunDetection = useCallback(async () => {
    try {
      setLoading(true);
      const data = await branchApiClient.rerunDetection();
      applyOverviewSnapshot(data);
      await Promise.all([refreshGraph(), fetchEvaluationReport()]);
      if (data.message) {
        setStatusBanner({ type: 'success', text: data.message });
      }
    } catch (err) {
      reportErrorBanner('Failed to re-run fraud detection engine.', err);
    } finally {
      setLoading(false);
    }
  }, [applyOverviewSnapshot, refreshGraph, fetchEvaluationReport, reportErrorBanner]);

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

      setGraphClusterId('ALL');
      setGraphChannelFilter('ALL');
      setGraphRiskFilter('ALL');
      setGraphSearchQuery('');
      setSelectedAccountId(accountId);
      setGraphFocalAccountId(accountId);
      setGraphViewMode(targetViewMode);

      if (targetViewMode === 'account_investigation') {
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
      try {
        const data = await branchApiClient.updateAlertStatus(alertId, status);
        setAlerts((prev) => prev.map((a) => (a.alert_id === alertId ? data.alert : a)));
        await syncAlertStatusToFirestore(data.alert);
        setStatusBanner({
          type: 'success',
          text: `Updated alert ${alertId} status to ${status}.`,
        });
      } catch (err) {
        reportErrorBanner(`Failed to update status for alert ${alertId}.`, err);
      }
    },
    [reportErrorBanner]
  );

  const handleRemediateAlert = useCallback(
    async (alertId: string, analystNote?: string) => {
      try {
        const data = await branchApiClient.remediateAlert(alertId, analystNote);
        applyOverviewSnapshot(data);
        if (data.alert) {
          await syncAlertStatusToFirestore(data.alert);
        }
        await refreshDerivedViews();
        setStatusBanner({
          type: 'success',
          text: data.message || `Applied dataset fix and cleared alert ${alertId}.`,
        });
      } catch (err) {
        reportErrorBanner(`Failed to remediate alert ${alertId}.`, err);
      }
    },
    [applyOverviewSnapshot, refreshDerivedViews, reportErrorBanner]
  );

  const handleCorrectDatasetRecord = useCallback(
    async (params: DatasetCorrectionPayload) => {
      try {
        const data = await branchApiClient.correctDatasetRecord(params);
        applyOverviewSnapshot(data);
        await refreshDerivedViews();
        setStatusBanner({
          type: 'success',
          text: data.message || `Updated ${params.entityType} ${params.entityId} in branch dataset.`,
        });
      } catch (err) {
        reportErrorBanner(`Failed to update ${params.entityType} ${params.entityId}.`, err);
      }
    },
    [applyOverviewSnapshot, refreshDerivedViews, reportErrorBanner]
  );

  const handleCreateCaseFromAlert = useCallback(
    async (alert: FraudAlertRecord) => {
      try {
        const data = await branchApiClient.createCase({
          title: `Investigation: ${alert.title}`,
          primary_account_id: alert.primary_account_id,
          priority: alert.severity,
          summary: alert.detection_reason,
          linked_alert_ids: [alert.alert_id],
          linked_account_ids: alert.related_account_ids,
          linked_transaction_ids: alert.related_transaction_ids,
        });
        setCases((prev) => [data.caseRecord, ...prev]);
        await syncCaseToFirestore(data.caseRecord);
        setStatusBanner({
          type: 'success',
          text: `Created Investigation Case ${data.caseRecord.case_id} for ${alert.primary_account_id}.`,
        });
        setActivePage('investigation-cases');
      } catch (err) {
        reportErrorBanner('Failed to create investigation case from alert.', err);
      }
    },
    [setActivePage, reportErrorBanner]
  );

  const handleCreateCustomCase = useCallback(
    async (input: CreateCasePayload) => {
      try {
        const data = await branchApiClient.createCase(input);
        setCases((prev) => [data.caseRecord, ...prev]);
        await syncCaseToFirestore(data.caseRecord);
        setStatusBanner({
          type: 'success',
          text: `Created Investigation Case ${data.caseRecord.case_id}.`,
        });
      } catch (err) {
        reportErrorBanner('Failed to create investigation case.', err);
      }
    },
    [reportErrorBanner]
  );

  const handleUpdateCaseStatus = useCallback(
    async (caseId: string, status: InvestigationCaseRecord['status']) => {
      try {
        const data = await branchApiClient.updateCaseStatus(caseId, status);
        setCases((prev) => prev.map((c) => (c.case_id === caseId ? data.caseRecord : c)));
        await syncCaseToFirestore(data.caseRecord);
        setStatusBanner({
          type: 'success',
          text: `Case ${caseId} moved to "${status}".`,
        });
      } catch (err) {
        reportErrorBanner(`Failed to update status for case ${caseId}.`, err);
      }
    },
    [reportErrorBanner]
  );

  const handleAddCaseNote = useCallback(
    async (caseId: string, author: string, noteText: string) => {
      try {
        const data = await branchApiClient.addCaseNote(caseId, author, noteText);
        setCases((prev) => prev.map((c) => (c.case_id === caseId ? data.caseRecord : c)));
      } catch (err) {
        reportErrorBanner(`Failed to append note to case ${caseId}.`, err);
      }
    },
    [reportErrorBanner]
  );

  const handleRunSimulation = useCallback(
    async (scenarioType: SimulationScenarioType) => {
      try {
        setSimRunning(true);
        const data = await branchApiClient.runSimulation(scenarioType);
        setActiveSimulation(data.simulation);
        setSimulationHistory((prev) => [data.simulation, ...prev]);
        await syncSimulationRunToFirestore(data.simulation);
      } catch (err) {
        reportErrorBanner('Failed to execute isolated fraud simulation.', err);
      } finally {
        setSimRunning(false);
      }
    },
    [reportErrorBanner]
  );

  const handleResetSimulation = useCallback(async () => {
    try {
      await branchApiClient.resetSimulation();
      setActiveSimulation(null);
      setStatusBanner({
        type: 'info',
        text: 'Cleared active sandbox simulation. Baseline branch dataset remains untouched.',
      });
    } catch (err) {
      reportErrorBanner('Failed to reset sandbox simulation.', err);
    }
  }, [reportErrorBanner]);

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
