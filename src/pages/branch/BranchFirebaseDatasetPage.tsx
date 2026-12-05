import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  CloudUpload,
  Database,
  ExternalLink,
  Lock,
  LogIn,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Table2,
  XCircle,
} from 'lucide-react';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import {
  FirebaseVerificationReport,
  getFirebaseConnectionSummary,
  runDashboardVsFirestoreAudit,
  SeedingProgressStep,
  syncFullBranchDatasetToFirestore,
} from '../../services/firestoreBranchService';
import { FirebaseVerificationTab } from '../../components/branch/firebase/FirebaseVerificationTab';
import { FirebaseExplorerTab } from '../../components/branch/firebase/FirebaseExplorerTab';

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
      setAuditError(err instanceof Error ? err.message : String(err));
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
      setAuditError(err instanceof Error ? err.message : String(err));
    } finally {
      setSyncing(false);
      setAuditProgressText(null);
      setTimeout(() => setSyncProgress(null), 1800);
    }
  };

  const isQuotaError =
    Boolean(auditError) &&
    (auditError!.toLowerCase().includes('quota exceeded') ||
      auditError!.toLowerCase().includes('free daily read units'));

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
                title="Deletes all previous Firestore documents across all 11 collections and writes the fresh 425-transaction dataset"
              >
                <CloudUpload className="w-3.5 h-3.5" />
                <span>
                  {syncing
                    ? 'Wiping Old & Syncing Fresh...'
                    : 'Wipe Old & Sync Fresh 425-Tx Dataset'}
                </span>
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
                      ? 'The dashboard is running on the fresh 425-transaction bank dataset, while your Cloud Firestore database is currently empty. Click "Wipe Old & Sync Fresh 425-Tx Dataset" to persist all 11 collections and verify 100% parity.'
                      : 'Cloud Firestore still contains previous dataset records (such as the old 5,000-transaction ledger) or un-synced changes. Click "Wipe Old & Sync Fresh 425-Tx Dataset Now" to remove all old Firebase documents and replace them with the fresh 425-transaction dataset.'}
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
                  <span>Wipe Old &amp; Sync Fresh 425-Tx Dataset Now</span>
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

          {/* Active Tab Content */}
          {activeTab === 'verification' && report && <FirebaseVerificationTab report={report} />}

          {activeTab === 'explorer' && report && (
            <FirebaseExplorerTab
              report={report}
              firestoreDatabaseId={fbInfo.firestoreDatabaseId}
            />
          )}
        </>
      )}
    </div>
  );
}
