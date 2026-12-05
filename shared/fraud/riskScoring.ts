/**
 * EvidenceOS — Shared Fraud Risk Classification & Analysis I/O Types
 *
 * Pure deterministic risk-level thresholds and operational input/output
 * contracts shared across the fraud detection, metrics, graph, and simulation modules.
 */

import type {
  BankAccountRecord,
  BankBranchRecord,
  BankTransactionRecord,
  BeneficiaryRecord,
  DeviceRecord,
  FraudAlertRecord,
  MerchantRecord,
  RiskLevel,
  SuspiciousClusterRecord,
} from '../branchIntelligenceTypes';

/**
 * Maps a numeric 0–100 risk score to its standard EvidenceOS risk tier.
 */
export function scoreToRiskLevel(score: number): RiskLevel {
  if (score >= 80) return 'Critical';
  if (score >= 60) return 'High';
  if (score >= 35) return 'Medium';
  return 'Low';
}

export interface OperationalDatasetInput {
  branch: BankBranchRecord;
  accounts: BankAccountRecord[];
  merchants: MerchantRecord[];
  devices: DeviceRecord[];
  beneficiaries: BeneficiaryRecord[];
  transactions: BankTransactionRecord[];
}

export interface FraudAnalysisOutput {
  branch: BankBranchRecord;
  accounts: BankAccountRecord[];
  merchants: MerchantRecord[];
  devices: DeviceRecord[];
  beneficiaries: BeneficiaryRecord[];
  transactions: BankTransactionRecord[];
  alerts: FraudAlertRecord[];
  clusters: SuspiciousClusterRecord[];
  processingTimeMs: number;
}
