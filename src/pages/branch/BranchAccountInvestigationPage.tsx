import React, { useEffect, useState } from 'react';
import {
  ArrowDownLeft,
  ArrowUpRight,
  Cpu,
  FilePlus2,
  Network,
  Search,
  ShieldAlert,
  Store,
  UserCheck,
} from 'lucide-react';
import { BankAccountRecord } from '../../../shared/branchIntelligenceTypes';
import { BranchCytoscapeCanvas } from '../../components/branch/BranchCytoscapeCanvas';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

export function BranchAccountInvestigationPage() {
  const {
    selectedAccountId,
    setSelectedAccountId,
    accountDetail,
    accountLoading,
    locateAccountOnNetworkGraph,
    navigateToNetworkGraph,
    setInspectedAlert,
    setInspectedTransactionId,
    handleCreateCustomCase,
  } = useBranchIntelligence();

  const [searchInput, setSearchInput] = useState<string>('');
  const [directoryAccounts, setDirectoryAccounts] = useState<BankAccountRecord[]>([]);
  const [txTab, setTxTab] = useState<'ALL' | 'OUTGOING' | 'INCOMING' | 'SUSPICIOUS'>('ALL');

  useEffect(() => {
    const params = new URLSearchParams({
      search: searchInput,
      limit: '40',
    });
    fetch(`/api/v1/branch/accounts?${params.toString()}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (data?.accounts) setDirectoryAccounts(data.accounts);
      });
  }, [searchInput]);

  const acc = accountDetail?.account;

  const combinedTransactions = React.useMemo(() => {
    if (!accountDetail) return [];
    const list = [
      ...accountDetail.outgoingTransactions.map((t) => ({ ...t, direction: 'OUTGOING' as const })),
      ...accountDetail.incomingTransactions.map((t) => ({ ...t, direction: 'INCOMING' as const })),
    ].sort((a, b) => b.timestamp.localeCompare(a.timestamp));

    if (txTab === 'OUTGOING') return list.filter((t) => t.direction === 'OUTGOING');
    if (txTab === 'INCOMING') return list.filter((t) => t.direction === 'INCOMING');
    if (txTab === 'SUSPICIOUS') return list.filter((t) => t.is_suspicious);
    return list;
  }, [accountDetail, txTab]);

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Top Account Selector & Search Bar */}
      <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
            ACCOUNT INVESTIGATION WORKSPACE • 120 BRANCH ACCOUNTS
          </div>
          <h2 className="font-display font-bold text-lg text-white flex items-center gap-2 mt-0.5">
            <UserCheck className="w-5 h-5 text-emerald-400" />
            <span>
              {acc
                ? `${acc.account_id} — ${acc.customer_name} (${acc.account_type.toUpperCase()})`
                : 'Select Branch Account'}
            </span>
          </h2>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="relative w-64">
            <Search className="w-3.5 h-3.5 text-slate-400 absolute left-3 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder="Find Account ID or Customer..."
              className="w-full h-9 pl-8 pr-3 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white font-mono"
            />
          </div>

          <select
            value={selectedAccountId}
            onChange={(e) => setSelectedAccountId(e.target.value)}
            className="h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 text-xs font-mono text-emerald-400"
          >
            {directoryAccounts.map((a) => (
              <option key={a.account_id} value={a.account_id}>
                {a.account_id} • {a.customer_name.slice(0, 22)} (Risk {a.risk_score})
              </option>
            ))}
          </select>
        </div>
      </div>

      {accountLoading || !accountDetail || !acc ? (
        <div className="p-12 text-center text-slate-400 font-mono text-sm">
          Loading account dossier for {selectedAccountId}...
        </div>
      ) : (
        <>
          {/* Profile Summary & Risk Score Breakdown */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            {/* Account Profile Card */}
            <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-4">
              <div className="flex items-start justify-between border-b border-slate-800 pb-3">
                <div>
                  <span className="text-[11px] font-mono text-emerald-400">
                    BRANCH: {acc.branch_id}
                  </span>
                  <h3 className="font-mono font-bold text-lg text-white">{acc.account_id}</h3>
                  <div className="text-sm text-slate-200 font-medium">{acc.customer_name}</div>
                </div>
                <div className="text-right">
                  <span
                    className={`px-2.5 py-1 rounded font-mono text-xs font-bold ${
                      acc.risk_score >= 80
                        ? 'bg-red-950 text-red-400 border border-red-800'
                        : acc.risk_score >= 60
                        ? 'bg-amber-950 text-amber-400 border border-amber-800'
                        : 'bg-emerald-950 text-emerald-400 border border-emerald-800'
                    }`}
                  >
                    Risk {acc.risk_score}/100 ({acc.risk_level})
                  </span>
                  <div className="text-[11px] font-mono text-slate-400 mt-1">
                    Status: {acc.status}
                  </div>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 text-xs">
                <div className="p-2.5 rounded-lg bg-[#0A0F1D] border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Current Balance</div>
                  <div className="font-mono font-bold text-sm text-white mt-0.5">
                    ₹{acc.current_balance.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0A0F1D] border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Avg Monthly Balance</div>
                  <div className="font-mono font-bold text-sm text-slate-200 mt-0.5">
                    ₹{acc.average_monthly_balance.toLocaleString('en-IN')}
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0A0F1D] border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Total Incoming</div>
                  <div className="font-mono font-bold text-sm text-emerald-400 mt-0.5">
                    ₹{(acc.total_inflow ?? 0).toLocaleString('en-IN')} ({acc.incoming_count ?? 0}{' '}
                    tx)
                  </div>
                </div>
                <div className="p-2.5 rounded-lg bg-[#0A0F1D] border border-slate-800">
                  <div className="text-slate-400 text-[11px]">Total Outgoing</div>
                  <div className="font-mono font-bold text-sm text-amber-400 mt-0.5">
                    ₹{(acc.total_outflow ?? 0).toLocaleString('en-IN')} ({acc.outgoing_count ?? 0}{' '}
                    tx)
                  </div>
                </div>
              </div>

              <div className="space-y-1.5 text-xs pt-1">
                <div className="flex justify-between">
                  <span className="text-slate-400">Account Type</span>
                  <span className="font-mono text-white uppercase">{acc.account_type}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">KYC Verification</span>
                  <span className="font-mono text-white">{acc.kyc_status}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Occupation / Sector</span>
                  <span className="text-slate-200">{acc.occupation_or_business}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Location</span>
                  <span className="text-slate-200">
                    {acc.city}, {acc.state}
                  </span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Registered Device</span>
                  <span className="font-mono text-emerald-400">{acc.registered_device_id}</span>
                </div>
                <div className="flex justify-between">
                  <span className="text-slate-400">Suspicious Tx Count</span>
                  <span className="font-mono font-bold text-red-400">
                    {acc.suspicious_tx_count ?? 0} flagged
                  </span>
                </div>
              </div>

              <div className="pt-3 border-t border-slate-800 flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => locateAccountOnNetworkGraph(acc.account_id, { viewMode: 'branch_overview' })}
                  className="flex-1 py-2 px-3 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  title="Open Transaction Network and highlight + zoom directly onto this account in the full branch graph"
                >
                  <Network className="w-3.5 h-3.5" />
                  <span>Locate in Whole Graph</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigateToNetworkGraph({
                      viewMode: 'account_investigation',
                      accountId: acc.account_id,
                    })
                  }
                  className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-emerald-300 border border-slate-700 text-xs font-semibold inline-flex items-center justify-center gap-1.5"
                  title="Open this exact Account Ego-Graph inside Transaction Network"
                >
                  <Network className="w-3.5 h-3.5" />
                  <span>Ego-Graph</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleCreateCustomCase({
                      title: `Account Investigation Dossier: ${acc.account_id} (${acc.customer_name})`,
                      primary_account_id: acc.account_id,
                      priority: acc.risk_level,
                      summary:
                        acc.risk_breakdown?.explanation ||
                        `Manual account investigation opened for ${acc.account_id}.`,
                      linked_alert_ids: accountDetail.relatedAlerts.map((a) => a.alert_id),
                      linked_account_ids: accountDetail.connectedAccounts
                        .slice(0, 8)
                        .map((c) => c.account_id),
                    })
                  }
                  className="py-2 px-3 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <FilePlus2 className="w-3.5 h-3.5 text-amber-400" />
                  <span>Open Case</span>
                </button>
              </div>
            </div>

            {/* Explainable Risk Breakdown & Device Telemetry */}
            <div className="lg:col-span-2 p-5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-4">
              <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                <div>
                  <div className="text-[11px] font-mono uppercase text-emerald-400">
                    EXPLAINABLE RISK SCORE BREAKDOWN &amp; DEVICE TELEMETRY
                  </div>
                  <h3 className="font-display font-bold text-base text-white">
                    Why {acc.account_id} Scored {acc.risk_score}/100 ({acc.risk_level} Risk)
                  </h3>
                </div>
                <span className="font-mono text-xs text-slate-400">
                  Degree Centrality: {acc.degree_centrality} • Connected Peers:{' '}
                  {acc.connected_account_count}
                </span>
              </div>

              {acc.risk_breakdown && acc.risk_breakdown.contributingFeatures.length > 0 ? (
                <div className="space-y-2.5">
                  {acc.risk_breakdown.contributingFeatures.map((fc, idx) => (
                    <div
                      key={idx}
                      className="p-3.5 rounded-xl bg-[#0A0F1D] border border-red-900/50 space-y-1 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-semibold text-red-400 flex items-center gap-1.5">
                          <ShieldAlert className="w-4 h-4" />
                          <span>{fc.feature}</span>
                        </span>
                        <span className="font-mono text-xs font-bold text-red-300">
                          Weight {(fc.weight * 100).toFixed(0)}% • Contribution +
                          {fc.scoreContribution}
                        </span>
                      </div>
                      <div className="font-mono text-[11px] text-emerald-400">
                        Observed Evidence: {fc.observedValue}
                      </div>
                      <p className="text-slate-300">{fc.rationale}</p>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="p-4 rounded-xl bg-[#0A0F1D] border border-slate-800 text-xs text-slate-400">
                  No high-risk behavioral or topological anomalies detected on {acc.account_id}.
                  Account activity matches normal baseline profile for {acc.account_type} accounts.
                </div>
              )}

              {/* Devices & Connected Entities Grid */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-3 pt-2">
                <div className="p-3.5 rounded-xl bg-[#0A0F1D] border border-slate-800 space-y-2 text-xs">
                  <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <Cpu className="w-4 h-4 text-amber-400" />
                    <span>Devices Used ({accountDetail.devicesUsed.length})</span>
                  </div>
                  {accountDetail.devicesUsed.map((d) => (
                    <div
                      key={d.device_id}
                      className={`p-2.5 rounded-lg border flex items-center justify-between ${
                        !d.is_registered
                          ? 'bg-red-950/30 border-red-800 text-red-200'
                          : 'bg-slate-900 border-slate-800 text-slate-300'
                      }`}
                    >
                      <div>
                        <div className="font-mono font-bold text-xs">
                          {d.device_id}{' '}
                          {d.is_registered ? '(Registered)' : '(UNREGISTERED FOREIGN DEVICE)'}
                        </div>
                        <div className="text-[11px] text-slate-400">
                          {d.device_type} • {d.ip_subnet} • {d.primary_location}
                        </div>
                      </div>
                      <span className="font-mono text-xs font-semibold">
                        {d.transaction_count} tx
                      </span>
                    </div>
                  ))}
                </div>

                <div className="p-3.5 rounded-xl bg-[#0A0F1D] border border-slate-800 space-y-2 text-xs">
                  <div className="font-semibold text-slate-200 flex items-center gap-1.5">
                    <Store className="w-4 h-4 text-emerald-400" />
                    <span>
                      Connected Accounts ({accountDetail.connectedAccounts.length}) &amp; Merchants (
                      {accountDetail.connectedMerchants.length})
                    </span>
                  </div>
                  <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                    {accountDetail.connectedAccounts.map((ca) => (
                      <button
                        key={ca.account_id}
                        type="button"
                        onClick={() => setSelectedAccountId(ca.account_id)}
                        className={`px-2 py-1 rounded font-mono text-[11px] border ${
                          ca.risk_score >= 60
                            ? 'bg-red-950/60 border-red-800 text-red-300'
                            : 'bg-slate-900 border-slate-800 text-emerald-400'
                        }`}
                      >
                        {ca.account_id} (Risk {ca.risk_score})
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Embedded Ego-Network Graph & Related Alerts */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4">
            <div className="lg:col-span-2 space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs font-mono text-slate-400">
                <span>
                  ACCOUNT EGO-NETWORK SUBGRAPH ({accountDetail.egoGraph.nodes.length} entities,{' '}
                  {accountDetail.egoGraph.edges.length} flow links)
                </span>
                <button
                  type="button"
                  onClick={() =>
                    locateAccountOnNetworkGraph(acc.account_id, { viewMode: 'branch_overview' })
                  }
                  className="text-emerald-400 hover:text-emerald-300 font-semibold underline cursor-pointer"
                >
                  Highlight {acc.account_id} in Full Transaction Network →
                </button>
              </div>
              <BranchCytoscapeCanvas
                graph={accountDetail.egoGraph}
                heightClass="h-[420px]"
                onSelectAccount={(id) => setSelectedAccountId(id)}
                onInspectTransaction={(txId) => setInspectedTransactionId(txId)}
              />
            </div>

            <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
              <div className="font-display font-semibold text-sm text-white">
                Linked Fraud Intelligence Alerts ({accountDetail.relatedAlerts.length})
              </div>
              {accountDetail.relatedAlerts.length === 0 ? (
                <div className="text-xs text-slate-400 py-8 text-center">
                  No fraud alerts linked to {acc.account_id}.
                </div>
              ) : (
                <div className="space-y-2.5 max-h-[360px] overflow-y-auto">
                  {accountDetail.relatedAlerts.map((al) => (
                    <div
                      key={al.alert_id}
                      className="p-3 rounded-lg bg-[#0A0F1D] border border-red-900/60 space-y-1.5 text-xs"
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-mono font-bold text-emerald-400">{al.alert_id}</span>
                        <span className="px-1.5 py-0.5 rounded bg-red-950 text-red-400 font-mono text-[10px] font-bold">
                          Risk {al.risk_score}/100
                        </span>
                      </div>
                      <div className="font-semibold text-white">{al.title}</div>
                      <p className="text-[11px] text-slate-400 line-clamp-3">
                        {al.detection_reason}
                      </p>
                      <button
                        type="button"
                        onClick={() => setInspectedAlert(al)}
                        className="w-full mt-1 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold"
                      >
                        Inspect Alert Evidence
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* Transaction History Ledger Table */}
          <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="font-display font-semibold text-sm text-white">
                Account Transaction Timeline ({combinedTransactions.length} records)
              </h3>
              <div className="flex items-center gap-1.5 text-xs">
                {(['ALL', 'SUSPICIOUS', 'OUTGOING', 'INCOMING'] as const).map((tab) => (
                  <button
                    key={tab}
                    type="button"
                    onClick={() => setTxTab(tab)}
                    className={`px-3 py-1 rounded-lg font-mono text-xs ${
                      txTab === tab
                        ? 'bg-emerald-600 text-white font-semibold'
                        : 'bg-slate-900 text-slate-400 hover:text-white'
                    }`}
                  >
                    {tab}
                  </button>
                ))}
              </div>
            </div>

            <div className="overflow-x-auto max-h-96">
              <table className="w-full text-left border-collapse text-xs">
                <thead>
                  <tr className="border-b border-slate-800 text-[11px] font-mono text-slate-400">
                    <th className="py-2 pr-2">Transaction ID</th>
                    <th className="py-2 px-2">Direction</th>
                    <th className="py-2 px-2">Counterparty</th>
                    <th className="py-2 px-2">Channel</th>
                    <th className="py-2 px-2">Device</th>
                    <th className="py-2 px-2">Timestamp</th>
                    <th className="py-2 px-2 text-right">Amount</th>
                    <th className="py-2 px-2 text-right">Risk</th>
                    <th className="py-2 pl-2 text-right">Evidence</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-800/70 font-mono">
                  {combinedTransactions.map((tx) => (
                    <tr
                      key={`${tx.transaction_id}-${tx.direction}`}
                      className={
                        tx.is_suspicious ? 'bg-red-950/20 hover:bg-red-950/30' : 'hover:bg-slate-900'
                      }
                    >
                      <td className="py-2 pr-2 font-semibold text-emerald-400">
                        {tx.transaction_id}
                      </td>
                      <td className="py-2 px-2">
                        {tx.direction === 'OUTGOING' ? (
                          <span className="inline-flex items-center gap-1 text-amber-400">
                            <ArrowUpRight className="w-3.5 h-3.5" /> OUT
                          </span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-emerald-400">
                            <ArrowDownLeft className="w-3.5 h-3.5" /> IN
                          </span>
                        )}
                      </td>
                      <td className="py-2 px-2">
                        <button
                          type="button"
                          onClick={() =>
                            setSelectedAccountId(
                              tx.direction === 'OUTGOING'
                                ? tx.receiver_account_id
                                : tx.sender_account_id
                            )
                          }
                          className="text-slate-200 hover:text-emerald-400 underline"
                        >
                          {tx.direction === 'OUTGOING'
                            ? tx.receiver_account_id
                            : tx.sender_account_id}
                        </button>
                      </td>
                      <td className="py-2 px-2 text-slate-300">{tx.channel}</td>
                      <td className="py-2 px-2 text-slate-400">{tx.device_id}</td>
                      <td className="py-2 px-2 text-slate-400">
                        {tx.timestamp.slice(0, 19).replace('T', ' ')}
                      </td>
                      <td className="py-2 px-2 text-right font-semibold text-white">
                        ₹{tx.amount.toLocaleString('en-IN')}
                      </td>
                      <td className="py-2 px-2 text-right">
                        <span
                          className={`px-2 py-0.5 rounded text-[11px] font-bold ${
                            tx.is_suspicious
                              ? 'bg-red-950 text-red-400 border border-red-800'
                              : 'bg-slate-900 text-slate-400'
                          }`}
                        >
                          {tx.risk_score}
                        </span>
                      </td>
                      <td className="py-2 pl-2 text-right">
                        <button
                          type="button"
                          onClick={() => setInspectedTransactionId(tx.transaction_id)}
                          className="px-2 py-1 rounded bg-slate-800 hover:bg-emerald-600 text-slate-200 hover:text-white text-[11px]"
                        >
                          Inspect
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        </>
      )}
    </div>
  );
}
