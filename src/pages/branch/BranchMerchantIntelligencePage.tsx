import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ExternalLink,
  Network,
  Search,
  Store,
} from 'lucide-react';
import { MerchantRecord } from '../../../shared/branchIntelligenceTypes';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

export function BranchMerchantIntelligencePage() {
  const {
    merchants,
    alerts,
    navigateToAccountInvestigation,
    navigateToNetworkGraph,
    setInspectedAlert,
  } = useBranchIntelligence();

  const [searchQuery, setSearchQuery] = useState<string>('');
  const [riskFilter, setRiskFilter] = useState<string>('ALL');
  const [selectedMerchant, setSelectedMerchant] = useState<MerchantRecord | null>(
    merchants[0] ?? null
  );

  const filteredMerchants = useMemo(() => {
    return merchants.filter((m) => {
      if (riskFilter !== 'ALL' && m.risk_level !== riskFilter) return false;
      if (searchQuery.trim()) {
        const q = searchQuery.trim().toLowerCase();
        const match =
          m.merchant_id.toLowerCase().includes(q) ||
          m.merchant_name.toLowerCase().includes(q) ||
          m.category.toLowerCase().includes(q) ||
          m.settlement_account_id.toLowerCase().includes(q) ||
          m.city.toLowerCase().includes(q);
        if (!match) return false;
      }
      return true;
    });
  }, [merchants, riskFilter, searchQuery]);

  const activeMer = selectedMerchant || filteredMerchants[0] || null;
  const merchantAlerts = useMemo(() => {
    if (!activeMer) return [];
    return alerts.filter(
      (a) =>
        a.merchant_id === activeMer.merchant_id ||
        a.primary_account_id === activeMer.settlement_account_id
    );
  }, [alerts, activeMer]);

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Header */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
            MERCHANT &amp; SETTLEMENT ACCOUNT INTELLIGENCE • 150 BRANCH MERCHANTS
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2 mt-0.5">
            <Store className="w-5 h-5 text-emerald-400" />
            <span>Merchant Settlement &amp; Collusion Monitoring</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Monitors POS/UPI/NEFT volume surges, midnight settlement spikes, reversal ratios, and
            inflows from flagged mule accounts across 150 branch merchants.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5 text-xs">
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search MER-CBE-142, category..."
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-slate-900 border border-slate-700 text-white font-mono text-xs"
            />
          </div>

          <select
            value={riskFilter}
            onChange={(e) => setRiskFilter(e.target.value)}
            className="h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 text-slate-200"
          >
            <option value="ALL">All Risk Levels ({merchants.length})</option>
            <option value="Critical">Critical Risk</option>
            <option value="High">High Risk</option>
            <option value="Medium">Medium Risk</option>
            <option value="Low">Low Risk</option>
          </select>
        </div>
      </div>

      {/* Main Split View: Merchant Directory Table + Selected Merchant Inspector */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left 2 Columns: 150 Merchants Table */}
        <div className="lg:col-span-2 p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <div className="flex items-center justify-between">
            <h3 className="font-display font-semibold text-sm text-white">
              Registered Branch Merchants ({filteredMerchants.length})
            </h3>
            <span className="text-[11px] font-mono text-slate-400">
              Linked to 50 Merchant Settlement Accounts (ACC-CBE-0951..1000)
            </span>
          </div>

          <div className="overflow-x-auto max-h-[560px]">
            <table className="w-full text-left border-collapse text-xs">
              <thead>
                <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                  <th className="py-2 pr-2">Merchant ID</th>
                  <th className="py-2 px-2">Merchant Name</th>
                  <th className="py-2 px-2">Category</th>
                  <th className="py-2 px-2">Settlement Acc</th>
                  <th className="py-2 px-2 text-right">Volume</th>
                  <th className="py-2 px-2 text-right">Reversal %</th>
                  <th className="py-2 pl-2 text-right">Risk</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-800/70">
                {filteredMerchants.map((m) => {
                  const isSelected = activeMer?.merchant_id === m.merchant_id;
                  return (
                    <tr
                      key={m.merchant_id}
                      onClick={() => setSelectedMerchant(m)}
                      className={`cursor-pointer transition-colors ${
                        isSelected
                          ? 'bg-emerald-950/40'
                          : m.risk_score >= 60
                          ? 'bg-red-950/15 hover:bg-red-950/30'
                          : 'hover:bg-slate-900'
                      }`}
                    >
                      <td className="py-2.5 pr-2 font-mono font-bold text-emerald-400">
                        {m.merchant_id}
                      </td>
                      <td className="py-2.5 px-2 font-medium text-white truncate max-w-[175px]">
                        {m.merchant_name}
                      </td>
                      <td className="py-2.5 px-2 text-slate-400 truncate max-w-[130px]">
                        {m.category}
                      </td>
                      <td className="py-2.5 px-2 font-mono text-slate-300">
                        {m.settlement_account_id}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-white">
                        ₹{m.total_volume.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2.5 px-2 text-right font-mono text-slate-300">
                        {m.reversal_rate ?? 0}%
                      </td>
                      <td className="py-2.5 pl-2 text-right">
                        <span
                          className={`px-2 py-0.5 rounded font-mono text-[11px] font-bold ${
                            m.risk_score >= 80
                              ? 'bg-red-950 text-red-400 border border-red-800'
                              : m.risk_score >= 60
                              ? 'bg-amber-950 text-amber-400 border border-amber-800'
                              : 'bg-slate-900 text-emerald-400 border border-slate-800'
                          }`}
                        >
                          {m.risk_score}/100
                        </span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        {/* Right Column: Selected Merchant Dossier */}
        {activeMer && (
          <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-4">
            <div className="flex items-start justify-between border-b border-slate-800 pb-3">
              <div>
                <div className="text-[11px] font-mono text-emerald-400">
                  MERCHANT INTELLIGENCE DOSSIER
                </div>
                <h3 className="font-mono font-bold text-lg text-white">{activeMer.merchant_id}</h3>
                <div className="text-sm font-semibold text-slate-200">
                  {activeMer.merchant_name}
                </div>
              </div>
              <span
                className={`px-2.5 py-1 rounded font-mono text-xs font-bold ${
                  activeMer.risk_score >= 80
                    ? 'bg-red-950 text-red-400 border border-red-800'
                    : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                }`}
              >
                Risk {activeMer.risk_score}/100
              </span>
            </div>

            <div className="space-y-2 text-xs">
              <div className="flex justify-between">
                <span className="text-slate-400">Business Sector</span>
                <span className="text-white font-medium">{activeMer.category}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Settlement Account</span>
                <button
                  type="button"
                  onClick={() => navigateToAccountInvestigation(activeMer.settlement_account_id)}
                  className="font-mono text-emerald-400 hover:underline font-semibold"
                >
                  {activeMer.settlement_account_id}
                </button>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Location</span>
                <span className="text-slate-200">{activeMer.city}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Total Settlement Volume</span>
                <span className="font-mono font-bold text-emerald-400">
                  ₹{activeMer.total_volume.toLocaleString('en-IN')}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Total Transactions</span>
                <span className="font-mono text-white">{activeMer.transaction_count}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Suspicious Tx Count</span>
                <span className="font-mono font-bold text-red-400">
                  {activeMer.suspicious_tx_count ?? 0}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Reversal / Refund Ratio</span>
                <span className="font-mono text-amber-400">{activeMer.reversal_rate ?? 0}%</span>
              </div>
            </div>

            {activeMer.risk_breakdown && (
              <div className="p-3.5 rounded-xl bg-red-950/30 border border-red-900/60 space-y-1.5 text-xs">
                <div className="font-semibold text-red-400 flex items-center gap-1.5">
                  <AlertTriangle className="w-4 h-4" />
                  <span>Explainable Anomaly Rationale</span>
                </div>
                <p className="text-red-200 leading-relaxed">
                  {activeMer.risk_breakdown.explanation}
                </p>
              </div>
            )}

            {merchantAlerts.length > 0 && (
              <div className="space-y-2">
                <div className="text-xs font-semibold text-slate-300">
                  Linked Fraud Alerts ({merchantAlerts.length})
                </div>
                {merchantAlerts.map((al) => (
                  <button
                    key={al.alert_id}
                    type="button"
                    onClick={() => setInspectedAlert(al)}
                    className="w-full p-2.5 rounded-lg bg-[#0A0F1D] hover:bg-slate-900 border border-red-900/50 text-left text-xs space-y-1"
                  >
                    <div className="flex justify-between font-mono">
                      <span className="text-emerald-400 font-bold">{al.alert_id}</span>
                      <span className="text-red-400">Risk {al.risk_score}/100</span>
                    </div>
                    <div className="text-white font-medium truncate">{al.title}</div>
                  </button>
                ))}
              </div>
            )}

            <div className="pt-3 border-t border-slate-800 space-y-2">
              <button
                type="button"
                onClick={() => navigateToAccountInvestigation(activeMer.settlement_account_id)}
                className="w-full py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold flex items-center justify-center gap-1.5"
              >
                <span>Inspect Settlement Account ({activeMer.settlement_account_id})</span>
                <ExternalLink className="w-3.5 h-3.5" />
              </button>
              <button
                type="button"
                onClick={() =>
                  navigateToNetworkGraph({
                    viewMode: 'account_investigation',
                    accountId: activeMer.settlement_account_id,
                  })
                }
                className="w-full py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium flex items-center justify-center gap-1.5"
              >
                <Network className="w-3.5 h-3.5 text-emerald-400" />
                <span>Explore Merchant Settlement Network</span>
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
