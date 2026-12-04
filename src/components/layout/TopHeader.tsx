import React, { useMemo, useState } from 'react';
import {
  Bell,
  Building2,
  Database,
  LogIn,
  LogOut,
  Search,
  ShieldAlert,
  X,
} from 'lucide-react';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { PageRoute } from '../../types/evidenceos';

const PAGE_META: Record<PageRoute, { title: string; breadcrumb: string }> = {
  overview: {
    title: 'Branch Overview — Coimbatore Rural Bank – Demo Branch',
    breadcrumb: 'Branch Intelligence / Overview',
  },
  'transaction-network': {
    title: 'Interactive Transaction Network Graph',
    breadcrumb: 'Graph Analytics / Multi-Hop Topology',
  },
  'fraud-intelligence': {
    title: 'Live Fraud Intelligence & Explainable Alerts',
    breadcrumb: 'Detection Engine / Alerts Register',
  },
  'account-investigation': {
    title: 'Account Investigation Workspace',
    breadcrumb: 'Investigation / Account Dossier',
  },
  'merchant-intelligence': {
    title: 'Merchant & Settlement Intelligence',
    breadcrumb: 'Investigation / 150 Branch Merchants',
  },
  'investigation-copilot': {
    title: 'Grounded AI Investigation Copilot',
    breadcrumb: 'AI Copilot / Evidence Synthesis',
  },
  'investigation-cases': {
    title: 'Fraud Investigation Case Management',
    breadcrumb: 'Workflows / Cases & Notes',
  },
  'fraud-simulation-lab': {
    title: 'Fraud Simulation Lab (Isolated Sandbox)',
    breadcrumb: 'Stress-Testing / Counterfactual Scenarios',
  },
  'evaluation-metrics': {
    title: 'Detection Evaluation & Benchmark Metrics',
    breadcrumb: 'Validation / Graph vs. Baseline',
  },
  'data-management': {
    title: 'Firestore Persistence & Dataset Seeding Controls',
    breadcrumb: 'System / Cloud Firestore & Seeder',
  },
  'evidence-network': { title: 'Document Evidence Knowledge Graph', breadcrumb: 'OCR / Evidence Graph' },
  'document-upload': { title: 'Financial Document Upload & Two-Pass OCR', breadcrumb: 'OCR / Upload' },
  'document-verification': { title: 'Document Verification & Reconciliation', breadcrumb: 'OCR / Verification' },
  'transaction-investigation': {
    title: 'Transaction Investigation',
    breadcrumb: 'Graphs / Transaction Network',
  },
  'ai-investigator': { title: 'AI Investigator', breadcrumb: 'Investigation / Agent' },
  reports: { title: 'Investigation Reports', breadcrumb: 'Reporting / Exports' },
  'audit-trail': { title: 'Audit Trail', breadcrumb: 'Governance / Audit Log' },
  integrations: { title: 'Integrations & Services', breadcrumb: 'System / Integrations' },
  settings: { title: 'Workspace Settings', breadcrumb: 'System / Settings' },
  help: { title: 'Methodology & Help', breadcrumb: 'System / Help' },
};

export function TopHeader() {
  const {
    activePage,
    setActivePage,
    user,
    authLoading,
    loginWithGoogle,
    logout,
  } = useWorkspace();

  const {
    alerts,
    merchants,
    metrics,
    isSeeding,
    handleSeedDataset,
    navigateToAccountInvestigation,
    setInspectedAlert,
  } = useBranchIntelligence();

  const [query, setQuery] = useState('');
  const [searchFocused, setSearchFocused] = useState(false);
  const [notifOpen, setNotifOpen] = useState(false);

  const meta = PAGE_META[activePage] ?? PAGE_META.overview;
  const openAlerts = alerts.filter((a) => a.status === 'OPEN');

  const quickSearchResults = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return null;
    const matchedAccounts = (metrics?.topSuspiciousAccounts ?? [])
      .filter(
        (a) =>
          a.account_id.toLowerCase().includes(q) || a.customer_name.toLowerCase().includes(q)
      )
      .slice(0, 5);
    const matchedAlerts = alerts
      .filter(
        (al) =>
          al.alert_id.toLowerCase().includes(q) ||
          al.title.toLowerCase().includes(q) ||
          al.primary_account_id.toLowerCase().includes(q)
      )
      .slice(0, 4);
    const matchedMerchants = merchants
      .filter(
        (m) =>
          m.merchant_id.toLowerCase().includes(q) || m.merchant_name.toLowerCase().includes(q)
      )
      .slice(0, 4);
    return { matchedAccounts, matchedAlerts, matchedMerchants };
  }, [query, metrics, alerts, merchants]);

  return (
    <header className="no-print h-14 bg-[#0A0F1D] border-b border-slate-800 px-4 lg:px-5 flex items-center justify-between gap-4 shrink-0 z-30 text-slate-100">
      {/* Left: Page title & Breadcrumb */}
      <div className="min-w-0 flex items-center gap-3">
        <div className="min-w-0">
          <div className="text-[11px] font-mono text-emerald-400 leading-none truncate">
            EvidenceOS / {meta.breadcrumb}
          </div>
          <h1 className="font-display font-semibold text-[15px] text-white leading-tight mt-0.5 truncate">
            {meta.title}
          </h1>
        </div>
      </div>

      {/* Center: Global Branch Search */}
      <div className="relative flex-1 max-w-md hidden md:block">
        <div className="relative flex items-center">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 pointer-events-none" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onFocus={() => setSearchFocused(true)}
            onBlur={() => setTimeout(() => setSearchFocused(false), 180)}
            placeholder="Jump to Account (ACC-CBE-0108), Alert (ALT-CBE-0001), Merchant..."
            className="w-full h-9 pl-8 pr-8 text-xs bg-[#0F172A] border border-slate-700 rounded-lg text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500 font-mono"
          />
          {query && (
            <button
              type="button"
              onClick={() => setQuery('')}
              className="absolute right-2.5 text-slate-400 hover:text-white"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </div>

        {searchFocused && quickSearchResults && (
          <div className="absolute left-0 right-0 top-10 bg-[#0F172A] border border-slate-700 rounded-xl shadow-2xl p-2.5 z-50 max-h-96 overflow-y-auto space-y-2 text-xs">
            {/ACC-CBE-\d{4}/i.test(query.trim()) && (
              <button
                type="button"
                onMouseDown={() => {
                  navigateToAccountInvestigation(query.trim().toUpperCase());
                  setSearchFocused(false);
                }}
                className="w-full px-2.5 py-2 rounded-lg bg-emerald-950/60 border border-emerald-700 text-left font-mono text-emerald-300 flex items-center justify-between"
              >
                <span>Open Account Investigation: {query.trim().toUpperCase()}</span>
                <span>→</span>
              </button>
            )}

            {quickSearchResults.matchedAlerts.length > 0 && (
              <div>
                <div className="px-2 py-1 text-[10px] font-mono uppercase text-slate-400">
                  Fraud Alerts
                </div>
                {quickSearchResults.matchedAlerts.map((al) => (
                  <button
                    key={al.alert_id}
                    type="button"
                    onMouseDown={() => {
                      setInspectedAlert(al);
                      setSearchFocused(false);
                    }}
                    className="w-full px-2 py-1.5 rounded hover:bg-slate-800 text-left flex items-center justify-between gap-2"
                  >
                    <span className="truncate text-white">{al.title}</span>
                    <span className="font-mono text-red-400 shrink-0">{al.alert_id}</span>
                  </button>
                ))}
              </div>
            )}

            {quickSearchResults.matchedAccounts.length > 0 && (
              <div>
                <div className="px-2 py-1 text-[10px] font-mono uppercase text-slate-400">
                  Suspicious Accounts
                </div>
                {quickSearchResults.matchedAccounts.map((acc) => (
                  <button
                    key={acc.account_id}
                    type="button"
                    onMouseDown={() => {
                      navigateToAccountInvestigation(acc.account_id);
                      setSearchFocused(false);
                    }}
                    className="w-full px-2 py-1.5 rounded hover:bg-slate-800 text-left flex items-center justify-between gap-2"
                  >
                    <span className="font-mono text-emerald-400">{acc.account_id}</span>
                    <span className="truncate text-slate-300">{acc.customer_name}</span>
                  </button>
                ))}
              </div>
            )}
          </div>
        )}
      </div>

      {/* Right: Branch Badge, Alerts Bell, Generate Dataset CTA, Google Auth */}
      <div className="flex items-center gap-2.5 shrink-0">
        <div className="hidden xl:flex items-center gap-1.5 px-2.5 h-9 rounded-lg border border-slate-800 bg-[#0F172A] text-xs text-slate-200">
          <Building2 className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
          <span className="font-medium">Coimbatore Rural Bank – Demo Branch</span>
          <span className="text-[10px] font-mono text-emerald-400 border-l border-slate-700 pl-2">
            1,000 Acc • 5,000 Tx
          </span>
        </div>

        {/* Alerts Bell */}
        <div className="relative">
          <button
            type="button"
            onClick={() => setNotifOpen((o) => !o)}
            className="relative h-9 w-9 rounded-lg border border-slate-800 bg-[#0F172A] hover:bg-slate-800 flex items-center justify-center text-slate-200 transition-colors cursor-pointer"
            title="Active Branch Fraud Alerts"
          >
            <Bell className="w-4 h-4 text-slate-300" />
            {openAlerts.length > 0 && (
              <span className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-red-600 text-white text-[10px] font-bold font-mono flex items-center justify-center">
                {openAlerts.length}
              </span>
            )}
          </button>

          {notifOpen && (
            <div className="absolute right-0 top-11 w-80 bg-[#0F172A] border border-slate-700 rounded-xl shadow-2xl p-3 z-50 text-xs">
              <div className="flex items-center justify-between pb-2 border-b border-slate-800">
                <span className="font-semibold text-white flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4 text-red-400" />
                  <span>Active Branch Alerts ({openAlerts.length})</span>
                </span>
                <button
                  type="button"
                  onClick={() => setNotifOpen(false)}
                  className="text-slate-400 hover:text-white"
                >
                  Close
                </button>
              </div>
              <div className="divide-y divide-slate-800 max-h-72 overflow-y-auto mt-1">
                {openAlerts.map((al) => (
                  <button
                    key={al.alert_id}
                    type="button"
                    onClick={() => {
                      setInspectedAlert(al);
                      setNotifOpen(false);
                    }}
                    className="w-full py-2.5 text-left hover:bg-slate-900 rounded px-1.5 transition-colors"
                  >
                    <div className="flex items-center justify-between font-mono text-[11px]">
                      <span className="text-emerald-400 font-bold">{al.alert_id}</span>
                      <span className="text-red-400 font-bold">Risk {al.risk_score}/100</span>
                    </div>
                    <div className="font-medium text-white truncate mt-0.5">{al.title}</div>
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Generate Demo Bank Dataset CTA */}
        <button
          type="button"
          disabled={isSeeding}
          onClick={() => handleSeedDataset(false, 5000)}
          className="h-9 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
        >
          <Database className="w-3.5 h-3.5" />
          <span className="hidden sm:inline">
            {isSeeding ? 'SEEDING...' : 'GENERATE DEMO BANK DATASET'}
          </span>
        </button>

        {/* Firebase Google Sign-In */}
        {user ? (
          <button
            type="button"
            onClick={logout}
            disabled={authLoading}
            className="h-9 px-2.5 rounded-lg border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title={`Signed in as ${user.email}. Click to sign out.`}
          >
            <span className="w-5 h-5 rounded-full bg-emerald-600 text-white text-[10px] font-semibold flex items-center justify-center">
              {(user.displayName || user.email || 'U').charAt(0).toUpperCase()}
            </span>
            <span className="hidden sm:inline max-w-[90px] truncate">
              {user.displayName?.split(' ')[0] || 'Analyst'}
            </span>
            <LogOut className="w-3.5 h-3.5 text-slate-400" />
          </button>
        ) : (
          <button
            type="button"
            onClick={loginWithGoogle}
            disabled={authLoading}
            className="h-9 px-3 rounded-lg border border-slate-700 bg-[#0F172A] hover:bg-slate-800 text-xs font-medium text-slate-200 inline-flex items-center gap-1.5 transition-colors whitespace-nowrap shrink-0 cursor-pointer"
            title="Sign in with Google to sync directly with Cloud Firestore"
          >
            <LogIn className="w-3.5 h-3.5 text-emerald-400" />
            <span>{authLoading ? 'Signing in...' : 'Sign in'}</span>
          </button>
        )}
      </div>
    </header>
  );
}
