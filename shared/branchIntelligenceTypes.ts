/**
 * EvidenceOS — Financial Fraud Intelligence Network
 * Shared Domain Types for Coimbatore Rural Bank – Demo Branch
 */

export type AccountType = 'savings' | 'salary' | 'current' | 'merchant_settlement';
export type KycStatus = 'VERIFIED' | 'PENDING_REKYC' | 'ENHANCED_DUE_DILIGENCE';
export type AccountStatus = 'ACTIVE' | 'UNDER_REVIEW' | 'RESTRICTED' | 'DORMANT';
export type RiskLevel = 'Low' | 'Medium' | 'High' | 'Critical';

export type TransactionChannel = 'UPI' | 'IMPS' | 'NEFT' | 'ATM' | 'POS' | 'Internet banking';
export type TransactionType =
  | 'TRANSFER'
  | 'MERCHANT_PAYMENT'
  | 'SETTLEMENT'
  | 'CASH_WITHDRAWAL'
  | 'SALARY_CREDIT'
  | 'INVOICE_SETTLEMENT';
export type TransactionStatus = 'COMPLETED' | 'FAILED' | 'REVERSED' | 'PENDING';

export type FraudCategoryCode =
  | 'TRANSACTION_ANOMALY'
  | 'MULE_ACCOUNT_NETWORK'
  | 'CIRCULAR_TRANSACTION'
  | 'TRANSACTION_STRUCTURING'
  | 'SUSPICIOUS_MERCHANT'
  | 'NETWORK_CLUSTER_RISK'
  | 'ACCOUNT_TAKEOVER'
  | 'SHARED_DEVICE_IDENTITY';

export interface BankBranchRecord {
  branch_id: string;
  branch_name: string;
  ifsc_code: string;
  region: string;
  district: string;
  state: string;
  total_accounts: number;
  total_transactions: number;
  total_merchants: number;
  total_devices: number;
  total_beneficiaries: number;
  synthetic_environment: boolean;
  dataset_version: string;
  generated_at: string;
}

export interface RiskFeatureContribution {
  feature: string;
  weight: number;
  scoreContribution: number;
  observedValue: string;
  rationale: string;
}

export interface ExplainableRiskScore {
  entityId: string;
  entityType: 'transaction' | 'account' | 'merchant' | 'network_cluster';
  score: number; // 0 - 100
  level: RiskLevel;
  contributingFeatures: RiskFeatureContribution[];
  explanation: string;
  relatedTransactionIds: string[];
  relatedAccountIds: string[];
  evidenceReferences: string[];
}

export interface BankAccountRecord {
  account_id: string;
  customer_name: string;
  account_type: AccountType;
  branch_id: string;
  opening_date: string;
  current_balance: number;
  average_monthly_balance: number;
  kyc_status: KycStatus;
  occupation_or_business: string;
  city: string;
  state: string;
  registered_device_id: string;
  risk_score: number;
  risk_level: RiskLevel;
  status: AccountStatus;
  // Computed analytical fields (populated by detection engine)
  incoming_count?: number;
  outgoing_count?: number;
  total_inflow?: number;
  total_outflow?: number;
  suspicious_tx_count?: number;
  connected_account_count?: number;
  degree_centrality?: number;
  betweenness_score?: number;
  cluster_id?: string;
  risk_breakdown?: ExplainableRiskScore;
}

export interface BankTransactionRecord {
  transaction_id: string;
  branch_id: string;
  sender_account_id: string;
  receiver_account_id: string;
  receiver_type: 'account' | 'merchant' | 'beneficiary';
  merchant_id: string;
  beneficiary_id: string;
  amount: number;
  currency: 'INR';
  transaction_type: TransactionType;
  channel: TransactionChannel;
  timestamp: string;
  device_id: string;
  location: string;
  status: TransactionStatus;
  balance_before: number;
  balance_after: number;
  risk_score: number;
  is_suspicious: boolean;
  flag_reasons: string[];
  risk_breakdown?: ExplainableRiskScore;
  is_simulated?: boolean;
}

export interface MerchantRecord {
  merchant_id: string;
  branch_id: string;
  merchant_name: string;
  category: string;
  settlement_account_id: string;
  city: string;
  risk_score: number;
  risk_level: RiskLevel;
  total_volume: number;
  transaction_count: number;
  suspicious_tx_count?: number;
  high_risk_payer_count?: number;
  reversal_rate?: number;
  risk_breakdown?: ExplainableRiskScore;
}

export interface BeneficiaryRecord {
  beneficiary_id: string;
  branch_id: string;
  beneficiary_name: string;
  bank_name: string;
  ifsc_prefix: string;
  city: string;
  linked_internal_account_id: string;
  risk_score: number;
  linked_account_count: number;
}

export interface DeviceRecord {
  device_id: string;
  branch_id: string;
  device_fingerprint: string;
  device_type: 'Android Mobile' | 'iOS Mobile' | 'Web Browser' | 'POS Terminal' | 'ATM Terminal';
  os_version: string;
  ip_subnet: string;
  primary_location: string;
  linked_account_count: number;
  linked_account_ids: string[];
  risk_score: number;
}

export interface DatasetProblemComparison {
  baselineLabel: string;
  baselineValue: string;
  observedLabel: string;
  observedValue: string;
  varianceLabel: string;
  varianceValue: string;
}

export interface DatasetRemediationGuide {
  problemLocationSummary: string;
  affectedCollections: string[];
  anomalousFieldSummary: string;
  requiredProofOrAction: string;
  steps: string[];
  autoCorrectionLabel: string;
  autoCorrectionDescription: string;
  clearingEffect: string;
}

export interface BranchGraphHighlight {
  id: string;
  alertId?: string;
  clusterId?: string;
  title: string;
  subtitle?: string;
  reasonLabel?: string;
  severity?: RiskLevel;
  nodeIds: string[];
  edgeIds: string[];
  transactionIds?: string[];
  pathOrder?: string[];
}

export interface FraudAlertRecord {
  alert_id: string;
  branch_id: string;
  alert_category: FraudCategoryCode;
  category_label: string;
  title: string;
  risk_score: number;
  severity: RiskLevel;
  primary_account_id: string;
  merchant_id?: string;
  device_id?: string;
  cluster_id?: string;
  related_account_ids: string[];
  related_transaction_ids: string[];
  detection_reason: string;
  evidence_points: string[];
  feature_contributions: RiskFeatureContribution[];
  status: 'OPEN' | 'UNDER_REVIEW' | 'ESCALATED' | 'RESOLVED' | 'DISMISSED';
  detected_at: string;
  total_flagged_amount: number;
  is_simulated?: boolean;
  comparison?: DatasetProblemComparison;
  remediation_guide?: DatasetRemediationGuide;
  resolution_note?: string;
  remediated_at?: string;
  remediation_actions_applied?: string[];
}

export interface SuspiciousClusterRecord {
  cluster_id: string;
  pattern_type:
    | 'MULE_FUNNEL_RING'
    | 'CIRCULAR_TRANSFER_LOOP'
    | 'STRUCTURING_BURST'
    | 'MERCHANT_COLLUSION_CLUSTER'
    | 'SHARED_DEVICE_RING'
    | 'ATO_DRAIN_SEQUENCE';
  title: string;
  risk_score: number;
  severity: RiskLevel;
  account_ids: string[];
  merchant_ids: string[];
  device_ids: string[];
  transaction_ids: string[];
  total_volume: number;
  bridge_account_id: string;
  summary: string;
  risk_breakdown: ExplainableRiskScore;
}

export interface InvestigationCaseRecord {
  case_id: string;
  branch_id: string;
  title: string;
  status: 'Open' | 'Under Review' | 'Escalated' | 'Resolved' | 'Closed';
  priority: RiskLevel;
  primary_account_id: string;
  linked_alert_ids: string[];
  linked_account_ids: string[];
  linked_transaction_ids: string[];
  summary: string;
  assigned_investigator: string;
  created_at: string;
  updated_at: string;
  notes: InvestigationNoteRecord[];
  audit_trail: Array<{
    timestamp: string;
    actor: string;
    action: string;
    detail: string;
  }>;
}

export interface InvestigationNoteRecord {
  note_id: string;
  case_id: string;
  author: string;
  note_text: string;
  created_at: string;
}

export type GraphViewMode =
  | 'branch_overview'
  | 'account_investigation'
  | 'suspicious_network'
  | 'transaction_path';

export interface BranchGraphNode {
  id: string;
  label: string;
  entityType: 'account' | 'merchant' | 'beneficiary' | 'device';
  subType: string;
  riskScore: number;
  riskLevel: RiskLevel;
  totalVolume: number;
  transactionCount: number;
  degree: number;
  isSuspicious: boolean;
  isBridgeNode?: boolean;
  isSimulated?: boolean;
  clusterId?: string;
  metadata: Record<string, string | number | boolean>;
}

export interface BranchGraphEdge {
  id: string;
  source: string;
  target: string;
  label: string;
  edgeType: 'TRANSACTION' | 'AGGREGATED_FLOW' | 'SETTLEMENT_LINK' | 'USES_DEVICE';
  amount: number;
  transactionCount: number;
  channel: string;
  timestamp: string;
  riskScore: number;
  isSuspicious: boolean;
  status?: string;
  isSimulated?: boolean;
  transactionIds: string[];
  flagReasons: string[];
}

export interface BranchGraphPayload {
  viewMode: GraphViewMode;
  nodes: BranchGraphNode[];
  edges: BranchGraphEdge[];
  totalUnderlyingNodes: number;
  totalUnderlyingEdges: number;
  summary: string;
  highlightedPath?: string[];
}

export interface BranchDashboardMetrics {
  branch: BankBranchRecord;
  totalAccounts: number;
  totalTransactionsAnalysed: number;
  totalTransactionValue: number;
  suspiciousTransactionCount: number;
  suspiciousTransactionValue: number;
  accountsRequiringInvestigation: number;
  highRiskMerchantCount: number;
  activeInvestigationCount: number;
  suspiciousClusterCount: number;
  alertCountBySeverity: Record<RiskLevel, number>;
  accountTypeDistribution: Array<{ type: string; count: number; suspiciousCount: number }>;
  channelDistribution: Array<{
    channel: TransactionChannel;
    totalCount: number;
    suspiciousCount: number;
    totalVolume: number;
  }>;
  riskDistribution: Array<{ bucket: string; accounts: number; transactions: number; merchants: number }>;
  volumeOverTime: Array<{
    date: string;
    normalCount: number;
    suspiciousCount: number;
    normalVolume: number;
    suspiciousVolume: number;
    alertCount: number;
  }>;
  topSuspiciousAccounts: BankAccountRecord[];
  topSuspiciousMerchants: MerchantRecord[];
}

export type SimulationScenarioType =
  | 'mule_network'
  | 'circular_transfer'
  | 'transaction_structuring'
  | 'suspicious_merchant'
  | 'velocity_spike'
  | 'account_takeover';

export interface SimulationRunResult {
  run_id: string;
  branch_id: string;
  scenario_type: SimulationScenarioType;
  scenario_title: string;
  scenario_description: string;
  is_isolated_simulation: true;
  injected_transactions: BankTransactionRecord[];
  involved_account_ids: string[];
  expected_alerts: string[];
  detected_alerts: FraudAlertRecord[];
  graph_delta: {
    nodes: BranchGraphNode[];
    edges: BranchGraphEdge[];
  };
  max_risk_score: number;
  executed_at: string;
}

export interface GroundTruthScenario {
  scenario_id: string;
  scenario_type: FraudCategoryCode;
  title: string;
  description: string;
  involved_account_ids: string[];
  involved_transaction_ids: string[];
  involved_merchant_ids: string[];
}

export interface EvaluationMetricsReport {
  evaluatedAt: string;
  processingTimeMs: number;
  accountsAnalysed: number;
  transactionsAnalysed: number;
  merchantsAnalysed: number;
  groundTruthScenarioCount: number;
  groundTruthSuspiciousTxCount: number;
  groundTruthSuspiciousAccountCount: number;
  graphEngineMetrics: {
    truePositives: number;
    falsePositives: number;
    trueNegatives: number;
    falseNegatives: number;
    precision: number;
    recall: number;
    f1Score: number;
    falsePositiveRate: number;
  };
  baselineRuleEngineMetrics: {
    ruleDescription: string;
    truePositives: number;
    falsePositives: number;
    trueNegatives: number;
    falseNegatives: number;
    precision: number;
    recall: number;
    f1Score: number;
    falsePositiveRate: number;
  };
  scenarioDetectionBreakdown: Array<{
    scenarioId: string;
    scenarioType: FraudCategoryCode;
    title: string;
    plantedTxCount: number;
    detectedByGraphEngine: number;
    detectedByBaseline: number;
    graphDetectionRate: number;
    baselineDetectionRate: number;
    status: 'DETECTED' | 'PARTIAL' | 'MISSED';
  }>;
  negativeControlCheck: {
    description: string;
    passed: boolean;
    detail: string;
  };
}
