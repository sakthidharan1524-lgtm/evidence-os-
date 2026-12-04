import React from 'react';
import {
  BarChart3,
  Bot,
  Database,
  FileCheck2,
  FileUp,
  FlaskConical,
  FolderKanban,
  GitBranch,
  LayoutGrid,
  PanelLeftClose,
  PanelLeftOpen,
  ShieldAlert,
  ShieldCheck,
  Store,
  UserCheck,
} from 'lucide-react';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';
import { useWorkspace } from '../../context/WorkspaceContext';
import { PageRoute } from '../../types/evidenceos';

interface NavItem {
  id: PageRoute;
  index: string;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}

const PRIMARY_NAV: NavItem[] = [
  { id: 'overview', index: '01', label: 'Branch Overview', icon: LayoutGrid },
  { id: 'transaction-network', index: '02', label: 'Transaction Network', icon: GitBranch },
  { id: 'fraud-intelligence', index: '03', label: 'Fraud Intelligence', icon: ShieldAlert },
  { id: 'account-investigation', index: '04', label: 'Account Investigation', icon: UserCheck },
  { id: 'merchant-intelligence', index: '05', label: 'Merchant Intelligence', icon: Store },
  { id: 'investigation-copilot', index: '06', label: 'Investigation Copilot', icon: Bot },
  { id: 'investigation-cases', index: '07', label: 'Investigation Cases', icon: FolderKanban },
  { id: 'fraud-simulation-lab', index: '08', label: 'Fraud Simulation Lab', icon: FlaskConical },
  { id: 'evaluation-metrics', index: '09', label: 'Evaluation & Metrics', icon: BarChart3 },
  { id: 'data-management', index: '10', label: 'Data Management', icon: Database },
];

const SECONDARY_NAV: Array<{
  id: PageRoute;
  label: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'document-upload', label: 'Document Upload & OCR', icon: FileUp },
  { id: 'document-verification', label: 'OCR Verification', icon: FileCheck2 },
];

export function Sidebar() {
  const {
    activePage,
    setActivePage,
    sidebarCollapsed,
    setSidebarCollapsed,
    user,
  } = useWorkspace();

  const { alerts, cases } = useBranchIntelligence();
  const openAlertCount = alerts.filter((a) => a.status === 'OPEN').length;
  const activeCaseCount = cases.filter(
    (c) => c.status !== 'Closed' && c.status !== 'Resolved'
  ).length;

  return (
    <aside
      className={`no-print shrink-0 bg-[#0A0F1D] border-r border-slate-800 flex flex-col transition-[width] duration-200 select-none ${
        sidebarCollapsed ? 'w-[68px]' : 'w-[244px]'
      }`}
    >
      {/* Brand Lockup */}
      <div className="h-14 px-3.5 flex items-center justify-between border-b border-slate-800">
        <button
          type="button"
          onClick={() => setActivePage('overview')}
          className="flex items-center gap-2.5 text-left min-w-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-emerald-500 rounded-md cursor-pointer"
          title="EvidenceOS — Financial Fraud Intelligence Network"
        >
          <div className="w-8 h-8 rounded-lg bg-emerald-600 flex items-center justify-center shrink-0 text-white shadow-sm shadow-emerald-950">
            <ShieldCheck className="w-4 h-4" />
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0">
              <div className="font-display font-bold text-[15px] tracking-tight text-white leading-none truncate">
                EvidenceOS
              </div>
              <div className="text-[11px] text-emerald-400 mt-0.5 truncate font-mono">
                Fraud Intelligence Network
              </div>
            </div>
          )}
        </button>

        <button
          type="button"
          onClick={() => setSidebarCollapsed(!sidebarCollapsed)}
          className="p-1.5 text-slate-400 hover:text-white hover:bg-slate-800 rounded-md transition-colors shrink-0 cursor-pointer"
          title={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          aria-label={sidebarCollapsed ? 'Expand sidebar' : 'Collapse sidebar'}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4" />
          ) : (
            <PanelLeftClose className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Primary 10-Section Navigation */}
      <nav className="flex-1 overflow-y-auto py-3 px-2 space-y-0.5" aria-label="Main navigation">
        {PRIMARY_NAV.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              title={sidebarCollapsed ? `${item.index}. ${item.label}` : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-2 rounded-lg text-[12.5px] transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-emerald-950/80 text-emerald-300 border border-emerald-700/60 font-semibold'
                  : 'text-slate-300 hover:text-white hover:bg-slate-900 font-medium'
              }`}
            >
              <Icon
                className={`w-4 h-4 shrink-0 ${
                  isActive ? 'text-emerald-400' : 'text-slate-400'
                }`}
              />
              {!sidebarCollapsed && (
                <>
                  <span className="font-mono text-[10px] text-slate-500 w-4 shrink-0">
                    {item.index}
                  </span>
                  <span className="truncate flex-1 text-left">{item.label}</span>
                  {item.id === 'fraud-intelligence' && openAlertCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-red-950 text-red-400 border border-red-800 font-mono text-[10px] font-bold">
                      {openAlertCount}
                    </span>
                  )}
                  {item.id === 'investigation-cases' && activeCaseCount > 0 && (
                    <span className="px-1.5 py-0.5 rounded bg-slate-800 text-emerald-400 font-mono text-[10px] font-bold">
                      {activeCaseCount}
                    </span>
                  )}
                </>
              )}
            </button>
          );
        })}
      </nav>

      {/* Bottom Document OCR Utility & Profile Strip */}
      <div className="border-t border-slate-800 py-2.5 px-2 space-y-0.5">
        {!sidebarCollapsed && (
          <div className="px-2.5 pb-1 text-[10px] font-mono uppercase tracking-wider text-slate-500">
            Document OCR Utilities
          </div>
        )}
        {SECONDARY_NAV.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => setActivePage(item.id)}
              title={sidebarCollapsed ? item.label : undefined}
              className={`w-full flex items-center gap-2.5 px-2.5 py-1.5 rounded-lg text-[12px] transition-colors whitespace-nowrap cursor-pointer ${
                isActive
                  ? 'bg-emerald-950/70 text-emerald-300 font-semibold'
                  : 'text-slate-400 hover:text-white hover:bg-slate-900 font-medium'
              }`}
            >
              <Icon className="w-3.5 h-3.5 shrink-0" />
              {!sidebarCollapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}

        {/* Compact Branch & Analyst Profile Strip */}
        <button
          type="button"
          onClick={() => setActivePage('data-management')}
          className="w-full mt-1 pt-2 border-t border-slate-800 px-2 py-1.5 flex items-center gap-2.5 rounded-lg hover:bg-slate-900 transition-colors text-left cursor-pointer"
          title="Branch Data Management & Firebase Status"
        >
          <div className="w-7 h-7 rounded-full bg-emerald-700 text-white text-xs font-semibold flex items-center justify-center shrink-0">
            {user?.displayName ? user.displayName.charAt(0).toUpperCase() : 'C'}
          </div>
          {!sidebarCollapsed && (
            <div className="min-w-0 flex-1">
              <div className="text-xs font-semibold text-white truncate">
                {user?.displayName || 'Coimbatore Rural Bank'}
              </div>
              <div className="text-[10px] font-mono text-emerald-400 truncate">
                Demo Branch • BR-CBE-RURAL-01
              </div>
            </div>
          )}
        </button>
      </div>
    </aside>
  );
}
