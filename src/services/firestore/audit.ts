/**
 * Live Dashboard-vs-Cloud-Firestore Verification Audit Engine.
 * Queries every user-owned branch collection directly from Cloud Firestore,
 * independently recomputes every dashboard KPI, chart series, distribution,
 * and entity parity check, and produces a structured VerificationReport.
 */

import { collection, getDocs, query, where } from 'firebase/firestore';
import firebaseConfig from '../../../firebase-applet-config.json';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  BranchDashboardMetrics,
  FraudAlertRecord,
  InvestigationCaseRecord,
  MerchantRecord,
  RiskLevel,
  TransactionChannel,
} from '../../../shared/branchIntelligenceTypes';
import { formatINRCompact } from '../../utils/formatters';
import {
  AuditSectionName,
  CollectionParitySummary,
  FIRESTORE_BRANCH_COLLECTIONS,
  FirebaseVerificationReport,
  FirestoreBranchCollectionName,
  FirestoreDocRecord,
  FirestoreJsonRecord,
  serializeFirestoreDocument,
  VerificationCheckItem,
} from './types';

function readString(doc: FirestoreJsonRecord | undefined, key: string): string | undefined {
  const val = doc?.[key];
  return typeof val === 'string' ? val : val !== undefined && val !== null ? String(val) : undefined;
}

function readNumber(doc: FirestoreJsonRecord | undefined, key: string, fallback = 0): number {
  const val = doc?.[key];
  const n = Number(val ?? fallback);
  return Number.isFinite(n) ? n : fallback;
}

/**
 * Executes a full live verification audit against Cloud Firestore.
 */
export async function runDashboardVsFirestoreAudit(params: {
  metrics: BranchDashboardMetrics;
  alerts: FraudAlertRecord[];
  cases: InvestigationCaseRecord[];
  merchants: MerchantRecord[];
  metadata: {
    version: string;
    seed: number;
    firestoreCollectionCounts: Record<string, number>;
  } | null;
  onProgress?: (label: string) => void;
}): Promise<FirebaseVerificationReport> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google to audit live Cloud Firestore records.');
  }

  const startedAt = performance.now();
  const uid = user.uid;
  const { metrics, alerts, cases, merchants, metadata, onProgress } = params;

  const rawCollections = {} as Record<FirestoreBranchCollectionName, FirestoreDocRecord[]>;

  for (const colMeta of FIRESTORE_BRANCH_COLLECTIONS) {
    onProgress?.(`Reading live /${colMeta.name} from Cloud Firestore...`);
    try {
      const snap = await getDocs(
        query(collection(db, colMeta.name), where('ownerId', '==', uid))
      );
      rawCollections[colMeta.name] = snap.docs.map((d) => ({
        id: d.id,
        collection: colMeta.name,
        data: serializeFirestoreDocument(d.data() as Record<string, unknown>),
      }));
    } catch (err) {
      handleFirestoreError(err, OperationType.LIST, colMeta.name);
    }
  }

  onProgress?.('Recomputing all dashboard KPIs, charts, and entity parity from Firestore docs...');

  const fsBranches = rawCollections.branches.map((d) => d.data);
  const fsMeta = rawCollections.dataset_metadata.map((d) => d.data);
  const fsAccounts = rawCollections.accounts.map((d) => d.data);
  const fsTransactions = rawCollections.transactions.map((d) => d.data);
  const fsMerchants = rawCollections.merchants.map((d) => d.data);
  const fsAlerts = rawCollections.fraud_alerts.map((d) => d.data);
  const fsCases = rawCollections.investigations.map((d) => d.data);

  const firestoreTotalDocuments = Object.values(rawCollections).reduce(
    (sum, list) => sum + list.length,
    0
  );
  const firestoreIsEmpty = firestoreTotalDocuments === 0;

  const expectedCounts: Record<FirestoreBranchCollectionName, number> = {
    dataset_metadata: metadata?.firestoreCollectionCounts?.dataset_metadata ?? 1,
    branches: metadata?.firestoreCollectionCounts?.branches ?? 1,
    accounts: metrics.totalAccounts,
    transactions: metrics.totalTransactionsAnalysed,
    merchants: merchants.length || metrics.branch.total_merchants,
    beneficiaries: metadata?.firestoreCollectionCounts?.beneficiaries ?? 120,
    devices: metrics.branch.total_devices,
    fraud_alerts: alerts.length,
    investigations: cases.length,
    investigation_notes: cases.reduce((sum, c) => sum + (c.notes?.length ?? 0), 0),
    simulation_runs: metadata?.firestoreCollectionCounts?.simulation_runs ?? 0,
  };

  const collectionSummaries: CollectionParitySummary[] = FIRESTORE_BRANCH_COLLECTIONS.map((col) => {
    const fsCount = rawCollections[col.name].length;
    const dashCount = expectedCounts[col.name];
    return {
      collection: col.name,
      label: col.label,
      firestoreCount: fsCount,
      dashboardCount: dashCount,
      match: fsCount === dashCount,
    };
  });

  const checks: VerificationCheckItem[] = [];

  const pushNumericCheck = (
    id: string,
    section: AuditSectionName,
    label: string,
    dashVal: number,
    fsVal: number,
    options?: { isCurrency?: boolean; missing?: boolean; detailOverride?: string }
  ) => {
    const fmt = (v: number) =>
      options?.isCurrency ? formatINRCompact(v) : v.toLocaleString('en-IN');
    const diff = fsVal - dashVal;
    const isMatch = !options?.missing && Math.abs(diff) < 0.5;
    checks.push({
      id,
      section,
      label,
      dashboardValue: fmt(dashVal),
      firestoreValue: options?.missing ? 'Not found in Firestore' : fmt(fsVal),
      delta: options?.missing
        ? 'Missing'
        : isMatch
        ? '0 (Exact Match)'
        : `${diff > 0 ? '+' : ''}${fmt(diff)}`,
      status: options?.missing ? 'MISSING_IN_FIREBASE' : isMatch ? 'MATCH' : 'MISMATCH',
      detail:
        options?.detailOverride ??
        (options?.missing
          ? 'No matching documents stored in Cloud Firestore yet.'
          : isMatch
          ? 'Dashboard value matches live Cloud Firestore aggregation exactly.'
          : `Difference of ${fmt(Math.abs(diff))} between Dashboard and live Cloud Firestore.`),
    });
  };

  const pushStringCheck = (
    id: string,
    section: AuditSectionName,
    label: string,
    dashVal: string,
    fsVal: string | undefined | null,
    detailMatch: string
  ) => {
    const missing = fsVal === undefined || fsVal === null || fsVal === '';
    const isMatch = !missing && String(dashVal) === String(fsVal);
    checks.push({
      id,
      section,
      label,
      dashboardValue: dashVal,
      firestoreValue: missing ? 'Not found in Firestore' : String(fsVal),
      delta: missing ? 'Missing' : isMatch ? 'Exact Match' : 'Mismatch',
      status: missing ? 'MISSING_IN_FIREBASE' : isMatch ? 'MATCH' : 'MISMATCH',
      detail: missing
        ? 'Collection document not yet written to Cloud Firestore.'
        : isMatch
        ? detailMatch
        : `Dashboard displays "${dashVal}" while Cloud Firestore stores "${fsVal}".`,
    });
  };

  // 1. Branch Identity & Dataset Metadata
  const primaryBranch = fsBranches[0];
  const primaryMeta = fsMeta[0];
  pushStringCheck(
    'branch-id',
    'Branch Identity',
    'Branch ID',
    metrics.branch.branch_id,
    readString(primaryBranch, 'branch_id'),
    'Matches /branches document branch_id.'
  );
  pushStringCheck(
    'branch-name',
    'Branch Identity',
    'Branch Name',
    metrics.branch.branch_name,
    readString(primaryBranch, 'branch_name'),
    'Matches /branches document branch_name.'
  );
  pushStringCheck(
    'branch-ifsc',
    'Branch Identity',
    'Branch IFSC Code',
    metrics.branch.ifsc_code,
    readString(primaryBranch, 'ifsc_code'),
    'Matches /branches document ifsc_code.'
  );
  if (metadata) {
    pushStringCheck(
      'meta-version',
      'Branch Identity',
      'Dataset Version',
      metadata.version,
      readString(primaryMeta, 'version'),
      'Matches /dataset_metadata version.'
    );
    pushNumericCheck(
      'meta-seed',
      'Branch Identity',
      'Deterministic Seed',
      metadata.seed,
      readNumber(primaryMeta, 'seed'),
      { missing: !primaryMeta }
    );
  }

  // 2. Collection Counts
  for (const cs of collectionSummaries) {
    pushNumericCheck(
      `count-${cs.collection}`,
      'Collection Counts',
      `/${cs.collection} Document Count`,
      cs.dashboardCount,
      cs.firestoreCount,
      {
        missing: cs.dashboardCount > 0 && cs.firestoreCount === 0,
        detailOverride:
          cs.firestoreCount === cs.dashboardCount
            ? `Exact match: ${cs.firestoreCount.toLocaleString()} documents in /${cs.collection}.`
            : cs.firestoreCount === 0 && cs.dashboardCount > 0
            ? `Collection /${cs.collection} is empty in Firestore (0 docs) while Dashboard uses ${cs.dashboardCount.toLocaleString()} records.`
            : `Firestore /${cs.collection} has ${cs.firestoreCount.toLocaleString()} docs vs Dashboard ${cs.dashboardCount.toLocaleString()} records.`,
      }
    );
  }

  // 3. Dashboard KPI Cards
  const fsTotalTxValue = fsTransactions.reduce((s, t) => s + readNumber(t, 'amount'), 0);
  const fsSuspiciousTxs = fsTransactions.filter((t) => Boolean(t.is_suspicious));
  const fsSuspiciousTxValue = fsSuspiciousTxs.reduce((s, t) => s + readNumber(t, 'amount'), 0);
  const fsAccountsRequiringInv = fsAccounts.filter((a) => readNumber(a, 'risk_score') >= 60).length;
  const fsHighRiskMerchants = fsMerchants.filter((m) => readNumber(m, 'risk_score') >= 60).length;
  const fsActiveCases = fsCases.filter(
    (c) => c.status !== 'Closed' && c.status !== 'Resolved'
  ).length;
  const dashOpenAlerts = alerts.filter((a) => a.status === 'OPEN').length;
  const fsOpenAlerts = fsAlerts.filter((a) => a.status === 'OPEN').length;

  pushNumericCheck('kpi-total-accounts', 'Dashboard KPIs', 'Total Branch Accounts', metrics.totalAccounts, fsAccounts.length, { missing: fsAccounts.length === 0 });
  pushNumericCheck('kpi-total-tx', 'Dashboard KPIs', 'Total Transactions Analysed', metrics.totalTransactionsAnalysed, fsTransactions.length, { missing: fsTransactions.length === 0 });
  pushNumericCheck('kpi-total-volume', 'Dashboard KPIs', 'Total Transaction Volume (INR)', metrics.totalTransactionValue, fsTotalTxValue, { isCurrency: true, missing: fsTransactions.length === 0 });
  pushNumericCheck('kpi-susp-tx-count', 'Dashboard KPIs', 'Suspicious Transactions Flagged', metrics.suspiciousTransactionCount, fsSuspiciousTxs.length, { missing: fsTransactions.length === 0 });
  pushNumericCheck('kpi-susp-tx-val', 'Dashboard KPIs', 'Suspicious Transaction Volume (INR)', metrics.suspiciousTransactionValue, fsSuspiciousTxValue, { isCurrency: true, missing: fsTransactions.length === 0 });
  pushNumericCheck('kpi-risk-accounts', 'Dashboard KPIs', 'Accounts Requiring Investigation (Risk ≥ 60)', metrics.accountsRequiringInvestigation, fsAccountsRequiringInv, { missing: fsAccounts.length === 0 });
  pushNumericCheck('kpi-risk-merchants', 'Dashboard KPIs', 'High-Risk Merchants (Risk ≥ 60)', metrics.highRiskMerchantCount, fsHighRiskMerchants, { missing: fsMerchants.length === 0 });
  pushNumericCheck('kpi-active-cases', 'Dashboard KPIs', 'Active Investigation Cases', metrics.activeInvestigationCount, fsActiveCases, { missing: cases.length > 0 && fsCases.length === 0 });
  pushNumericCheck('kpi-open-alerts', 'Dashboard KPIs', 'Open Fraud Alerts', dashOpenAlerts, fsOpenAlerts, { missing: alerts.length > 0 && fsAlerts.length === 0 });

  // 4. Alert Severity Breakdown
  const severities: RiskLevel[] = ['Critical', 'High', 'Medium', 'Low'];
  for (const sev of severities) {
    const dashSev = metrics.alertCountBySeverity[sev] ?? 0;
    const fsSev = fsAlerts.filter((a) => a.severity === sev).length;
    pushNumericCheck(`sev-${sev}`, 'Alert Severities', `${sev} Severity Alerts`, dashSev, fsSev, {
      missing: alerts.length > 0 && fsAlerts.length === 0,
    });
  }

  // 5. Account Type Distribution
  const typeKeyMap: Array<{ key: string; labelPrefix: string }> = [
    { key: 'savings', labelPrefix: 'Savings' },
    { key: 'salary', labelPrefix: 'Salary' },
    { key: 'current', labelPrefix: 'Current' },
    { key: 'merchant_settlement', labelPrefix: 'Merchant Settlement' },
  ];
  for (const { key, labelPrefix } of typeKeyMap) {
    const dashRow = metrics.accountTypeDistribution.find((r) =>
      r.type.toLowerCase().startsWith(labelPrefix.toLowerCase())
    );
    if (!dashRow) continue;
    const fsMatching = fsAccounts.filter((a) => a.account_type === key);
    const fsSusp = fsMatching.filter((a) => readNumber(a, 'risk_score') >= 60).length;
    pushNumericCheck(`acctype-${key}`, 'Account Types', `${labelPrefix} Accounts Count`, dashRow.count, fsMatching.length, { missing: fsAccounts.length === 0 });
    pushNumericCheck(`acctype-susp-${key}`, 'Account Types', `${labelPrefix} High-Risk Accounts`, dashRow.suspiciousCount, fsSusp, { missing: fsAccounts.length === 0 });
  }

  // 6. Channel Distribution
  const channels: TransactionChannel[] = ['UPI', 'IMPS', 'NEFT', 'POS', 'ATM', 'Internet banking'];
  for (const ch of channels) {
    const dashCh = metrics.channelDistribution.find((c) => c.channel === ch);
    if (!dashCh) continue;
    const fsChTxs = fsTransactions.filter((t) => t.channel === ch);
    const fsChVol = fsChTxs.reduce((s, t) => s + readNumber(t, 'amount'), 0);
    pushNumericCheck(`chan-count-${ch}`, 'Channel Breakdown', `${ch} Transaction Count`, dashCh.totalCount, fsChTxs.length, { missing: fsTransactions.length === 0 });
    pushNumericCheck(`chan-vol-${ch}`, 'Channel Breakdown', `${ch} Channel Volume (INR)`, dashCh.totalVolume, fsChVol, { isCurrency: true, missing: fsTransactions.length === 0 });
  }

  // 7. Risk Distribution Buckets
  const bucketDefs = [
    { label: 'Low (0–34)', min: 0, max: 34 },
    { label: 'Medium (35–59)', min: 35, max: 59 },
    { label: 'High (60–79)', min: 60, max: 79 },
    { label: 'Critical (80–100)', min: 80, max: 100 },
  ];
  for (const b of bucketDefs) {
    const dashB = metrics.riskDistribution.find((r) => r.bucket === b.label);
    if (!dashB) continue;
    const inRange = (doc: FirestoreJsonRecord) => {
      const score = readNumber(doc, 'risk_score');
      return score >= b.min && score <= b.max;
    };
    pushNumericCheck(`risk-acc-${b.min}`, 'Risk Distribution', `Accounts in ${b.label}`, dashB.accounts, fsAccounts.filter(inRange).length, { missing: fsAccounts.length === 0 });
    pushNumericCheck(`risk-tx-${b.min}`, 'Risk Distribution', `Transactions in ${b.label}`, dashB.transactions, fsTransactions.filter(inRange).length, { missing: fsTransactions.length === 0 });
    pushNumericCheck(`risk-mer-${b.min}`, 'Risk Distribution', `Merchants in ${b.label}`, dashB.merchants, fsMerchants.filter(inRange).length, { missing: fsMerchants.length === 0 });
  }

  // 8. Volume Timeline Parity
  const fsDateMap = new Map<string, { normalCount: number; suspiciousCount: number; volume: number }>();
  for (const tx of fsTransactions) {
    const dk = String(tx.timestamp || '').slice(0, 10);
    if (!dk) continue;
    const cur = fsDateMap.get(dk) ?? { normalCount: 0, suspiciousCount: 0, volume: 0 };
    if (tx.is_suspicious) cur.suspiciousCount += 1;
    else cur.normalCount += 1;
    cur.volume += readNumber(tx, 'amount');
    fsDateMap.set(dk, cur);
  }
  const dashTimelineTxTotal = metrics.volumeOverTime.reduce(
    (s, d) => s + d.normalCount + d.suspiciousCount,
    0
  );
  const fsTimelineTxTotal = Array.from(fsDateMap.values()).reduce(
    (s, d) => s + d.normalCount + d.suspiciousCount,
    0
  );
  pushNumericCheck('timeline-days', 'Volume Timeline', 'Timeline Active Calendar Days', metrics.volumeOverTime.length, fsDateMap.size, { missing: fsTransactions.length === 0 });
  pushNumericCheck('timeline-tx-sum', 'Volume Timeline', 'Timeline Summed Daily Transactions', dashTimelineTxTotal, fsTimelineTxTotal, { missing: fsTransactions.length === 0 });

  // 9. Record-by-Record Fraud Alerts Parity
  const fsAlertMap = new Map(fsAlerts.map((a) => [readString(a, 'alert_id'), a]));
  let matchedAlerts = 0;
  const alertDiffDetails: string[] = [];
  for (const al of alerts) {
    const fsAl = fsAlertMap.get(al.alert_id);
    if (!fsAl) {
      alertDiffDetails.push(`${al.alert_id} missing in Firestore`);
      continue;
    }
    const same =
      readNumber(fsAl, 'risk_score') === Number(al.risk_score) &&
      fsAl.severity === al.severity &&
      fsAl.status === al.status &&
      fsAl.primary_account_id === al.primary_account_id;
    if (same) matchedAlerts += 1;
    else {
      alertDiffDetails.push(
        `${al.alert_id} differs (Dash: ${al.status}/${al.risk_score} vs FS: ${String(fsAl.status)}/${readNumber(fsAl, 'risk_score')})`
      );
    }
  }
  pushNumericCheck(
    'parity-alerts',
    'Alerts Parity',
    'Exact Record Match: Fraud Alerts (ID, Risk, Severity, Status)',
    alerts.length,
    matchedAlerts,
    {
      missing: alerts.length > 0 && fsAlerts.length === 0,
      detailOverride:
        matchedAlerts === alerts.length
          ? `All ${alerts.length} dashboard fraud alerts match /fraud_alerts in Firestore field-for-field.`
          : alertDiffDetails.slice(0, 3).join('; '),
    }
  );

  // 10. Record-by-Record Top Suspicious Accounts Parity
  const fsAccountMap = new Map(fsAccounts.map((a) => [readString(a, 'account_id'), a]));
  let matchedTopAccounts = 0;
  const accDiffDetails: string[] = [];
  for (const acc of metrics.topSuspiciousAccounts) {
    const fsAcc = fsAccountMap.get(acc.account_id);
    if (!fsAcc) {
      accDiffDetails.push(`${acc.account_id} missing`);
      continue;
    }
    const same =
      readNumber(fsAcc, 'risk_score') === Number(acc.risk_score) &&
      fsAcc.risk_level === acc.risk_level &&
      fsAcc.status === acc.status &&
      Math.abs(readNumber(fsAcc, 'current_balance') - Number(acc.current_balance)) < 1;
    if (same) matchedTopAccounts += 1;
    else {
      accDiffDetails.push(
        `${acc.account_id} differs (Dash: risk ${acc.risk_score}/${acc.status} vs FS: ${readNumber(fsAcc, 'risk_score')}/${String(fsAcc.status)})`
      );
    }
  }
  pushNumericCheck(
    'parity-top-accounts',
    'Accounts Parity',
    'Exact Record Match: Top Suspicious Accounts (Risk, Level, Balance, Status)',
    metrics.topSuspiciousAccounts.length,
    matchedTopAccounts,
    {
      missing: fsAccounts.length === 0,
      detailOverride:
        matchedTopAccounts === metrics.topSuspiciousAccounts.length
          ? `All ${metrics.topSuspiciousAccounts.length} top suspicious accounts match /accounts in Firestore exactly.`
          : accDiffDetails.slice(0, 3).join('; '),
    }
  );

  // 11. Record-by-Record Merchants Parity
  const fsMerchantMap = new Map(fsMerchants.map((m) => [readString(m, 'merchant_id'), m]));
  let matchedMerchants = 0;
  const merDiffDetails: string[] = [];
  const dashMerchantsToVerify = merchants.length > 0 ? merchants : metrics.topSuspiciousMerchants;
  for (const mer of dashMerchantsToVerify) {
    const fsMer = fsMerchantMap.get(mer.merchant_id);
    if (!fsMer) {
      merDiffDetails.push(`${mer.merchant_id} missing`);
      continue;
    }
    const same =
      readNumber(fsMer, 'risk_score') === Number(mer.risk_score) &&
      fsMer.risk_level === mer.risk_level &&
      Math.abs(readNumber(fsMer, 'total_volume') - Number(mer.total_volume)) < 1 &&
      readNumber(fsMer, 'transaction_count') === Number(mer.transaction_count);
    if (same) matchedMerchants += 1;
    else merDiffDetails.push(`${mer.merchant_id} risk/volume mismatch`);
  }
  pushNumericCheck(
    'parity-merchants',
    'Merchants Parity',
    'Exact Record Match: All Branch Merchants (Risk, Volume, Tx Count)',
    dashMerchantsToVerify.length,
    matchedMerchants,
    {
      missing: fsMerchants.length === 0,
      detailOverride:
        matchedMerchants === dashMerchantsToVerify.length
          ? `All ${dashMerchantsToVerify.length} branch merchants match /merchants in Firestore exactly.`
          : merDiffDetails.slice(0, 3).join('; '),
    }
  );

  // 12. Record-by-Record Investigation Cases Parity
  const fsCaseMap = new Map(fsCases.map((c) => [readString(c, 'case_id'), c]));
  let matchedCases = 0;
  const caseDiffDetails: string[] = [];
  for (const c of cases) {
    const fsC = fsCaseMap.get(c.case_id);
    if (!fsC) {
      caseDiffDetails.push(`${c.case_id} missing`);
      continue;
    }
    const same =
      fsC.status === c.status &&
      fsC.priority === c.priority &&
      fsC.primary_account_id === c.primary_account_id;
    if (same) matchedCases += 1;
    else caseDiffDetails.push(`${c.case_id} differs (Dash: ${c.status} vs FS: ${String(fsC.status)})`);
  }
  pushNumericCheck(
    'parity-cases',
    'Cases Parity',
    'Exact Record Match: Investigation Cases (Status, Priority, Account)',
    cases.length,
    matchedCases,
    {
      missing: cases.length > 0 && fsCases.length === 0,
      detailOverride:
        matchedCases === cases.length
          ? `All ${cases.length} investigation cases match /investigations in Firestore exactly.`
          : caseDiffDetails.slice(0, 3).join('; '),
    }
  );

  const passedChecks = checks.filter((c) => c.status === 'MATCH').length;
  const mismatchedChecks = checks.filter((c) => c.status === 'MISMATCH').length;
  const missingChecks = checks.filter((c) => c.status === 'MISSING_IN_FIREBASE').length;
  const totalChecks = checks.length;
  const passRatePct = totalChecks > 0 ? Math.round((passedChecks / totalChecks) * 100) : 0;

  const overallStatus: FirebaseVerificationReport['summary']['overallStatus'] = firestoreIsEmpty
    ? 'FIREBASE_EMPTY'
    : mismatchedChecks === 0 && missingChecks === 0
    ? 'VERIFIED'
    : 'DISCREPANCY_FOUND';

  return {
    auditedAt: new Date().toISOString(),
    durationMs: Math.round(performance.now() - startedAt),
    projectId: firebaseConfig.projectId,
    databaseId: firebaseConfig.firestoreDatabaseId,
    ownerUid: uid,
    ownerEmail: user.email || uid,
    firestoreTotalDocuments,
    firestoreIsEmpty,
    collectionSummaries,
    checks,
    summary: {
      totalChecks,
      passedChecks,
      mismatchedChecks,
      missingChecks,
      passRatePct,
      overallStatus,
    },
    rawCollections,
  };
}
