/**
 * EvidenceOS — Branch Dashboard KPI & Distribution Aggregator
 *
 * Computes real-time Bank-Wide Dashboard Metrics strictly from actual
 * operational analysis records and active investigation cases.
 */

import type {
  BranchDashboardMetrics,
  InvestigationCaseRecord,
  RiskLevel,
  TransactionChannel,
} from '../branchIntelligenceTypes';
import type { FraudAnalysisOutput } from './riskScoring';

export interface DashboardMetricsFilterOptions {
  startDate?: string;
  endDate?: string;
  channel?: string;
}

const ACCOUNT_TYPE_ORDER: ReadonlyArray<{ key: string; label: string }> = [
  { key: 'savings', label: 'Savings' },
  { key: 'salary', label: 'Salary' },
  { key: 'current', label: 'Current / Business' },
  { key: 'merchant_settlement', label: 'Merchant Settlement' },
];

const TRANSACTION_CHANNELS: ReadonlyArray<TransactionChannel> = [
  'UPI',
  'IMPS',
  'NEFT',
  'POS',
  'ATM',
  'Internet banking',
];

const RISK_SCORE_BUCKETS: ReadonlyArray<{ label: string; min: number; max: number }> = [
  { label: 'Low (0–34)', min: 0, max: 34 },
  { label: 'Medium (35–59)', min: 35, max: 59 },
  { label: 'High (60–79)', min: 60, max: 79 },
  { label: 'Critical (80–100)', min: 80, max: 100 },
];

export function computeBranchDashboardMetrics(
  analysis: FraudAnalysisOutput,
  cases: InvestigationCaseRecord[],
  options?: DashboardMetricsFilterOptions
): BranchDashboardMetrics {
  let filteredTxs = analysis.transactions;
  if (options?.startDate) {
    filteredTxs = filteredTxs.filter((t) => t.timestamp >= options.startDate!);
  }
  if (options?.endDate) {
    filteredTxs = filteredTxs.filter((t) => t.timestamp <= `${options.endDate!}T23:59:59.999Z`);
  }
  if (options?.channel && options.channel !== 'ALL') {
    filteredTxs = filteredTxs.filter((t) => t.channel === options.channel);
  }

  const totalTransactionValue = filteredTxs.reduce((s, t) => s + t.amount, 0);
  const suspiciousTxs = filteredTxs.filter((t) => t.is_suspicious);
  const suspiciousTransactionValue = suspiciousTxs.reduce((s, t) => s + t.amount, 0);

  const accountsRequiringInvestigation = analysis.accounts.filter(
    (a) => a.risk_score >= 60
  ).length;
  const highRiskMerchantCount = analysis.merchants.filter((m) => m.risk_score >= 60).length;
  const activeInvestigationCount = cases.filter(
    (c) => c.status !== 'Closed' && c.status !== 'Resolved'
  ).length;

  const alertCountBySeverity: Record<RiskLevel, number> = {
    Low: 0,
    Medium: 0,
    High: 0,
    Critical: 0,
  };
  for (const al of analysis.alerts) {
    alertCountBySeverity[al.severity] = (alertCountBySeverity[al.severity] ?? 0) + 1;
  }

  const accountTypeDistribution = ACCOUNT_TYPE_ORDER.map(({ key, label }) => {
    const matching = analysis.accounts.filter((a) => a.account_type === key);
    return {
      type: `${label} (${matching.length})`,
      count: matching.length,
      suspiciousCount: matching.filter((a) => a.risk_score >= 60).length,
    };
  });

  const channelDistribution = TRANSACTION_CHANNELS.map((ch) => {
    const chTxs = filteredTxs.filter((t) => t.channel === ch);
    const chSusp = chTxs.filter((t) => t.is_suspicious);
    return {
      channel: ch,
      totalCount: chTxs.length,
      suspiciousCount: chSusp.length,
      totalVolume: chTxs.reduce((s, t) => s + t.amount, 0),
    };
  });

  const riskDistribution = RISK_SCORE_BUCKETS.map((b) => ({
    bucket: b.label,
    accounts: analysis.accounts.filter((a) => a.risk_score >= b.min && a.risk_score <= b.max).length,
    transactions: filteredTxs.filter((t) => t.risk_score >= b.min && t.risk_score <= b.max).length,
    merchants: analysis.merchants.filter((m) => m.risk_score >= b.min && m.risk_score <= b.max).length,
  }));

  const byDate = new Map<
    string,
    {
      normalCount: number;
      suspiciousCount: number;
      normalVolume: number;
      suspiciousVolume: number;
      alertCount: number;
    }
  >();

  for (const tx of filteredTxs) {
    const dateKey = tx.timestamp.slice(0, 10);
    const entry = byDate.get(dateKey) ?? {
      normalCount: 0,
      suspiciousCount: 0,
      normalVolume: 0,
      suspiciousVolume: 0,
      alertCount: 0,
    };
    if (tx.is_suspicious) {
      entry.suspiciousCount += 1;
      entry.suspiciousVolume += tx.amount;
    } else {
      entry.normalCount += 1;
      entry.normalVolume += tx.amount;
    }
    byDate.set(dateKey, entry);
  }

  for (const al of analysis.alerts) {
    const dateKey = al.detected_at.slice(0, 10);
    const entry = byDate.get(dateKey);
    if (entry) {
      entry.alertCount += 1;
    }
  }

  const volumeOverTime = Array.from(byDate.entries())
    .sort((a, b) => a[0].localeCompare(b[0]))
    .map(([date, stats]) => ({
      date,
      ...stats,
    }));

  const topSuspiciousAccounts = [...analysis.accounts]
    .sort((a, b) => b.risk_score - a.risk_score || (b.total_outflow ?? 0) - (a.total_outflow ?? 0))
    .slice(0, 12);

  const topSuspiciousMerchants = [...analysis.merchants]
    .sort((a, b) => b.risk_score - a.risk_score || b.total_volume - a.total_volume)
    .slice(0, 10);

  return {
    branch: analysis.branch,
    totalAccounts: analysis.accounts.length,
    totalTransactionsAnalysed: filteredTxs.length,
    totalTransactionValue,
    suspiciousTransactionCount: suspiciousTxs.length,
    suspiciousTransactionValue,
    accountsRequiringInvestigation,
    highRiskMerchantCount,
    activeInvestigationCount,
    suspiciousClusterCount: analysis.clusters.length,
    alertCountBySeverity,
    accountTypeDistribution,
    channelDistribution,
    riskDistribution,
    volumeOverTime,
    topSuspiciousAccounts,
    topSuspiciousMerchants,
  };
}
