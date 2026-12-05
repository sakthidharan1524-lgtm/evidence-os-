import React from 'react';
import { CheckCircle2, Eye, GitCommit, Layers, Wrench } from 'lucide-react';
import type {
  BranchGraphEdge,
  BranchGraphNode,
} from '../../../../shared/branchIntelligenceTypes';
import { scoreToRiskLevel } from '../../../../shared/fraud/riskScoring';
import { formatINR } from '../../../utils/formatters';
import { getRiskBadgeStyle } from './cytoscapeLayout';

export interface GraphEntityInspectorProps {
  selectedNode: BranchGraphNode | null;
  selectedEdge: BranchGraphEdge | null;
  correctingRecord: boolean;
  canCorrectDataset: boolean;
  onClose: () => void;
  onSelectAccount?: (accountId: string) => void;
  onSelectTransaction?: (transactionId: string) => void;
  onQuickCorrectNode: (node: BranchGraphNode, nextStatus: 'RESTRICTED' | 'ACTIVE') => Promise<void>;
  onQuickCorrectEdge: (edge: BranchGraphEdge, nextStatus: 'REVERSED' | 'COMPLETED') => Promise<void>;
}

export function GraphEntityInspector({
  selectedNode,
  selectedEdge,
  correctingRecord,
  canCorrectDataset,
  onClose,
  onSelectAccount,
  onSelectTransaction,
  onQuickCorrectNode,
  onQuickCorrectEdge,
}: GraphEntityInspectorProps) {
  if (!selectedNode && !selectedEdge) return null;

  return (
    <div className="absolute bottom-3 right-3 z-20 w-84 bg-white border border-slate-200 rounded-lg shadow-lg p-3.5 text-xs">
      <div className="flex items-start justify-between gap-2 pb-2 mb-2 border-b border-slate-100">
        <div>
          <span className="text-[10px] font-mono uppercase tracking-wider text-slate-400">
            {selectedNode
              ? `GRAPH NODE (${selectedNode.entityType})`
              : `GRAPH EDGE (${selectedEdge?.edgeType})`}
          </span>
          <h4 className="font-bold text-slate-900 text-sm">
            {selectedNode ? selectedNode.id : selectedEdge?.transactionIds[0] || selectedEdge?.id}
          </h4>
        </div>
        <button
          type="button"
          onClick={onClose}
          className="text-slate-400 hover:text-slate-600 text-xs font-semibold px-1.5 py-0.5"
        >
          ✕
        </button>
      </div>

      {selectedNode && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Entity Name:</span>
            <span className="font-semibold text-slate-900 text-right">
              {String(
                selectedNode.metadata.customer_name ||
                  selectedNode.metadata.merchant_name ||
                  selectedNode.metadata.device_fingerprint ||
                  selectedNode.label.replace('\n', ' ')
              )}
            </span>
          </div>
          {selectedNode.subType && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Category / Type:</span>
              <span className="font-medium text-slate-800">{selectedNode.subType}</span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Risk Score:</span>
            <span
              className={`px-2 py-0.5 rounded border font-semibold text-[11px] ${getRiskBadgeStyle(
                selectedNode.riskLevel
              )}`}
            >
              {selectedNode.riskScore}/100 ({selectedNode.riskLevel})
            </span>
          </div>
          {selectedNode.metadata.current_balance !== undefined && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Current Balance:</span>
              <span className="font-mono font-semibold text-slate-900">
                {formatINR(Number(selectedNode.metadata.current_balance))}
              </span>
            </div>
          )}
          {selectedNode.metadata.settlement_account_id && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Settlement Account:</span>
              <span className="font-mono font-semibold text-emerald-900">
                {String(selectedNode.metadata.settlement_account_id)}
              </span>
            </div>
          )}
          {selectedNode.metadata.status && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Dataset Status:</span>
              <span className="font-mono font-semibold text-slate-800">
                {String(selectedNode.metadata.status)} ({String(selectedNode.metadata.kyc_status || 'VERIFIED')})
              </span>
            </div>
          )}
          <div className="grid grid-cols-2 gap-1.5 pt-1 border-t border-slate-100 text-[11px]">
            <div className="bg-slate-50 p-1.5 rounded">
              <div className="text-slate-400">Transactions / Degree</div>
              <div className="font-semibold text-slate-800">
                {selectedNode.transactionCount} tx • Degree {selectedNode.degree}
              </div>
            </div>
            <div className="bg-slate-50 p-1.5 rounded">
              <div className="text-slate-400">Total Flow Volume</div>
              <div className="font-semibold text-slate-800">
                ₹{(selectedNode.totalVolume / 100000).toFixed(2)}L
              </div>
            </div>
          </div>

          {canCorrectDataset &&
            (selectedNode.entityType === 'account' || selectedNode.entityType === 'merchant') && (
              <div className="pt-2 border-t border-slate-100">
                <div className="text-[10px] font-semibold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                  <Wrench className="w-3 h-3 text-emerald-800" /> Correct Entity in Dataset
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={correctingRecord}
                    onClick={() => onQuickCorrectNode(selectedNode, 'RESTRICTED')}
                    className="px-2 py-1.5 rounded text-[11px] font-semibold bg-amber-50 hover:bg-amber-100 text-amber-900 border border-amber-200 transition-colors disabled:opacity-50"
                  >
                    Restrict & EDD
                  </button>
                  <button
                    type="button"
                    disabled={correctingRecord}
                    onClick={() => onQuickCorrectNode(selectedNode, 'ACTIVE')}
                    className="px-2 py-1.5 rounded text-[11px] font-semibold bg-emerald-50 hover:bg-emerald-100 text-emerald-900 border border-emerald-200 transition-colors disabled:opacity-50"
                  >
                    Verify Active
                  </button>
                </div>
              </div>
            )}

          {selectedNode.entityType === 'account' && onSelectAccount && (
            <button
              type="button"
              onClick={() => onSelectAccount(selectedNode.id)}
              className="w-full mt-1.5 py-1.5 px-3 bg-emerald-900 hover:bg-emerald-800 text-white font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors"
            >
              <Eye className="w-3.5 h-3.5" />
              Investigate Account {selectedNode.id}
            </button>
          )}
        </div>
      )}

      {selectedEdge && (
        <div className="space-y-2">
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Flow:</span>
            <span className="font-mono font-semibold text-slate-900">
              {selectedEdge.source} → {selectedEdge.target}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Amount & Channel:</span>
            <span className="font-mono font-bold text-slate-900">
              {formatINR(selectedEdge.amount)} ({selectedEdge.channel})
            </span>
          </div>
          {selectedEdge.status && (
            <div className="flex items-center justify-between">
              <span className="text-slate-500">Ledger Status:</span>
              <span
                className={`px-2 py-0.5 rounded text-[10px] font-bold uppercase ${
                  selectedEdge.status === 'REVERSED'
                    ? 'bg-emerald-100 text-emerald-900 border border-emerald-300'
                    : 'bg-slate-100 text-slate-800'
                }`}
              >
                {selectedEdge.status}
              </span>
            </div>
          )}
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Timestamp:</span>
            <span className="font-mono text-[11px] text-slate-700">
              {new Date(selectedEdge.timestamp).toLocaleString('en-IN')}
            </span>
          </div>
          <div className="flex items-center justify-between">
            <span className="text-slate-500">Risk Score:</span>
            <span
              className={`px-2 py-0.5 rounded border font-semibold text-[11px] ${getRiskBadgeStyle(
                scoreToRiskLevel(selectedEdge.riskScore)
              )}`}
            >
              {selectedEdge.riskScore}/100 ({scoreToRiskLevel(selectedEdge.riskScore)})
            </span>
          </div>
          {selectedEdge.flagReasons.length > 0 && (
            <div className="pt-1">
              <div className="text-[10px] font-semibold uppercase text-red-700 mb-1 flex items-center gap-1">
                <GitCommit className="w-3 h-3" /> Edge Evidence Flags
              </div>
              <ul className="space-y-1 text-[11px] text-slate-700 bg-red-50/60 border border-red-100 p-2 rounded max-h-24 overflow-y-auto">
                {selectedEdge.flagReasons.map((r, idx) => (
                  <li key={idx}>• {r}</li>
                ))}
              </ul>
            </div>
          )}

          {canCorrectDataset &&
            selectedEdge.edgeType !== 'USES_DEVICE' &&
            selectedEdge.edgeType !== 'SETTLEMENT_LINK' && (
              <div className="pt-2 border-t border-slate-100">
                <div className="text-[10px] font-semibold uppercase text-slate-500 mb-1.5 flex items-center gap-1">
                  <Wrench className="w-3 h-3 text-emerald-800" /> Correct Transaction in Dataset
                </div>
                <div className="grid grid-cols-2 gap-1.5">
                  <button
                    type="button"
                    disabled={correctingRecord || selectedEdge.status === 'REVERSED'}
                    onClick={() => onQuickCorrectEdge(selectedEdge, 'REVERSED')}
                    className="px-2 py-1.5 rounded text-[11px] font-semibold bg-emerald-900 hover:bg-emerald-800 text-white transition-colors disabled:opacity-40 inline-flex items-center justify-center gap-1"
                  >
                    <CheckCircle2 className="w-3 h-3" /> Reverse Txn
                  </button>
                  <button
                    type="button"
                    disabled={correctingRecord || selectedEdge.status === 'COMPLETED'}
                    onClick={() => onQuickCorrectEdge(selectedEdge, 'COMPLETED')}
                    className="px-2 py-1.5 rounded text-[11px] font-semibold bg-slate-100 hover:bg-slate-200 text-slate-800 border border-slate-200 transition-colors disabled:opacity-40"
                  >
                    Restore Active
                  </button>
                </div>
              </div>
            )}

          {onSelectTransaction &&
            selectedEdge.transactionIds.length > 0 &&
            selectedEdge.edgeType !== 'USES_DEVICE' &&
            selectedEdge.edgeType !== 'SETTLEMENT_LINK' && (
              <button
                type="button"
                onClick={() => onSelectTransaction(selectedEdge.transactionIds[0])}
                className="w-full mt-1.5 py-1.5 px-3 bg-slate-900 hover:bg-slate-800 text-white font-semibold rounded-md flex items-center justify-center gap-1.5 transition-colors"
              >
                <Layers className="w-3.5 h-3.5" />
                Inspect Ledger Record ({selectedEdge.transactionIds[0]})
              </button>
            )}
        </div>
      )}
    </div>
  );
}
