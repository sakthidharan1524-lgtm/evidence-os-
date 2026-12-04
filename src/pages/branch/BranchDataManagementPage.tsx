import React, { useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Database,
  FileCheck2,
  FileUp,
  Lock,
  Network,
  RefreshCw,
  RotateCcw,
  Server,
  ShieldCheck,
} from 'lucide-react';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { getFirebaseConnectionSummary } from '../../services/firestoreBranchService';

export function BranchDataManagementPage() {
  const {
    metadata,
    isSeeding,
    seedingProgress,
    handleSeedDataset,
    refreshBranchOverview,
    refreshGraph,
    handleRerunDetection,
    handleResetSimulation,
  } = useBranchIntelligence();
  const { setActivePage, loginWithGoogle, user } = useWorkspace();

  const [txTargetCount, setTxTargetCount] = useState<number>(5000);
  const [confirmReseedOpen, setConfirmReseedOpen] = useState<boolean>(false);

  const fbInfo = getFirebaseConnectionSummary();

  const collectionEntries = Object.entries(
    metadata?.firestoreCollectionCounts ?? {
      branches: 1,
      accounts: 1000,
      transactions: 5000,
      merchants: 150,
      beneficiaries: 120,
      devices: 100,
      fraud_alerts: 11,
      investigations: 3,
      investigation_notes: 2,
      simulation_runs: 0,
      dataset_metadata: 1,
    }
  );

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Header */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
            FIREBASE CLOUD FIRESTORE PERSISTENCE &amp; SYNTHETIC LEDGER MANAGEMENT
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2 mt-0.5">
            <Database className="w-5 h-5 text-emerald-400" />
            <span>Data Management, Seeding &amp; Firestore Synchronisation</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
            Manage the synthetic dataset for <strong>Coimbatore Rural Bank – Demo Branch</strong>,
            inspect Cloud Firestore collection schemas, expand transaction scale (5,000 to 20,000
            records), and access document OCR ingestion.
          </p>
        </div>
      </div>

      {/* Live Seeding Progress */}
      {seedingProgress && (
        <div className="p-4 rounded-xl bg-emerald-950/40 border border-emerald-800 space-y-2">
          <div className="flex items-center justify-between text-xs font-mono">
            <span className="text-emerald-300 font-semibold">{seedingProgress.phase}</span>
            <span className="text-emerald-400">{seedingProgress.percent}%</span>
          </div>
          <div className="w-full h-2 rounded-full bg-slate-900 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-200"
              style={{ width: `${seedingProgress.percent}%` }}
            />
          </div>
        </div>
      )}

      {/* 6 Required Data Management Control Actions */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-800 pb-3">
          <div>
            <h3 className="font-display font-bold text-sm text-white">
              Branch Dataset Seeding &amp; Analytical Engine Controls
            </h3>
            <p className="text-xs text-slate-400">
              All operations are deterministic, idempotent, and preserve schema integrity.
            </p>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-400 font-mono">Dataset Scale:</span>
            <select
              value={txTargetCount}
              onChange={(e) => setTxTargetCount(Number(e.target.value))}
              className="h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 text-emerald-400 font-mono text-xs"
            >
              <option value={5000}>5,000 Transactions (Default Baseline)</option>
              <option value={10000}>10,000 Transactions (Expanded Scale)</option>
              <option value={15000}>15,000 Transactions (High Volume)</option>
              <option value={20000}>20,000 Transactions (Stress Scale)</option>
            </select>
          </div>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
          <button
            type="button"
            disabled={isSeeding}
            onClick={() => handleSeedDataset(false, txTargetCount)}
            className="p-3.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-left space-y-1 transition-colors cursor-pointer"
          >
            <div className="font-bold text-xs flex items-center gap-2">
              <Database className="w-4 h-4" />
              <span>1. GENERATE DEMO BANK DATASET</span>
            </div>
            <div className="text-[11px] text-emerald-100">
              Seeds 1,000 accounts, 150 merchants, 100 devices &amp; {txTargetCount.toLocaleString()}{' '}
              transactions (idempotent).
            </div>
          </button>

          <button
            type="button"
            onClick={() => refreshBranchOverview()}
            className="p-3.5 rounded-xl bg-[#0A0F1D] hover:bg-slate-900 border border-slate-800 text-left space-y-1 transition-colors cursor-pointer"
          >
            <div className="font-bold text-xs text-white flex items-center gap-2">
              <RefreshCw className="w-4 h-4 text-emerald-400" />
              <span>2. Refresh Branch Data</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Reloads all live branch KPIs, transaction timelines, and alert registers.
            </div>
          </button>

          <button
            type="button"
            onClick={() => refreshGraph()}
            className="p-3.5 rounded-xl bg-[#0A0F1D] hover:bg-slate-900 border border-slate-800 text-left space-y-1 transition-colors cursor-pointer"
          >
            <div className="font-bold text-xs text-white flex items-center gap-2">
              <Network className="w-4 h-4 text-emerald-400" />
              <span>3. Rebuild Transaction Graph</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Reconstructs multi-hop Cytoscape graph topology and centrality metrics.
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleRerunDetection()}
            className="p-3.5 rounded-xl bg-[#0A0F1D] hover:bg-slate-900 border border-slate-800 text-left space-y-1 transition-colors cursor-pointer"
          >
            <div className="font-bold text-xs text-white flex items-center gap-2">
              <ShieldCheck className="w-4 h-4 text-emerald-400" />
              <span>4. Re-run Fraud Detection</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Re-executes Categories A–H deterministic detection and 0–100 risk scoring.
            </div>
          </button>

          <button
            type="button"
            onClick={() => handleResetSimulation()}
            className="p-3.5 rounded-xl bg-[#0A0F1D] hover:bg-slate-900 border border-slate-800 text-left space-y-1 transition-colors cursor-pointer"
          >
            <div className="font-bold text-xs text-white flex items-center gap-2">
              <RotateCcw className="w-4 h-4 text-purple-400" />
              <span>5. Reset Simulation Data</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Purges active Fraud Simulation Lab injections while preserving baseline data.
            </div>
          </button>

          <button
            type="button"
            onClick={() => setConfirmReseedOpen(true)}
            className="p-3.5 rounded-xl bg-[#0A0F1D] hover:bg-red-950/30 border border-amber-800/60 text-left space-y-1 transition-colors cursor-pointer"
          >
            <div className="font-bold text-xs text-amber-400 flex items-center gap-2">
              <AlertTriangle className="w-4 h-4" />
              <span>6. Reset and Reseed Demo Branch</span>
            </div>
            <div className="text-[11px] text-slate-400">
              Clears current branch state and regenerates a clean dataset at selected scale.
            </div>
          </button>
        </div>
      </div>

      {/* Confirmation Modal for Reset & Reseed */}
      {confirmReseedOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <div className="max-w-md w-full bg-[#0F172A] border border-slate-700 rounded-xl p-5 space-y-4 text-xs">
            <div className="flex items-center gap-2 text-amber-400 font-bold text-sm">
              <AlertTriangle className="w-5 h-5" />
              <span>Confirm Reset &amp; Reseed ({txTargetCount.toLocaleString()} Transactions)</span>
            </div>
            <p className="text-slate-300 leading-relaxed">
              Are you sure you want to reset and reseed{' '}
              <strong>Coimbatore Rural Bank – Demo Branch</strong> with 1,000 accounts and{' '}
              {txTargetCount.toLocaleString()} transactions?
            </p>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmReseedOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setConfirmReseedOpen(false);
                  handleSeedDataset(true, txTargetCount);
                }}
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                Confirm Reset &amp; Reseed
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Firebase Connection Status & Firestore Collections Inventory */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3 text-xs">
          <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
            <span className="font-display font-bold text-sm text-white flex items-center gap-2">
              <Server className="w-4 h-4 text-emerald-400" />
              <span>Firebase &amp; Firestore Status</span>
            </span>
            <span className="px-2 py-0.5 rounded bg-emerald-950 border border-emerald-700 text-emerald-400 font-mono text-[10px] font-bold">
              PROVISIONED
            </span>
          </div>

          <div className="space-y-2 font-mono">
            <div className="flex justify-between">
              <span className="text-slate-400">GCP Project ID</span>
              <span className="text-white">{fbInfo.projectId}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Firestore Database</span>
              <span className="text-emerald-400 truncate max-w-[180px]" title={fbInfo.firestoreDatabaseId}>
                {fbInfo.firestoreDatabaseId}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Dataset Version</span>
              <span className="text-white">{metadata?.version ?? 'v2.4-CBE-RURAL-5000'}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Deterministic Seed</span>
              <span className="text-white">{metadata?.seed ?? 20261118}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Last Analysis Timestamp</span>
              <span className="text-slate-300">
                {metadata?.lastDetectionRunAt.slice(0, 19).replace('T', ' ') ?? 'Active'}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-400">Auth Session</span>
              <span className="text-emerald-400">
                {user ? user.email : 'Demo Branch Session'}
              </span>
            </div>
          </div>

          {!user && (
            <button
              type="button"
              onClick={loginWithGoogle}
              className="w-full mt-2 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 border border-slate-700 text-slate-200 font-semibold"
            >
              Sign in with Google for Direct Client Firestore Writes
            </button>
          )}
        </div>

        {/* Firestore Collections Table */}
        <div className="lg:col-span-2 p-5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3 text-xs">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-bold text-sm text-white">
              Cloud Firestore Collection Schemas &amp; Record Counts
            </h3>
            <span className="text-[11px] font-mono text-emerald-400">
              rules_version = &apos;2&apos; deployed
            </span>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-2.5">
            {collectionEntries.map(([colName, count]) => (
              <div
                key={colName}
                className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 flex items-center justify-between"
              >
                <div>
                  <div className="font-mono font-bold text-emerald-400">/{colName}</div>
                  <div className="text-[10px] text-slate-400 flex items-center gap-1 mt-0.5">
                    <CheckCircle2 className="w-3 h-3 text-emerald-500" />
                    <span>Schema &amp; ABAC Validated</span>
                  </div>
                </div>
                <span className="font-mono font-bold text-sm text-white">
                  {Number(count).toLocaleString()}
                </span>
              </div>
            ))}

            {/* Restricted Ground Truth Collection */}
            <div className="p-3 rounded-lg bg-red-950/20 border border-red-900/60 flex items-center justify-between">
              <div>
                <div className="font-mono font-bold text-red-400">/evaluation_ground_truth</div>
                <div className="text-[10px] text-red-300 flex items-center gap-1 mt-0.5">
                  <Lock className="w-3 h-3" />
                  <span>Client &amp; Detector Blocked</span>
                </div>
              </div>
              <span className="font-mono font-bold text-xs text-red-300">11 Scenarios</span>
            </div>
          </div>
        </div>
      </div>

      {/* Preserved Document Upload & Two-Pass OCR Verification Utility */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase text-emerald-400">
            PRESERVED EVIDENCEOS DOCUMENT INGESTION &amp; TWO-PASS OCR PIPELINE
          </div>
          <h3 className="font-display font-bold text-base text-white mt-0.5">
            Financial Document Upload, Two-Pass OCR Extraction &amp; Reconciliation
          </h3>
          <p className="text-xs text-slate-400 mt-0.5">
            Upload multi-page PDF bank statements, ledger books, GST returns, or invoices to execute
            two-pass Gemini OCR extraction and inspect the document Evidence Graph.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 shrink-0">
          <button
            type="button"
            onClick={() => setActivePage('document-upload')}
            className="px-3.5 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileUp className="w-3.5 h-3.5" />
            <span>Open Document Upload &amp; OCR</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePage('document-verification')}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <FileCheck2 className="w-3.5 h-3.5 text-emerald-400" />
            <span>OCR Verification Workspace</span>
          </button>
          <button
            type="button"
            onClick={() => setActivePage('evidence-network')}
            className="px-3.5 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Network className="w-3.5 h-3.5 text-emerald-400" />
            <span>Document Evidence Graph</span>
          </button>
        </div>
      </div>
    </div>
  );
}
