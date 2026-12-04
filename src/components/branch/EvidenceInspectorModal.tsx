import React, { useEffect, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CheckCircle2,
  Cpu,
  FilePlus2,
  Network,
  ShieldAlert,
  UserCheck,
  X,
} from 'lucide-react';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

export function EvidenceInspectorModal() {
  const {
    inspectedAlert,
    setInspectedAlert,
    inspectedTransactionId,
    setInspectedTransactionId,
    navigateToAccountInvestigation,
    selectAlertAndHighlightOnGraph,
    handleCreateCaseFromAlert,
    handleUpdateAlertStatus,
    handleRemediateAlert,
  } = useBranchIntelligence();

  const [txDetail, setTxDetail] = useState<any | null>(null);
  const [txLoading, setTxLoading] = useState(false);
  const [remediating, setRemediating] = useState(false);

  useEffect(() => {
    if (!inspectedTransactionId) {
      setTxDetail(null);
      return;
    }
    let cancelled = false;
    setTxLoading(true);
    fetch(`/api/v1/branch/transactions/${encodeURIComponent(inspectedTransactionId)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled) setTxDetail(data);
      })
      .finally(() => {
        if (!cancelled) setTxLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [inspectedTransactionId]);

  if (!inspectedAlert && !inspectedTransactionId) return null;

  return (
    <div className="fixed inset-0 z-50 bg-black/75 backdrop-blur-xs flex items-center justify-center p-4">
      <div className="w-full max-w-3xl max-h-[88vh] bg-[#0F172A] border border-slate-700 rounded-2xl shadow-2xl overflow-hidden flex flex-col text-slate-100">
        {/* Header */}
        <div className="px-5 py-4 bg-[#0A0F1D] border-b border-slate-800 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <ShieldAlert className="w-5 h-5 text-emerald-400" />
            <div>
              <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
                BANK BRANCH → SUSPICIOUS NETWORK → ACCOUNT → TRANSACTION → EVIDENCE
              </div>
              <h3 className="font-display font-bold text-base text-white">
                {inspectedAlert
                  ? `Fraud Intelligence Evidence Dossier — ${inspectedAlert.alert_id}`
                  : `Ledger Transaction Evidence Record — ${inspectedTransactionId}`}
              </h3>
            </div>
          </div>
          <button
            type="button"
            onClick={() => {
              setInspectedAlert(null);
              setInspectedTransactionId(null);
            }}
            className="p-1.5 rounded-lg text-slate-400 hover:text-white hover:bg-slate-800"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Body */}
        <div className="p-5 overflow-y-auto space-y-4 text-xs">
          {inspectedAlert && (
            <>
              <div className="p-4 rounded-xl bg-slate-900/90 border border-slate-800 flex flex-wrap items-center justify-between gap-4">
                <div>
                  <span className="text-[11px] font-mono text-emerald-400">
                    {inspectedAlert.category_label}
                  </span>
                  <div className="text-sm font-bold text-white mt-0.5">{inspectedAlert.title}</div>
                  <div className="text-slate-400 mt-1">
                    Primary Account:{' '}
                    <span className="font-mono text-white">
                      {inspectedAlert.primary_account_id}
                    </span>{' '}
                    • Detected: <span className="font-mono">{inspectedAlert.detected_at}</span>
                  </div>
                </div>
                <div className="text-right">
                  <div className="text-[11px] text-slate-400">Explainable Risk Score</div>
                  <div className="text-2xl font-mono font-bold text-red-400">
                    {inspectedAlert.risk_score}/100 ({inspectedAlert.severity})
                  </div>
                  <div className="text-[11px] font-mono text-emerald-400">
                    Flagged Value: ₹{inspectedAlert.total_flagged_amount.toLocaleString('en-IN')}
                  </div>
                </div>
              </div>

              <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                <div className="font-semibold text-slate-200">Deterministic Detection Rationale</div>
                <p className="text-slate-300 leading-relaxed">{inspectedAlert.detection_reason}</p>
              </div>

              {/* Where in Dataset is the Problem & How to Correct It */}
              {inspectedAlert.remediation_guide && (
                <div className="p-4 rounded-xl bg-emerald-950/30 border border-emerald-800/60 space-y-2">
                  <div className="font-semibold text-emerald-300">
                    Where in Dataset is the Problem &amp; How to Correct It
                  </div>
                  <p className="text-slate-200 leading-relaxed">
                    {inspectedAlert.remediation_guide.problemLocationSummary}
                  </p>
                  <div className="p-2 rounded bg-[#0A0F1D] border border-slate-800 font-mono text-[11px] text-amber-300">
                    Anomalous Fields: {inspectedAlert.remediation_guide.anomalousFieldSummary}
                  </div>
                  <div className="space-y-1 pt-1">
                    <div className="text-[11px] font-semibold text-emerald-400">
                      Recommended Dataset &amp; Compliance Correction Steps:
                    </div>
                    {inspectedAlert.remediation_guide.steps.map((step, idx) => (
                      <div key={idx} className="text-slate-300 text-[11px]">
                        {idx + 1}. {step}
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Feature Contributions Breakdown */}
              <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2.5">
                <div className="font-semibold text-slate-200">
                  Contributing Risk Features &amp; Weights
                </div>
                {inspectedAlert.feature_contributions.map((fc, idx) => (
                  <div
                    key={idx}
                    className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-1"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-semibold text-emerald-400">{fc.feature}</span>
                      <span className="font-mono text-red-400 font-semibold">
                        Weight {(fc.weight * 100).toFixed(0)}% • Score +{fc.scoreContribution}
                      </span>
                    </div>
                    <div className="font-mono text-[11px] text-slate-300">
                      Observed Telemetry: {fc.observedValue}
                    </div>
                    <div className="text-slate-400">{fc.rationale}</div>
                  </div>
                ))}
              </div>

              {/* Evidence Points */}
              <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-1.5">
                <div className="font-semibold text-slate-200">Verified Ledger Evidence Points</div>
                {inspectedAlert.evidence_points.map((pt, i) => (
                  <div key={i} className="text-slate-300 font-mono text-[11px]">
                    • {pt}
                  </div>
                ))}
              </div>

              {/* Supporting Transactions */}
              <div className="p-4 rounded-xl bg-slate-900/60 border border-slate-800 space-y-2">
                <div className="font-semibold text-slate-200">
                  Linked Transactions ({inspectedAlert.related_transaction_ids.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {inspectedAlert.related_transaction_ids.map((txId) => (
                    <button
                      key={txId}
                      type="button"
                      onClick={() => setInspectedTransactionId(txId)}
                      className="px-2.5 py-1 rounded bg-slate-800 hover:bg-emerald-950 border border-slate-700 hover:border-emerald-600 font-mono text-[11px] text-emerald-400 transition-colors"
                    >
                      {txId}
                    </button>
                  ))}
                </div>
              </div>
            </>
          )}

          {inspectedTransactionId && (
            <div className="p-4 rounded-xl bg-slate-900 border border-slate-800 space-y-3">
              {txLoading || !txDetail ? (
                <div className="py-6 text-center text-slate-400">
                  Loading ledger record {inspectedTransactionId}...
                </div>
              ) : (
                <>
                  <div className="flex items-center justify-between border-b border-slate-800 pb-3">
                    <div>
                      <div className="text-[11px] font-mono text-emerald-400">
                        TRANSACTION TELEMETRY &amp; BALANCE AUDIT
                      </div>
                      <div className="text-sm font-mono font-bold text-white">
                        {txDetail.transaction.transaction_id} • {txDetail.transaction.channel} (
                        {txDetail.transaction.transaction_type})
                      </div>
                    </div>
                    <div className="text-right font-mono">
                      <div className="text-base font-bold text-emerald-400">
                        ₹{txDetail.transaction.amount.toLocaleString('en-IN')}
                      </div>
                      <div className="text-[11px] text-slate-400">
                        Risk Score: {txDetail.transaction.risk_score}/100 • Status:{' '}
                        {txDetail.transaction.status}
                      </div>
                    </div>
                  </div>

                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-1">
                      <div className="text-[10px] font-mono uppercase text-slate-400">
                        Sender Account
                      </div>
                      <div className="font-mono font-bold text-white">
                        {txDetail.transaction.sender_account_id}
                      </div>
                      {txDetail.sender && (
                        <div className="text-slate-300">
                          {txDetail.sender.customer_name} ({txDetail.sender.account_type})
                        </div>
                      )}
                      <div className="text-[11px] font-mono text-slate-400">
                        Balance Before: ₹
                        {txDetail.transaction.balance_before.toLocaleString('en-IN')} → After: ₹
                        {txDetail.transaction.balance_after.toLocaleString('en-IN')}
                      </div>
                    </div>

                    <div className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-1">
                      <div className="text-[10px] font-mono uppercase text-slate-400">
                        Receiver ({txDetail.transaction.receiver_type})
                      </div>
                      <div className="font-mono font-bold text-white">
                        {txDetail.transaction.receiver_account_id}
                      </div>
                      {txDetail.receiver && (
                        <div className="text-slate-300">
                          {txDetail.receiver.customer_name} ({txDetail.receiver.account_type})
                        </div>
                      )}
                      {txDetail.merchant && (
                        <div className="text-emerald-400 font-mono text-[11px]">
                          Merchant: {txDetail.merchant.merchant_id} (
                          {txDetail.merchant.merchant_name})
                        </div>
                      )}
                    </div>
                  </div>

                  <div className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 flex flex-wrap items-center justify-between gap-2 font-mono text-[11px]">
                    <span className="flex items-center gap-1.5 text-slate-300">
                      <Cpu className="w-3.5 h-3.5 text-amber-400" />
                      Device: {txDetail.transaction.device_id} (
                      {txDetail.device?.device_type ?? 'Terminal'} •{' '}
                      {txDetail.device?.ip_subnet ?? '103.42.x.x'})
                    </span>
                    <span className="text-slate-400">
                      Location: {txDetail.transaction.location}
                    </span>
                    <span className="text-slate-400">
                      Timestamp: {txDetail.transaction.timestamp}
                    </span>
                  </div>

                  {txDetail.transaction.flag_reasons?.length > 0 && (
                    <div className="p-3 rounded-lg bg-red-950/40 border border-red-900/60 space-y-1">
                      <div className="font-semibold text-red-400 flex items-center gap-1.5">
                        <AlertTriangle className="w-3.5 h-3.5" />
                        <span>Flagged Anomaly Reasons</span>
                      </div>
                      {txDetail.transaction.flag_reasons.map((r: string, i: number) => (
                        <div key={i} className="text-red-200">
                          • {r}
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
            </div>
          )}
        </div>

        {/* Footer Actions */}
        <div className="px-5 py-3.5 bg-[#0A0F1D] border-t border-slate-800 flex flex-wrap items-center justify-between gap-2">
          {inspectedAlert ? (
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const al = inspectedAlert;
                  setInspectedAlert(null);
                  setInspectedTransactionId(null);
                  selectAlertAndHighlightOnGraph(al, true);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <Network className="w-3.5 h-3.5" />
                <span>Locate Problem in Whole Graph</span>
              </button>
              {inspectedAlert.status !== 'RESOLVED' && (
                <button
                  type="button"
                  disabled={remediating}
                  onClick={async () => {
                    const al = inspectedAlert;
                    try {
                      setRemediating(true);
                      await handleRemediateAlert(al.alert_id);
                      setInspectedAlert(null);
                      setInspectedTransactionId(null);
                      selectAlertAndHighlightOnGraph(al, true);
                    } finally {
                      setRemediating(false);
                    }
                  }}
                  className="px-3 py-1.5 rounded-lg bg-amber-600 hover:bg-amber-500 text-white text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-50"
                >
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{remediating ? 'Fixing Dataset...' : 'Apply Fix in Dataset & Clear'}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => {
                  const accId = inspectedAlert.primary_account_id;
                  setInspectedAlert(null);
                  setInspectedTransactionId(null);
                  navigateToAccountInvestigation(accId);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>Investigate Account</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const al = inspectedAlert;
                  setInspectedAlert(null);
                  setInspectedTransactionId(null);
                  handleCreateCaseFromAlert(al);
                }}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <FilePlus2 className="w-3.5 h-3.5" />
                <span>Create Case</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  handleUpdateAlertStatus(inspectedAlert.alert_id, 'UNDER_REVIEW');
                  setInspectedAlert({ ...inspectedAlert, status: 'UNDER_REVIEW' });
                }}
                className="px-3 py-1.5 rounded-lg border border-slate-700 hover:bg-slate-800 text-slate-300 text-xs font-medium inline-flex items-center gap-1.5"
              >
                <CheckCircle2 className="w-3.5 h-3.5 text-emerald-400" />
                <span>Mark Reviewed</span>
              </button>
            </div>
          ) : txDetail?.transaction ? (
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={() => {
                  const accId = txDetail.transaction.sender_account_id;
                  setInspectedTransactionId(null);
                  navigateToAccountInvestigation(accId);
                }}
                className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <span>Investigate Sender ({txDetail.transaction.sender_account_id})</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          ) : (
            <div />
          )}

          <button
            type="button"
            onClick={() => {
              setInspectedAlert(null);
              setInspectedTransactionId(null);
            }}
            className="px-3.5 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs font-medium"
          >
            Close
          </button>
        </div>
      </div>
    </div>
  );
}
