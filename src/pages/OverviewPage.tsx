import React, { useMemo, useState } from 'react';
import {
  ArrowUpRight,
  FileCheck2,
  FileUp,
  GitBranch,
  Network,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react';
import { FinancialNetworkGraph } from '../components/graph/FinancialNetworkGraph';
import { FindingsPanel } from '../components/panels/FindingsPanel';
import { useWorkspace } from '../context/WorkspaceContext';
import { detectDirectedCycles, formatINR } from '../utils/financialEngines';

export function OverviewPage() {
  const [rightCollapsedOnTablet, setRightCollapsedOnTablet] = useState(false);
  const {
    documents,
    evidenceNodes,
    evidenceEdges,
    transactionNodes,
    transactionEdges,
    setActivePage,
    setGraphMode,
    setGraphHighlight,
  } = useWorkspace();

  const overviewMetrics = useMemo(() => {
    const totalRecords = documents.reduce((sum, d) => sum + d.records.length, 0);
    const verifiedDocs = documents.filter(
      (d) => d.verificationStatus === 'Complete' || d.verificationStatus === 'Extracted'
    ).length;
    const reviewDocs = documents.filter(
      (d) =>
        d.verificationStatus === 'Inconsistent' ||
        d.verificationStatus === 'Requires Manual Review' ||
        d.verificationStatus === 'Missing Information' ||
        d.verificationStatus === 'Unreadable'
    ).length;

    const corroboratedNodes = evidenceNodes.filter(
      (n) => n.verificationStatus === 'CORROBORATED'
    ).length;
    const flaggedEdges = evidenceEdges.filter(
      (e) =>
        e.verificationStatus === 'CONTRADICTED' ||
        e.verificationStatus === 'REQUIRES_RECONCILIATION' ||
        e.verificationStatus === 'POSSIBLE_ANOMALY'
    ).length;

    const totalTransferVolume = transactionEdges.reduce((sum, e) => sum + (e.amount || 0), 0);
    const cycles = detectDirectedCycles(transactionEdges, 4);

    const counterpartyCount = evidenceNodes.filter(
      (n) => n.nodeType === 'business' || n.nodeType === 'customer' || n.nodeType === 'supplier'
    ).length;
    const bankingEntityCount = evidenceNodes.filter(
      (n) => n.nodeType === 'bank_account' || n.nodeType === 'bank_transaction'
    ).length;
    const voucherEntityCount = evidenceNodes.filter(
      (n) => n.nodeType === 'invoice' || n.nodeType === 'payment' || n.nodeType === 'gst_record'
    ).length;

    return {
      totalRecords,
      verifiedDocs,
      reviewDocs,
      corroboratedNodes,
      flaggedEdges,
      totalTransferVolume,
      cycles,
      counterpartyCount,
      bankingEntityCount,
      voucherEntityCount,
    };
  }, [documents, evidenceNodes, evidenceEdges, transactionEdges]);

  const handleHighlightCycles = () => {
    if (overviewMetrics.cycles.length === 0) return;
    const cycleNodes = Array.from(new Set(overviewMetrics.cycles.flat()));
    const cycleEdgeIds = transactionEdges
      .filter((e) => e.isCycleEdge || (cycleNodes.includes(e.source) && cycleNodes.includes(e.target)))
      .map((e) => e.id);
    setGraphMode('transactions');
    setGraphHighlight({
      nodeIds: cycleNodes,
      edgeIds: cycleEdgeIds,
      reasonLabel: `Detected ${overviewMetrics.cycles.length} circular transaction path(s)`,
      source: 'cycle',
    });
  };

  return (
    <div className="h-full flex flex-col lg:flex-row gap-4 p-4 overflow-y-auto lg:overflow-hidden">
      {/* Tablet Panel Collapse Toggle */}
      <div className="hidden md:flex lg:hidden items-center justify-end">
        <button
          type="button"
          onClick={() => setRightCollapsedOnTablet((v) => !v)}
          className="px-3 py-1.5 text-xs font-medium text-[#17231E] bg-white border border-[#DCE7DF] rounded-lg inline-flex items-center gap-1.5 hover:bg-[#F0F5F1]"
        >
          {rightCollapsedOnTablet ? (
            <>
              <PanelRightOpen className="w-3.5 h-3.5 text-[#176B45]" />
              <span>Show Intelligence Panels</span>
            </>
          ) : (
            <>
              <PanelRightClose className="w-3.5 h-3.5 text-[#64746B]" />
              <span>Collapse Intelligence Panels</span>
            </>
          )}
        </button>
      </div>

      {/* LEFT SECTION (~68% on desktop): Dominant Financial Evidence / Transaction Network */}
      <div
        className={`w-full min-h-[500px] lg:min-h-0 lg:h-full transition-[width] duration-200 ${
          rightCollapsedOnTablet ? 'lg:w-full' : 'lg:w-[68%]'
        }`}
      >
        <FinancialNetworkGraph heightClass="h-[520px] lg:h-full" />
      </div>

      {/* RIGHT SECTION (~32% on desktop): Investigation Findings, Financial Data Overview & Transaction Activity */}
      {!rightCollapsedOnTablet && (
        <div className="w-full lg:w-[32%] lg:h-full lg:overflow-y-auto lg:pr-0.5 space-y-4 shrink-0">
          {/* PANEL 1 — INVESTIGATION FINDINGS & EVIDENCE ALERTS */}
          <FindingsPanel />

          {/* PANEL 2 — FINANCIAL DATA & EVIDENCE OVERVIEW */}
          <section className="bg-white border border-[#DCE7DF] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-[14px] text-[#17231E] leading-tight">
                  Financial Data Overview
                </h2>
                <p className="text-[11px] text-[#64746B] mt-0.5">
                  Ingested source documents &amp; OCR record verification status
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('document-verification')}
                className="text-xs font-semibold text-[#176B45] hover:text-[#104B32] inline-flex items-center gap-1 shrink-0"
              >
                <span>Verify Docs</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="grid grid-cols-2 gap-2.5 text-xs">
              <div className="p-2.5 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF]">
                <div className="text-[11px] text-[#64746B]">Ingested Documents</div>
                <div className="font-mono-num text-sm font-bold text-[#17231E] mt-0.5">
                  {documents.length}
                </div>
                <div className="text-[10px] text-[#64746B] mt-0.5">
                  {overviewMetrics.verifiedDocs} verified · {overviewMetrics.reviewDocs} flagged
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF]">
                <div className="text-[11px] text-[#64746B]">Extracted OCR Records</div>
                <div className="font-mono-num text-sm font-bold text-[#17231E] mt-0.5">
                  {overviewMetrics.totalRecords}
                </div>
                <div className="text-[10px] text-[#64746B] mt-0.5">
                  Line-level provenance traced
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF]">
                <div className="text-[11px] text-[#64746B]">Corroborated Entities</div>
                <div className="font-mono-num text-sm font-bold text-[#104B32] mt-0.5">
                  {overviewMetrics.corroboratedNodes} / {evidenceNodes.length}
                </div>
                <div className="text-[10px] text-[#64746B] mt-0.5">
                  Multi-document matched
                </div>
              </div>
              <div className="p-2.5 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF]">
                <div className="text-[11px] text-[#64746B]">Reconciliation Links</div>
                <div className="font-mono-num text-sm font-bold text-[#D99124] mt-0.5">
                  {overviewMetrics.flaggedEdges} / {evidenceEdges.length}
                </div>
                <div className="text-[10px] text-[#64746B] mt-0.5">
                  Edges requiring review
                </div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActivePage('document-upload')}
                className="flex-1 h-8 px-3 rounded-lg bg-[#F0F5F1] hover:bg-[#DDEFE3] text-[#104B32] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <FileUp className="w-3.5 h-3.5" />
                <span>Upload Evidence</span>
              </button>
              <button
                type="button"
                onClick={() => setActivePage('document-verification')}
                className="flex-1 h-8 px-3 rounded-lg border border-[#DCE7DF] bg-white hover:bg-[#F7FAF8] text-[#17231E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <FileCheck2 className="w-3.5 h-3.5 text-[#176B45]" />
                <span>Inspect OCR</span>
              </button>
            </div>
          </section>

          {/* PANEL 3 — TRANSACTION ACTIVITY & ENTITY RELATIONSHIPS */}
          <section className="bg-white border border-[#DCE7DF] rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 className="font-display font-semibold text-[14px] text-[#17231E] leading-tight">
                  Transaction Activity &amp; Entities
                </h2>
                <p className="text-[11px] text-[#64746B] mt-0.5">
                  Connected accounts, directed transfers &amp; network topology
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActivePage('transaction-investigation')}
                className="text-xs font-semibold text-[#176B45] hover:text-[#104B32] inline-flex items-center gap-1 shrink-0"
              >
                <span>Investigate</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>

            <div className="p-3 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF] space-y-2 text-xs">
              <div className="flex items-center justify-between">
                <span className="text-[#64746B]">Traced Transfer Volume</span>
                <span className="font-mono-num font-bold text-[#17231E]">
                  {formatINR(overviewMetrics.totalTransferVolume)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#64746B]">Directed Transfer Edges</span>
                <span className="font-mono-num font-semibold text-[#17231E]">
                  {transactionEdges.length} transfers across {transactionNodes.length} accounts/entities
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-[#64746B]">Circular Transfer Loops (≤4 hops)</span>
                <span
                  className={`font-mono-num font-semibold ${
                    overviewMetrics.cycles.length > 0 ? 'text-[#DC4545]' : 'text-[#248451]'
                  }`}
                >
                  {overviewMetrics.cycles.length} detected
                </span>
              </div>
            </div>

            <div className="grid grid-cols-3 gap-2 text-center text-[11px]">
              <div className="p-2 rounded-lg bg-[#FAFDFB] border border-[#DCE7DF]">
                <div className="font-mono-num font-bold text-[#17231E] text-xs">
                  {overviewMetrics.counterpartyCount}
                </div>
                <div className="text-[#64746B] truncate">Counterparties</div>
              </div>
              <div className="p-2 rounded-lg bg-[#FAFDFB] border border-[#DCE7DF]">
                <div className="font-mono-num font-bold text-[#17231E] text-xs">
                  {overviewMetrics.bankingEntityCount}
                </div>
                <div className="text-[#64746B] truncate">Bank Nodes</div>
              </div>
              <div className="p-2 rounded-lg bg-[#FAFDFB] border border-[#DCE7DF]">
                <div className="font-mono-num font-bold text-[#17231E] text-xs">
                  {overviewMetrics.voucherEntityCount}
                </div>
                <div className="text-[#64746B] truncate">Invoices / Tax</div>
              </div>
            </div>

            <div className="flex items-center gap-2 pt-1">
              <button
                type="button"
                onClick={() => setActivePage('evidence-network')}
                className="flex-1 h-8 px-2.5 rounded-lg border border-[#DCE7DF] bg-white hover:bg-[#F7FAF8] text-[#17231E] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
              >
                <Network className="w-3.5 h-3.5 text-[#176B45]" />
                <span>Evidence Graph</span>
              </button>
              {overviewMetrics.cycles.length > 0 ? (
                <button
                  type="button"
                  onClick={handleHighlightCycles}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[#FEF2F2] hover:bg-[#FEE2E2] border border-[#DC4545]/30 text-[#DC4545] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>Trace Loop ({overviewMetrics.cycles.length})</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActivePage('transaction-investigation')}
                  className="flex-1 h-8 px-2.5 rounded-lg bg-[#F0F5F1] hover:bg-[#DDEFE3] text-[#104B32] text-xs font-semibold inline-flex items-center justify-center gap-1.5 transition-colors"
                >
                  <GitBranch className="w-3.5 h-3.5" />
                  <span>Flow Network</span>
                </button>
              )}
            </div>
          </section>
        </div>
      )}
    </div>
  );
}
