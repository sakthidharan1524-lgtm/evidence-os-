import React, { useMemo, useState } from 'react';
import { Download, FileSpreadsheet, Printer, Search } from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { detectDirectedCycles, formatINR } from '../utils/financialEngines';

export function ReportsPage() {
  const {
    activeWorkspace,
    documents,
    findings,
    evidenceNodes,
    evidenceEdges,
    transactionNodes,
    transactionEdges,
    investigations,
    logAuditEvent,
  } = useWorkspace();

  const [reportSearch, setReportSearch] = useState('');
  const [analystNotes, setAnalystNotes] = useState(
    'Preliminary financial evidence investigation dossier for Kaveri Textiles (synthetic demo). Two open critical signals require resolution: INV001 ₹5,000 bank variance and 3-hop circular transfer loop A→B→C→A.'
  );

  const reportId = `RPT-${activeWorkspace.id.toUpperCase()}-202611`;

  const networkSummary = useMemo(() => {
    const totalRecords = documents.reduce((acc, d) => acc + d.records.length, 0);
    const totalTransferVolume = transactionEdges.reduce((acc, e) => acc + (e.amount || 0), 0);
    const cycles = detectDirectedCycles(transactionEdges, 4);
    const corroboratedNodes = evidenceNodes.filter(
      (n) => n.verificationStatus === 'CORROBORATED'
    ).length;
    const reconciliationEdges = evidenceEdges.filter(
      (e) =>
        e.verificationStatus === 'CONTRADICTED' ||
        e.verificationStatus === 'REQUIRES_RECONCILIATION' ||
        e.verificationStatus === 'POSSIBLE_ANOMALY'
    ).length;

    return {
      totalRecords,
      totalTransferVolume,
      cyclesCount: cycles.length,
      corroboratedNodes,
      reconciliationEdges,
    };
  }, [documents, evidenceNodes, evidenceEdges, transactionEdges]);

  const buildReportPayload = () => ({
    reportId,
    generatedAt: new Date().toISOString(),
    disclaimer:
      'Internal analytical summary produced by EvidenceOS. Not a certified audit or legal verification.',
    isDemo: activeWorkspace.isDemo,
    businessEntity: activeWorkspace,
    documentsExamined: documents.map((d) => ({
      id: d.id,
      fileName: d.fileName,
      category: d.subcategory,
      verificationStatus: d.verificationStatus,
      recordsCount: d.records.length,
    })),
    findings,
    transactionNetworkSummary: {
      transactionNodesCount: transactionNodes.length,
      transactionEdgesCount: transactionEdges.length,
      totalTransferVolumeINR: networkSummary.totalTransferVolume,
      detectedCircularLoopsCount: networkSummary.cyclesCount,
    },
    evidenceProvenanceSummary: {
      evidenceNodesCount: evidenceNodes.length,
      evidenceEdgesCount: evidenceEdges.length,
      corroboratedEntitiesCount: networkSummary.corroboratedNodes,
      edgesRequiringReconciliationCount: networkSummary.reconciliationEdges,
      extractedRecordsCount: networkSummary.totalRecords,
    },
    investigationsCount: investigations.length,
    investigationNotes: analystNotes,
  });

  const handleExportJson = async () => {
    const payload = buildReportPayload();
    const blob = new Blob([JSON.stringify(payload, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${reportId}.json`;
    a.click();
    URL.revokeObjectURL(url);
    await logAuditEvent('user_modification', 'REPORT_EXPORT_JSON', reportId, 'EXPORTED', 'Exported investigation dossier JSON.');
  };

  const handleExportCsv = async () => {
    const headers = ['FindingID', 'Title', 'Severity', 'Status', 'AffectedEntity', 'AmountINR', 'Sources'];
    const rows = findings.map((f) => [
      f.id,
      `"${f.title.replace(/"/g, '""')}"`,
      f.severity,
      f.status,
      `"${f.affectedEntity.replace(/"/g, '""')}"`,
      f.affectedAmount ?? '',
      `"${f.sourceDocumentIds.join('; ')}"`,
    ]);
    const csv = [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `${reportId}_findings.csv`;
    a.click();
    URL.revokeObjectURL(url);
    await logAuditEvent('user_modification', 'REPORT_EXPORT_CSV', reportId, 'EXPORTED', 'Exported findings register CSV.');
  };

  const handlePrint = async () => {
    await logAuditEvent('user_modification', 'REPORT_PRINT', reportId, 'PRINTED', 'Triggered formatted print dossier.');
    window.print();
  };

  const filteredFindings = findings.filter(
    (f) =>
      !reportSearch.trim() ||
      f.title.toLowerCase().includes(reportSearch.toLowerCase()) ||
      f.reason.toLowerCase().includes(reportSearch.toLowerCase())
  );

  return (
    <div className="p-5 max-w-[1280px] mx-auto space-y-5">
      {/* Top Toolbar */}
      <div className="no-print flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#17231E]">Investigation Reports</h2>
          <p className="text-sm text-[#64746B] mt-0.5">
            Structured evidence intelligence &amp; transaction investigation dossier ready for JSON/CSV export or formatted print.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="relative">
            <Search className="w-3.5 h-3.5 text-[#64746B] absolute left-2.5 top-2.5" />
            <input
              type="text"
              value={reportSearch}
              onChange={(e) => setReportSearch(e.target.value)}
              placeholder="Filter report findings..."
              className="h-9 pl-8 pr-3 text-xs bg-white border border-[#DCE7DF] rounded-lg"
            />
          </div>
          <button
            type="button"
            onClick={handleExportJson}
            className="h-9 px-3.5 rounded-lg border border-[#DCE7DF] bg-white hover:bg-[#F0F5F1] text-xs font-semibold text-[#17231E] inline-flex items-center gap-1.5"
          >
            <Download className="w-3.5 h-3.5 text-[#176B45]" />
            <span>Export JSON</span>
          </button>
          <button
            type="button"
            onClick={handleExportCsv}
            className="h-9 px-3.5 rounded-lg border border-[#DCE7DF] bg-white hover:bg-[#F0F5F1] text-xs font-semibold text-[#17231E] inline-flex items-center gap-1.5"
          >
            <FileSpreadsheet className="w-3.5 h-3.5 text-[#176B45]" />
            <span>Export CSV</span>
          </button>
          <button
            type="button"
            onClick={handlePrint}
            className="h-9 px-3.5 rounded-lg bg-[#176B45] hover:bg-[#104B32] text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Printer className="w-3.5 h-3.5" />
            <span>Print Report</span>
          </button>
        </div>
      </div>

      {/* Formatted Printable Dossier */}
      <article className="bg-white border border-[#DCE7DF] rounded-xl p-6 space-y-6">
        {/* 1 & 2: Investigation ID & Business Entity */}
        <div className="pb-4 border-b border-[#DCE7DF] flex flex-wrap items-start justify-between gap-4">
          <div>
            <div className="font-mono-num text-xs text-[#176B45] font-semibold">
              {reportId} · {activeWorkspace.isDemo ? 'SYNTHETIC DEMO DOSSIER' : 'LIVE DOSSIER'}
            </div>
            <h3 className="font-display text-lg font-bold text-[#17231E] mt-1">
              {activeWorkspace.name} — Financial Fraud &amp; Evidence Investigation Dossier
            </h3>
            <div className="text-xs text-[#64746B] mt-1">
              {activeWorkspace.sector} · {activeWorkspace.location} · GSTIN {activeWorkspace.gstin} · Udyam {activeWorkspace.udyamId}
            </div>
          </div>
          <div className="text-right text-xs text-[#64746B] font-mono-num">
            <div>Generated: {new Date().toISOString().slice(0, 10)}</div>
            <div>Engine: EvidenceOS-Graph-v2.0</div>
          </div>
        </div>

        {/* 01: Documents Examined & Extracted Info */}
        <section className="space-y-2">
          <h4 className="font-display font-semibold text-sm text-[#17231E]">
            01. Documents Examined &amp; Extracted Records ({documents.length} files)
          </h4>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-2.5 text-xs">
            {documents.map((d) => (
              <div key={d.id} className="p-3 rounded-lg bg-[#FAFDFB] border border-[#DCE7DF]">
                <div className="flex justify-between gap-2 font-medium text-[#17231E]">
                  <span className="truncate">
                    <span className="font-mono-num text-[#176B45]">{d.id}</span> · {d.fileName}
                  </span>
                  <span className="shrink-0 font-semibold text-[#64746B]">{d.verificationStatus}</span>
                </div>
                <p className="text-[11px] text-[#64746B] mt-1">{d.extractedSummary}</p>
              </div>
            ))}
          </div>
        </section>

        {/* 02: Financial Findings, Contradictions & Graph Observations */}
        <section className="space-y-2">
          <h4 className="font-display font-semibold text-sm text-[#17231E]">
            02. Financial Findings, Contradictions &amp; Graph Observations ({filteredFindings.length})
          </h4>
          <div className="divide-y divide-[#DCE7DF] border border-[#DCE7DF] rounded-lg">
            {filteredFindings.map((f) => (
              <div key={f.id} className="p-3.5 text-xs space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-[#17231E]">
                    {f.id} — {f.title}
                  </span>
                  <span className="font-semibold text-[#DC4545]">{f.status}</span>
                </div>
                <p className="text-[#64746B]">{f.reason}</p>
                <div className="font-mono-num text-[11px] text-[#64746B]">
                  Rule: {f.detectionRule} · Sources: {f.sourceDocumentIds.join(', ')}
                </div>
              </div>
            ))}
          </div>
        </section>

        {/* 03 & 04: Transaction Activity & Evidence Provenance Summaries */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <section className="p-4 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF] text-xs space-y-1.5">
            <h4 className="font-display font-semibold text-sm text-[#17231E]">
              03. Transaction Activity &amp; Network Summary
            </h4>
            <div className="flex justify-between">
              <span className="text-[#64746B]">Traced Transfer Volume</span>
              <span className="font-mono-num font-bold text-[#104B32]">
                {formatINR(networkSummary.totalTransferVolume)}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64746B]">Connected Account &amp; Counterparty Nodes</span>
              <span className="font-mono-num font-bold text-[#17231E]">
                {transactionNodes.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64746B]">Directed Transfer Edges</span>
              <span className="font-mono-num">{transactionEdges.length}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64746B]">Circular Transfer Loops (≤4 hops)</span>
              <span className="font-mono-num font-semibold text-[#DC4545]">
                {networkSummary.cyclesCount}
              </span>
            </div>
          </section>

          <section className="p-4 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF] text-xs space-y-1.5">
            <h4 className="font-display font-semibold text-sm text-[#17231E]">
              04. Entity &amp; Evidence Provenance Summary
            </h4>
            <div className="flex justify-between">
              <span className="text-[#64746B]">Evidence Graph Entities</span>
              <span className="font-mono-num font-semibold text-[#17231E]">
                {evidenceNodes.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64746B]">Provenance &amp; Reconciliation Edges</span>
              <span className="font-mono-num font-semibold text-[#17231E]">
                {evidenceEdges.length}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64746B]">Corroborated Entities</span>
              <span className="font-mono-num font-semibold text-[#104B32]">
                {networkSummary.corroboratedNodes}
              </span>
            </div>
            <div className="flex justify-between">
              <span className="text-[#64746B]">Edges Flagged for Reconciliation</span>
              <span className="font-mono-num text-[#D99124] font-semibold">
                {networkSummary.reconciliationEdges}
              </span>
            </div>
          </section>
        </div>

        {/* 05: Investigation Notes & Non-Certification Disclaimer */}
        <section className="space-y-2">
          <h4 className="font-display font-semibold text-sm text-[#17231E]">
            05. Analyst Investigation Notes
          </h4>
          <textarea
            rows={3}
            value={analystNotes}
            onChange={(e) => setAnalystNotes(e.target.value)}
            className="w-full p-3 text-xs bg-[#FAFDFB] border border-[#DCE7DF] rounded-lg text-[#17231E] focus:outline-none focus:border-[#176B45]"
          />
          <p className="text-[11px] text-[#64746B]">
            Notice: This report is an internal financial evidence and transaction investigation summary.
            All findings represent evidence-backed analytical signals requiring human investigator verification.
          </p>
        </section>
      </article>
    </div>
  );
}
