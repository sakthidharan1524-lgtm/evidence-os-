import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  CloudUpload,
  Code2,
  Database,
  ExternalLink,
  FileSearch,
  Lock,
  LogIn,
  RefreshCw,
  Search,
  ShieldAlert,
  ShieldCheck,
  Table2,
  X,
  XCircle,
} from 'lucide-react';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  AuditSectionName,
  FIRESTORE_BRANCH_COLLECTIONS,
  FirebaseVerificationReport,
  FirestoreBranchCollectionName,
  FirestoreDocRecord,
  getFirebaseConnectionSummary,
  runDashboardVsFirestoreAudit,
  SeedingProgressStep,
  syncFullBranchDatasetToFirestore,
} from '../../services/firestoreBranchService';

const PAGE_SIZE = 50;

const AUDIT_SECTIONS: Array<'ALL' | AuditSectionName> = [
  'ALL',
  'Branch Identity',
  'Collection Counts',
  'Dashboard KPIs',
  'Alert Severities',
  'Account Types',
  'Channel Breakdown',
  'Risk Distribution',
  'Volume Timeline',
  'Alerts Parity',
  'Accounts Parity',
  'Merchants Parity',
  'Cases Parity',
];

function getSummaryColumns(
  collectionName: FirestoreBranchCollectionName
): Array<{ key: string; label: string; align?: 'right' }> {
  switch (collectionName) {
    case 'accounts':
      return [
        { key: 'account_id', label: 'Account ID' },
        { key: 'customer_name', label: 'Customer Name' },
        { key: 'account_type', label: 'Type' },
        { key: 'current_balance', label: 'Balance (₹)', align: 'right' },
        { key: 'risk_score', label: 'Risk', align: 'right' },
        { key: 'risk_level', label: 'Level' },
        { key: 'status', label: 'Status' },
      ];
    case 'transactions':
      return [
        { key: 'transaction_id', label: 'Tx ID' },
        { key: 'sender_account_id', label: 'Sender' },
        { key: 'receiver_account_id', label: 'Receiver' },
        { key: 'amount', label: 'Amount (₹)', align: 'right' },
        { key: 'channel', label: 'Channel' },
        { key: 'risk_score', label: 'Risk', align: 'right' },
        { key: 'is_suspicious', label: 'Suspicious' },
        { key: 'status', label: 'Status' },
      ];
    case 'merchants':
      return [
        { key: 'merchant_id', label: 'Merchant ID' },
        { key: 'merchant_name', label: 'Merchant Name' },
        { key: 'category', label: 'Category' },
        { key: 'total_volume', label: 'Volume (₹)', align: 'right' },
        { key: 'transaction_count', label: 'Txns', align: 'right' },
        { key: 'risk_score', label: 'Risk', align: 'right' },
        { key: 'risk_level', label: 'Level' },
      ];
    case 'fraud_alerts':
      return [
        { key: 'alert_id', label: 'Alert ID' },
        { key: 'title', label: 'Alert Title' },
        { key: 'primary_account_id', label: 'Primary Account' },
        { key: 'risk_score', label: 'Risk', align: 'right' },
        { key: 'severity', label: 'Severity' },
        { key: 'status', label: 'Status' },
      ];
    case 'devices':
      return [
        { key: 'device_id', label: 'Device ID' },
        { key: 'device_type', label: 'Type' },
        { key: 'os_version', label: 'OS' },
        { key: 'primary_location', label: 'Location' },
        { key: 'linked_account_count', label: 'Linked Accs', align: 'right' },
        { key: 'risk_score', label: 'Risk', align: 'right' },
      ];
    case 'beneficiaries':
      return [
        { key: 'beneficiary_id', label: 'Beneficiary ID' },
        { key: 'beneficiary_name', label: 'Name' },
        { key: 'bank_name', label: 'Bank' },
        { key: 'city', label: 'City' },
        { key: 'linked_account_count', label: 'Linked Accs', align: 'right' },
        { key: 'risk_score', label: 'Risk', align: 'right' },
      ];
    case 'investigations':
      return [
        { key: 'case_id', label: 'Case ID' },
        { key: 'title', label: 'Title' },
        { key: 'primary_account_id', label: 'Account' },
        { key: 'priority', label: 'Priority' },
        { key: 'status', label: 'Status' },
        { key: 'assigned_investigator', label: 'Investigator' },
      ];
    case 'investigation_notes':
      return [
        { key: 'note_id', label: 'Note ID' },
        { key: 'case_id', label: 'Case ID' },
        { key: 'author', label: 'Author' },
        { key: 'note_text', label: 'Note' },
      ];
    case 'branches':
      return [
        { key: 'branch_id', label: 'Branch ID' },
        { key: 'branch_name', label: 'Branch Name' },
        { key: 'ifsc_code', label: 'IFSC' },
        { key: 'total_accounts', label: 'Accounts', align: 'right' },
        { key: 'total_transactions', label: 'Transactions', align: 'right' },
        { key: 'total_merchants', label: 'Merchants', align: 'right' },
      ];
    case 'dataset_metadata':
      return [
        { key: 'dataset_id', label: 'Dataset ID' },
        { key: 'version', label: 'Version' },
        { key: 'seed', label: 'Seed', align: 'right' },
        { key: 'account_count', label: 'Accounts', align: 'right' },
        { key: 'transaction_count', label: 'Transactions', align: 'right' },
        { key: 'alert_count', label: 'Alerts', align: 'right' },
      ];
    case 'simulation_runs':
      return [
        { key: 'run_id', label: 'Run ID' },
        { key: 'scenario_type', label: 'Scenario' },
        { key: 'injected_transaction_count', label: 'Injected Tx', align: 'right' },
        { key: 'detected_alert_count', label: 'Detected Alerts', align: 'right' },
        { key: 'max_risk_score', label: 'Max Risk', align: 'right' },
      ];
  }
}

function formatCellValue(key: string, val: any): string {
  if (val === undefined || val === null || val === '') return '—';
  if (typeof val === 'boolean') return val ? 'YES' : 'NO';
  if (
    typeof val === 'number' &&
    (key === 'amount' || key === 'current_balance' || key === 'total_volume')
  ) {
    return `₹${Math.round(val).toLocaleString('en-IN')}`;
  }
  if (typeof val === 'number') {
    return val.toLocaleString('en-IN');
  }
  const s = String(val);
  return s.length > 70 ? `${s.slice(0, 67)}...` : s;
}

export function BranchFirebaseDatasetPage() {
  const { metrics, alerts, cases, merchants, metadata, refreshBranchOverview } =
    useBranchIntelligence();
  const { user, authLoading, loginWithGoogle } = useWorkspace();

  const fbInfo = getFirebaseConnectionSummary();

  const [activeTab, setActiveTab] = useState<'verification' | 'explorer'>('verification');
  const [report, setReport] = useState<FirebaseVerificationReport | null>(null);
  const [auditing, setAuditing] = useState<boolean>(false);
  const [auditProgressText, setAuditProgressText] = useState<string | null>(null);
  const [auditError, setAuditError] = useState<string | null>(null);

  const [syncing, setSyncing] = useState<boolean>(false);
  const [syncProgress, setSyncProgress] = useState<SeedingProgressStep | null>(null);
  const [syncMessage, setSyncMessage] = useState<string | null>(null);

  // Verification filter state
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'ISSUES' | 'MATCH'>('ALL');
  const [sectionFilter, setSectionFilter] = useState<'ALL' | AuditSectionName>('ALL');

  // Explorer state
  const [selectedCollection, setSelectedCollection] =
    useState<FirestoreBranchCollectionName>('accounts');
  const [docSearch, setDocSearch] = useState<string>('');
  const [onlyFlagged, setOnlyFlagged] = useState<boolean>(false);
  const [pageIndex, setPageIndex] = useState<number>(0);
  const [inspectedDoc, setInspectedDoc] = useState<FirestoreDocRecord | null>(null);

  const runLiveAudit = useCallback(async () => {
    if (!user || !metrics) return;
    setAuditing(true);
    setAuditError(null);
    setAuditProgressText('Connecting to Cloud Firestore...');
    try {
      const result = await runDashboardVsFirestoreAudit({
        metrics,
        alerts,
        cases,
        merchants,
        metadata,
        onProgress: (txt) => setAuditProgressText(txt),
      });
      setReport(result);
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuditError(msg);
    } finally {
      setAuditing(false);
      setAuditProgressText(null);
    }
  }, [user, metrics, alerts, cases, merchants, metadata]);

  // Automatically audit once signed in and metrics are ready
  useEffect(() => {
    if (user && metrics && !report && !auditing && !auditError) {
      runLiveAudit();
    }
  }, [user, metrics, report, auditing, auditError, runLiveAudit]);

  const handleSyncToFirebase = async () => {
    if (!user) return;
    setSyncing(true);
    setAuditError(null);
    setSyncMessage(null);
    try {
      const res = await syncFullBranchDatasetToFirestore({
        onProgress: (p) => setSyncProgress(p),
      });
      setSyncMessage(
        `Successfully synchronized ${res.totalWritten.toLocaleString()} live documents to Cloud Firestore (${fbInfo.firestoreDatabaseId}). Re-running live verification audit...`
      );
      await refreshBranchOverview();
      // Wait briefly so latest overview state is reflected, then re-audit live Firestore
      if (metrics) {
        const fresh = await runDashboardVsFirestoreAudit({
          metrics,
          alerts,
          cases,
          merchants,
          metadata,
          onProgress: (txt) => setAuditProgressText(txt),
        });
        setReport(fresh);
      }
    } catch (err) {
      const msg = err instanceof Error ? err.message : String(err);
      setAuditError(msg);
    } finally {
      setSyncing(false);
      setAuditProgressText(null);
      setTimeout(() => setSyncProgress(null), 1800);
    }
  };

  // Filtered audit checks
  const filteredChecks = useMemo(() => {
    if (!report) return [];
    return report.checks.filter((chk) => {
      if (sectionFilter !== 'ALL' && chk.section !== sectionFilter) return false;
      if (statusFilter === 'ISSUES' && chk.status === 'MATCH') return false;
      if (statusFilter === 'MATCH' && chk.status !== 'MATCH') return false;
      return true;
    });
  }, [report, statusFilter, sectionFilter]);

  // Filtered Firestore documents in Explorer tab
  const collectionDocs = useMemo(() => {
    if (!report) return [];
    const list = report.rawCollections[selectedCollection] ?? [];
    const q = docSearch.trim().toLowerCase();
    return list.filter((item) => {
      if (onlyFlagged) {
        if (selectedCollection === 'transactions' && !item.data.is_suspicious) return false;
        if (
          (selectedCollection === 'accounts' || selectedCollection === 'merchants') &&
          Number(item.data.risk_score ?? 0) < 60
        ) {
          return false;
        }
        if (selectedCollection === 'fraud_alerts' && item.data.status !== 'OPEN') return false;
      }
      if (!q) return true;
      return (
        item.id.toLowerCase().includes(q) ||
        JSON.stringify(item.data).toLowerCase().includes(q)
      );
    });
  }, [report, selectedCollection, docSearch, onlyFlagged]);

  const totalPages = Math.max(1, Math.ceil(collectionDocs.length / PAGE_SIZE));
  const safePage = Math.min(pageIndex, totalPages - 1);
  const pagedDocs = collectionDocs.slice(safePage * PAGE_SIZE, (safePage + 1) * PAGE_SIZE);
  const columns = getSummaryColumns(selectedCollection);

  const isQuotaError =
    auditError &&
    (auditError.toLowerCase().includes('quota exceeded') ||
      auditError.toLowerCase().includes('free daily read units'));

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Top Header */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2 text-[11px] font-mono">
            <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-700 text-emerald-400 font-bold">
              LIVE CLOUD FIRESTORE INSPECTOR &amp; PARITY AUDIT
            </span>
            <span className="text-slate-400">
              Project: <strong className="text-slate-200">{fbInfo.projectId}</strong>
            </span>
            <span className="text-slate-500">•</span>
            <span className="text-slate-400">
              DB: <strong className="text-emerald-400">{fbInfo.firestoreDatabaseId}</strong>
            </span>
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2">
            <Database className="w-5 h-5 text-emerald-400" />
            <span>Firebase Dataset Explorer &amp; Dashboard Verification</span>
          </h2>
          <p className="text-xs text-slate-400 max-w-3xl">
            Directly reads your live Cloud Firestore collections and verifies every single dashboard
            KPI, chart distribution, alert, suspicious account, merchant, and case against the
            actual records persisted in Firebase.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          {user ? (
            <>
              <button
                type="button"
                disabled={auditing || syncing || !metrics}
                onClick={runLiveAudit}
                className="h-9 px-3.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${auditing ? 'animate-spin' : ''}`} />
                <span>{auditing ? 'Verifying Live...' : 'Verify Dashboard vs. Firebase'}</span>
              </button>

              <button
                type="button"
                disabled={syncing || auditing || !user.emailVerified}
                onClick={handleSyncToFirebase}
                className="h-9 px-3.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 disabled:opacity-50 text-emerald-300 text-xs font-semibold inline-flex items-center gap-1.5 transition-colors cursor-pointer"
                title="Write the complete active branch dataset (all 11 collections including all 5,000 transactions) into your Cloud Firestore database"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>{syncing ? 'Syncing to Firestore...' : 'Sync Full Dataset to Firebase'}</span>
              </button>
            </>
          ) : (
            <button
              type="button"
              disabled={authLoading}
              onClick={loginWithGoogle}
              className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
            >
              <LogIn className="w-4 h-4" />
              <span>{authLoading ? 'Signing in...' : 'Sign in with Google to Read Firebase'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Live Progress Bars */}
      {syncProgress && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-emerald-300 font-semibold">{syncProgress.phase}</span>
            <span className="text-emerald-400">{syncProgress.percent}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-200"
              style={{ width: `${syncProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {auditProgressText && (
        <div className="px-4 py-3 rounded-xl bg-slate-900 border border-slate-700 flex items-center gap-3 text-xs font-mono text-emerald-300">
          <div className="w-4 h-4 border-2 border-emerald-400 border-t-transparent rounded-full animate-spin shrink-0" />
          <span>{auditProgressText}</span>
        </div>
      )}

      {syncMessage && (
        <div className="px-4 py-3 rounded-xl bg-emerald-950/50 border border-emerald-800 text-xs text-emerald-200 flex items-center justify-between gap-3">
          <span className="flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
            <span>{syncMessage}</span>
          </span>
          <button
            type="button"
            onClick={() => setSyncMessage(null)}
            className="text-slate-400 hover:text-white font-mono"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Error / Quota Banner */}
      {auditError && (
        <div className="p-4 rounded-xl bg-red-950/40 border border-red-800 text-xs text-red-200 space-y-2">
          <div className="flex items-center gap-2 font-bold text-red-300">
            <ShieldAlert className="w-4 h-4 shrink-0" />
            <span>Cloud Firestore Read/Write Notice</span>
          </div>
          <p className="font-mono text-[11px] break-all text-red-200/90">{auditError}</p>
          {isQuotaError && (
            <p className="text-slate-200">
              Firestore free-tier daily quota was reached and resets tomorrow. You can inspect quota
              or upgrade your database in the{' '}
              <a
                href={`https://console.firebase.google.com/project/${fbInfo.projectId}/firestore/databases/${fbInfo.firestoreDatabaseId}/data?openUpgradeDialog=true`}
                target="_blank"
                rel="noreferrer"
                className="text-emerald-400 underline inline-flex items-center gap-1"
              >
                Firebase Console <ExternalLink className="w-3 h-3" />
              </a>
              .
            </p>
          )}
        </div>
      )}

      {/* Unauthenticated Gate */}
      {!user ? (
        <div className="p-8 rounded-xl bg-[#0F172A] border border-slate-800 text-center max-w-2xl mx-auto space-y-4">
          <div className="w-12 h-12 rounded-xl bg-emerald-950 border border-emerald-800 flex items-center justify-center mx-auto text-emerald-400">
            <Lock className="w-6 h-6" />
          </div>
          <h3 className="font-display font-bold text-lg text-white">
            Google Sign-In Required for Live Cloud Firestore Verification
          </h3>
          <p className="text-xs text-slate-400 leading-relaxed">
            EvidenceOS enforces strict owner-isolated Firestore Security Rules (
            <code className="font-mono text-emerald-400">
              resource.data.ownerId == request.auth.uid
            </code>
            ). Sign in with your Google account to directly query{' '}
            <code className="font-mono text-slate-200">{fbInfo.firestoreDatabaseId}</code>, browse
            every collection created in Firebase, and run a field-by-field verification audit against
            the dashboard.
          </p>
          <button
            type="button"
            disabled={authLoading}
            onClick={loginWithGoogle}
            className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-2 cursor-pointer"
          >
            <LogIn className="w-4 h-4" />
            <span>{authLoading ? 'Signing in...' : 'Sign in with Google'}</span>
          </button>
        </div>
      ) : (
        <>
          {/* Overall Verification Verdict Banner */}
          {report && (
            <div
              className={`p-4 rounded-xl border flex flex-col md:flex-row md:items-center md:justify-between gap-4 ${
                report.summary.overallStatus === 'VERIFIED'
                  ? 'bg-emerald-950/35 border-emerald-700/80'
                  : report.summary.overallStatus === 'FIREBASE_EMPTY'
                  ? 'bg-amber-950/30 border-amber-700/80'
                  : 'bg-red-950/30 border-red-800/80'
              }`}
            >
              <div className="flex items-start gap-3">
                {report.summary.overallStatus === 'VERIFIED' ? (
                  <ShieldCheck className="w-6 h-6 text-emerald-400 shrink-0 mt-0.5" />
                ) : report.summary.overallStatus === 'FIREBASE_EMPTY' ? (
                  <AlertTriangle className="w-6 h-6 text-amber-400 shrink-0 mt-0.5" />
                ) : (
                  <XCircle className="w-6 h-6 text-red-400 shrink-0 mt-0.5" />
                )}
                <div>
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`font-display font-bold text-sm ${
                        report.summary.overallStatus === 'VERIFIED'
                          ? 'text-emerald-300'
                          : report.summary.overallStatus === 'FIREBASE_EMPTY'
                          ? 'text-amber-300'
                          : 'text-red-300'
                      }`}
                    >
                      {report.summary.overallStatus === 'VERIFIED'
                        ? `100% VERIFIED — Every Dashboard Metric Matches Live Firebase Firestore (${report.summary.passedChecks}/${report.summary.totalChecks} Checks Passed)`
                        : report.summary.overallStatus === 'FIREBASE_EMPTY'
                        ? 'CLOUD FIRESTORE CURRENTLY HAS 0 DOCUMENTS FOR THIS ACCOUNT'
                        : `DISCREPANCIES DETECTED — ${report.summary.mismatchedChecks} Mismatch(es), ${report.summary.missingChecks} Missing in Firebase (${report.summary.passRatePct}% Parity)`}
                    </span>
                  </div>
                  <p className="text-xs text-slate-300 mt-1">
                    {report.summary.overallStatus === 'VERIFIED'
                      ? `Live query read ${report.firestoreTotalDocuments.toLocaleString()} documents directly from Cloud Firestore in ${report.durationMs}ms for ${report.ownerEmail}. Zero fabricated or mismatched metrics.`
                      : report.summary.overallStatus === 'FIREBASE_EMPTY'
                      ? 'The dashboard is currently reading from the active server analytical store, while your Cloud Firestore database has not been synced yet. Click "Sync Full Dataset to Firebase" above to persist all 11 collections into Firestore and verify 100% parity.'
                      : 'Some dashboard figures or record counts differ from what is currently saved in Cloud Firestore (for example, after remediations, corrections, or partial previous syncs). Inspect the exact deltas below or click "Sync Full Dataset to Firebase" to bring Firestore to 100% parity.'}
                  </p>
                </div>
              </div>

              {report.summary.overallStatus !== 'VERIFIED' && user.emailVerified && (
                <button
                  type="button"
                  disabled={syncing}
                  onClick={handleSyncToFirebase}
                  className="h-9 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer"
                >
                  <CloudUpload className="w-3.5 h-3.5" />
                  <span>Sync Full Dataset to Firebase Now</span>
                </button>
              )}
            </div>
          )}

          {/* 5 Summary Metric Cards */}
          {report && (
            <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
              <div className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800">
                <div className="text-[11px] font-mono text-slate-400">LIVE FIRESTORE DOCS</div>
                <div className="text-xl font-bold font-mono text-white mt-1">
                  {report.firestoreTotalDocuments.toLocaleString()}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Across 11 Firestore collections
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800">
                <div className="text-[11px] font-mono text-slate-400">AUDIT CHECKS RUN</div>
                <div className="text-xl font-bold font-mono text-white mt-1">
                  {report.summary.totalChecks}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  KPIs, charts, alerts &amp; entities
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0F172A] border border-emerald-900/60">
                <div className="text-[11px] font-mono text-emerald-400">VERIFIED MATCHES</div>
                <div className="text-xl font-bold font-mono text-emerald-400 mt-1">
                  {report.summary.passedChecks}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Exact 0-delta match with Firebase
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0F172A] border border-red-900/50">
                <div className="text-[11px] font-mono text-red-400">MISMATCHES / MISSING</div>
                <div className="text-xl font-bold font-mono text-red-400 mt-1">
                  {report.summary.mismatchedChecks + report.summary.missingChecks}
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  {report.summary.mismatchedChecks} mismatch · {report.summary.missingChecks}{' '}
                  missing
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800">
                <div className="text-[11px] font-mono text-slate-400">PARITY SCORE</div>
                <div
                  className={`text-xl font-bold font-mono mt-1 ${
                    report.summary.passRatePct === 100
                      ? 'text-emerald-400'
                      : report.summary.passRatePct >= 50
                      ? 'text-amber-400'
                      : 'text-red-400'
                  }`}
                >
                  {report.summary.passRatePct}%
                </div>
                <div className="text-[10px] text-slate-400 mt-0.5">
                  Audited {report.auditedAt.slice(11, 19)} UTC
                </div>
              </div>
            </div>
          )}

          {/* Mode Tabs */}
          <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
            <div className="inline-flex items-center p-1 rounded-xl bg-[#0F172A] border border-slate-800">
              <button
                type="button"
                onClick={() => setActiveTab('verification')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  activeTab === 'verification'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <ShieldCheck className="w-4 h-4" />
                <span>
                  Dashboard vs. Firebase Verification ({report?.summary.totalChecks ?? 0} Checks)
                </span>
              </button>
              <button
                type="button"
                onClick={() => setActiveTab('explorer')}
                className={`px-4 py-2 rounded-lg text-xs font-semibold inline-flex items-center gap-2 transition-colors cursor-pointer ${
                  activeTab === 'explorer'
                    ? 'bg-emerald-600 text-white'
                    : 'text-slate-300 hover:text-white'
                }`}
              >
                <Table2 className="w-4 h-4" />
                <span>
                  Live Firebase Dataset Explorer (
                  {report ? report.firestoreTotalDocuments.toLocaleString() : '0'} Docs)
                </span>
              </button>
            </div>

            {report && (
              <div className="text-[11px] font-mono text-slate-400">
                Owner UID: <span className="text-slate-200">{report.ownerUid}</span>
              </div>
            )}
          </div>

          {/* TAB 1: DASHBOARD VS FIREBASE VERIFICATION AUDIT */}
          {activeTab === 'verification' && report && (
            <div className="space-y-4">
              {/* Filter Bar */}
              <div className="p-3.5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                <div className="flex flex-wrap items-center gap-1.5">
                  {(
                    [
                      { id: 'ALL', label: `All Checks (${report.checks.length})` },
                      {
                        id: 'ISSUES',
                        label: `Mismatches & Missing (${
                          report.summary.mismatchedChecks + report.summary.missingChecks
                        })`,
                      },
                      { id: 'MATCH', label: `Verified Matches (${report.summary.passedChecks})` },
                    ] as const
                  ).map((btn) => (
                    <button
                      key={btn.id}
                      type="button"
                      onClick={() => setStatusFilter(btn.id)}
                      className={`px-3 py-1.5 rounded-lg font-semibold transition-colors cursor-pointer ${
                        statusFilter === btn.id
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-700'
                          : 'bg-slate-900 text-slate-400 hover:text-white border border-slate-800'
                      }`}
                    >
                      {btn.label}
                    </button>
                  ))}
                </div>

                <div className="flex items-center gap-2">
                  <span className="text-slate-400 font-mono text-[11px]">Section:</span>
                  <select
                    value={sectionFilter}
                    onChange={(e) => setSectionFilter(e.target.value as 'ALL' | AuditSectionName)}
                    className="h-8 px-2.5 rounded-lg bg-slate-900 border border-slate-700 text-slate-200 text-xs font-mono"
                  >
                    {AUDIT_SECTIONS.map((sec) => (
                      <option key={sec} value={sec}>
                        {sec === 'ALL' ? 'All Dashboard Sections' : sec}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Comparison Table */}
              <div className="rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden">
                <div className="overflow-x-auto">
                  <table className="w-full text-left border-collapse text-xs">
                    <thead>
                      <tr className="bg-[#0A0F1D] border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                        <th className="py-3 px-4">Section</th>
                        <th className="py-3 px-3">Dashboard Metric / Entity</th>
                        <th className="py-3 px-3 text-right">Dashboard Value</th>
                        <th className="py-3 px-3 text-right">Live Firebase Value</th>
                        <th className="py-3 px-3 text-right">Delta</th>
                        <th className="py-3 px-3">Verification Status</th>
                        <th className="py-3 px-4">Audit Evidence</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-800/80">
                      {filteredChecks.length === 0 ? (
                        <tr>
                          <td colSpan={7} className="py-8 text-center text-slate-400">
                            No verification checks match the active filter.
                          </td>
                        </tr>
                      ) : (
                        filteredChecks.map((chk) => (
                          <tr
                            key={chk.id}
                            className="hover:bg-slate-900/60 transition-colors align-top"
                          >
                            <td className="py-2.5 px-4 font-mono text-[11px] text-slate-400 whitespace-nowrap">
                              {chk.section}
                            </td>
                            <td className="py-2.5 px-3 font-medium text-white">{chk.label}</td>
                            <td className="py-2.5 px-3 font-mono text-right text-slate-200 whitespace-nowrap">
                              {chk.dashboardValue}
                            </td>
                            <td className="py-2.5 px-3 font-mono text-right text-emerald-300 whitespace-nowrap">
                              {chk.firestoreValue}
                            </td>
                            <td
                              className={`py-2.5 px-3 font-mono text-right whitespace-nowrap ${
                                chk.status === 'MATCH'
                                  ? 'text-emerald-400'
                                  : chk.status === 'MISSING_IN_FIREBASE'
                                  ? 'text-amber-400'
                                  : 'text-red-400 font-bold'
                              }`}
                            >
                              {chk.delta}
                            </td>
                            <td className="py-2.5 px-3 whitespace-nowrap">
                              {chk.status === 'MATCH' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-emerald-950 border border-emerald-700 text-emerald-300 font-mono text-[10px] font-bold">
                                  <CheckCircle2 className="w-3 h-3" />
                                  VERIFIED MATCH
                                </span>
                              ) : chk.status === 'MISSING_IN_FIREBASE' ? (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-amber-950 border border-amber-700 text-amber-300 font-mono text-[10px] font-bold">
                                  <AlertTriangle className="w-3 h-3" />
                                  NOT IN FIREBASE
                                </span>
                              ) : (
                                <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-red-950 border border-red-700 text-red-300 font-mono text-[10px] font-bold">
                                  <XCircle className="w-3 h-3" />
                                  MISMATCH
                                </span>
                              )}
                            </td>
                            <td className="py-2.5 px-4 text-[11px] text-slate-400 max-w-sm">
                              {chk.detail}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </div>
              </div>
            </div>
          )}

          {/* TAB 2: LIVE FIREBASE DATASET EXPLORER */}
          {activeTab === 'explorer' && report && (
            <div className="space-y-4">
              {/* Collection Selector Grid */}
              <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-6 gap-2.5">
                {report.collectionSummaries.map((cs) => {
                  const isSelected = selectedCollection === cs.collection;
                  return (
                    <button
                      key={cs.collection}
                      type="button"
                      onClick={() => {
                        setSelectedCollection(cs.collection);
                        setPageIndex(0);
                        setDocSearch('');
                        setOnlyFlagged(false);
                        setInspectedDoc(null);
                      }}
                      className={`p-3 rounded-xl border text-left transition-colors cursor-pointer ${
                        isSelected
                          ? 'bg-emerald-950/60 border-emerald-500 text-white'
                          : 'bg-[#0F172A] border-slate-800 hover:border-slate-700 text-slate-300'
                      }`}
                    >
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-mono text-[11px] font-bold text-emerald-400 truncate">
                          /{cs.collection}
                        </span>
                        {cs.match ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
                        ) : (
                          <AlertTriangle className="w-3.5 h-3.5 text-amber-400 shrink-0" />
                        )}
                      </div>
                      <div className="mt-1.5 flex items-baseline justify-between font-mono">
                        <span className="text-base font-bold text-white">
                          {cs.firestoreCount.toLocaleString()}
                        </span>
                        <span className="text-[10px] text-slate-400">
                          dash: {cs.dashboardCount.toLocaleString()}
                        </span>
                      </div>
                    </button>
                  );
                })}

                {/* Locked Ground Truth Card */}
                <div className="p-3 rounded-xl border border-red-900/50 bg-red-950/15 text-left">
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono text-[11px] font-bold text-red-400 truncate">
                      /evaluation_ground_truth
                    </span>
                    <Lock className="w-3.5 h-3.5 text-red-400 shrink-0" />
                  </div>
                  <div className="mt-1.5 text-[10px] font-mono text-red-300">
                    Rule-locked (allow read: false)
                  </div>
                </div>
              </div>

              {/* Explorer Toolbar + Data Table + JSON Inspector */}
              <div className="grid grid-cols-1 xl:grid-cols-12 gap-4 items-start">
                <div
                  className={`${
                    inspectedDoc ? 'xl:col-span-8' : 'xl:col-span-12'
                  } rounded-xl bg-[#0F172A] border border-slate-800 overflow-hidden`}
                >
                  {/* Table Header & Search */}
                  <div className="p-3.5 border-b border-slate-800 flex flex-wrap items-center justify-between gap-3 text-xs">
                    <div>
                      <div className="font-mono font-bold text-emerald-400 text-sm">
                        /{selectedCollection}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        {
                          FIRESTORE_BRANCH_COLLECTIONS.find((c) => c.name === selectedCollection)
                            ?.description
                        }
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center gap-2">
                      {(selectedCollection === 'transactions' ||
                        selectedCollection === 'accounts' ||
                        selectedCollection === 'merchants' ||
                        selectedCollection === 'fraud_alerts') && (
                        <label className="inline-flex items-center gap-1.5 px-2.5 h-8 rounded-lg bg-slate-900 border border-slate-700 text-[11px] text-slate-300 cursor-pointer">
                          <input
                            type="checkbox"
                            checked={onlyFlagged}
                            onChange={(e) => {
                              setOnlyFlagged(e.target.checked);
                              setPageIndex(0);
                            }}
                            className="accent-emerald-500"
                          />
                          <span>
                            {selectedCollection === 'transactions'
                              ? 'Suspicious Only'
                              : selectedCollection === 'fraud_alerts'
                              ? 'OPEN Only'
                              : 'High Risk (≥60) Only'}
                          </span>
                        </label>
                      )}

                      <div className="relative">
                        <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-2.5 pointer-events-none" />
                        <input
                          type="text"
                          value={docSearch}
                          onChange={(e) => {
                            setDocSearch(e.target.value);
                            setPageIndex(0);
                          }}
                          placeholder={`Filter /${selectedCollection} docs...`}
                          className="h-8 pl-8 pr-3 w-56 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-white placeholder:text-slate-500 focus:outline-none focus:border-emerald-500"
                        />
                      </div>
                    </div>
                  </div>

                  {/* Table Body */}
                  {collectionDocs.length === 0 ? (
                    <div className="p-10 text-center space-y-2 text-xs text-slate-400">
                      <FileSearch className="w-7 h-7 text-slate-500 mx-auto" />
                      <div className="font-semibold text-slate-200">
                        No documents found in Cloud Firestore collection /{selectedCollection}
                      </div>
                      <p>
                        {report.rawCollections[selectedCollection].length === 0
                          ? 'This collection is currently empty in Firebase for your account. Click "Sync Full Dataset to Firebase" above to populate it.'
                          : 'No documents match your active search or filter criteria.'}
                      </p>
                    </div>
                  ) : (
                    <>
                      <div className="overflow-x-auto">
                        <table className="w-full text-left border-collapse text-xs">
                          <thead>
                            <tr className="bg-[#0A0F1D] border-b border-slate-800 text-slate-400 font-mono text-[11px]">
                              <th className="py-2.5 px-3">Firestore Doc ID</th>
                              {columns.map((col) => (
                                <th
                                  key={col.key}
                                  className={`py-2.5 px-3 ${
                                    col.align === 'right' ? 'text-right' : ''
                                  }`}
                                >
                                  {col.label}
                                </th>
                              ))}
                              <th className="py-2.5 px-3 text-right">JSON</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-slate-800/80">
                            {pagedDocs.map((docRow) => {
                              const isSelectedRow = inspectedDoc?.id === docRow.id;
                              return (
                                <tr
                                  key={docRow.id}
                                  onClick={() => setInspectedDoc(docRow)}
                                  className={`cursor-pointer transition-colors ${
                                    isSelectedRow
                                      ? 'bg-emerald-950/50'
                                      : 'hover:bg-slate-900/70'
                                  }`}
                                >
                                  <td
                                    className="py-2 px-3 font-mono text-[11px] text-slate-400 max-w-[160px] truncate"
                                    title={docRow.id}
                                  >
                                    {docRow.id}
                                  </td>
                                  {columns.map((col) => {
                                    const rawVal = docRow.data[col.key];
                                    const formatted = formatCellValue(col.key, rawVal);
                                    const isRiskCol =
                                      col.key === 'risk_score' ||
                                      col.key === 'risk_level' ||
                                      col.key === 'severity' ||
                                      col.key === 'is_suspicious';
                                    const highlightDanger =
                                      (col.key === 'is_suspicious' && rawVal === true) ||
                                      (col.key === 'risk_score' && Number(rawVal) >= 60) ||
                                      rawVal === 'Critical' ||
                                      rawVal === 'High';
                                    return (
                                      <td
                                        key={col.key}
                                        className={`py-2 px-3 ${
                                          col.align === 'right' ? 'text-right font-mono' : ''
                                        } ${
                                          isRiskCol && highlightDanger
                                            ? 'text-red-400 font-bold font-mono'
                                            : col.key.endsWith('_id')
                                            ? 'font-mono text-emerald-300'
                                            : 'text-slate-200'
                                        }`}
                                      >
                                        {formatted}
                                      </td>
                                    );
                                  })}
                                  <td className="py-2 px-3 text-right">
                                    <span className="inline-flex items-center gap-1 text-[11px] font-mono text-emerald-400 hover:underline">
                                      <Code2 className="w-3 h-3" />
                                      Inspect
                                    </span>
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </div>

                      {/* Pagination Bar */}
                      <div className="px-4 py-2.5 border-t border-slate-800 bg-[#0A0F1D] flex items-center justify-between text-xs font-mono text-slate-400">
                        <span>
                          Showing {(safePage * PAGE_SIZE + 1).toLocaleString()}–
                          {Math.min((safePage + 1) * PAGE_SIZE, collectionDocs.length).toLocaleString()}{' '}
                          of {collectionDocs.length.toLocaleString()} live Firestore docs
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            disabled={safePage === 0}
                            onClick={() => setPageIndex((p) => Math.max(0, p - 1))}
                            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white cursor-pointer"
                          >
                            <ChevronLeft className="w-3.5 h-3.5" />
                          </button>
                          <span>
                            Page {safePage + 1} / {totalPages}
                          </span>
                          <button
                            type="button"
                            disabled={safePage >= totalPages - 1}
                            onClick={() => setPageIndex((p) => Math.min(totalPages - 1, p + 1))}
                            className="p-1.5 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white cursor-pointer"
                          >
                            <ChevronRight className="w-3.5 h-3.5" />
                          </button>
                        </div>
                      </div>
                    </>
                  )}
                </div>

                {/* Right Raw Firestore Document JSON Inspector */}
                {inspectedDoc && (
                  <div className="xl:col-span-4 rounded-xl bg-[#0F172A] border border-emerald-800/70 overflow-hidden sticky top-4">
                    <div className="px-4 py-3 border-b border-slate-800 bg-[#0A0F1D] flex items-center justify-between gap-2">
                      <div className="min-w-0">
                        <div className="text-[10px] font-mono uppercase text-emerald-400">
                          RAW CLOUD FIRESTORE DOCUMENT
                        </div>
                        <div className="font-mono text-xs font-bold text-white truncate">
                          /{inspectedDoc.collection}/{inspectedDoc.id}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setInspectedDoc(null)}
                        className="p-1 rounded hover:bg-slate-800 text-slate-400 hover:text-white cursor-pointer"
                        aria-label="Close document inspector"
                      >
                        <X className="w-4 h-4" />
                      </button>
                    </div>
                    <pre className="p-4 text-[11px] font-mono text-emerald-200 overflow-auto max-h-[540px] leading-relaxed whitespace-pre-wrap break-all">
                      {JSON.stringify(
                        {
                          _firestoreDocumentPath: `databases/${fbInfo.firestoreDatabaseId}/documents/${inspectedDoc.collection}/${inspectedDoc.id}`,
                          ...inspectedDoc.data,
                        },
                        null,
                        2
                      )}
                    </pre>
                  </div>
                )}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
