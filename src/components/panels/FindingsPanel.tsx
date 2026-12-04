import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  ClipboardCheck,
  ExternalLink,
  FileSearch,
  Info,
  Layers,
  ShieldAlert,
  UploadCloud,
} from 'lucide-react';
import { useWorkspace } from '../../context/WorkspaceContext';
import { formatINR } from '../../utils/financialEngines';
import { FindingStatus, VerificationFinding } from '../../types/evidenceos';

export function FindingsPanel() {
  const {
    findings,
    selectedFindingId,
    selectFindingAndHighlight,
    openDocumentInVerification,
    setActivePage,
    updateFindingReview,
  } = useWorkspace();

  const [statusTab, setStatusTab] = useState<'open' | 'Critical' | 'resolved' | 'all'>('open');
  const [expandedResolveId, setExpandedResolveId] = useState<string | null>(null);
  const [checkedSteps, setCheckedSteps] = useState<Record<string, boolean>>({});
  const [resolutionNotes, setResolutionNotes] = useState<Record<string, string>>({});
  const [recentClearedMsg, setRecentClearedMsg] = useState<string | null>(null);
  const [savingId, setSavingId] = useState<string | null>(null);

  const openFindings = findings.filter((f) => f.status !== 'Resolved');
  const resolvedFindings = findings.filter((f) => f.status === 'Resolved');
  const criticalCount = openFindings.filter((f) => f.severity === 'Critical').length;

  const visibleFindings = findings.filter((f) => {
    if (statusTab === 'open') return f.status !== 'Resolved';
    if (statusTab === 'resolved') return f.status === 'Resolved';
    if (statusTab === 'Critical') return f.severity === 'Critical' && f.status !== 'Resolved';
    return true;
  });

  const toggleStep = (findingId: string, stepIdx: number) => {
    const key = `${findingId}:${stepIdx}`;
    setCheckedSteps((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  const handlePrimaryAction = (finding: VerificationFinding) => {
    const guide = finding.resolutionGuide;
    if (!guide) {
      openDocumentInVerification(finding.sourceDocumentIds[0] || 'DOC001');
      return;
    }
    if (guide.primaryActionTarget === 'document-verification') {
      openDocumentInVerification(guide.primaryDocumentId || finding.sourceDocumentIds[0] || 'DOC001');
    } else if (guide.primaryActionTarget === 'document-upload') {
      setActivePage('document-upload');
    } else {
      setActivePage('ai-investigator');
    }
  };

  const handleClearManualReview = async (finding: VerificationFinding) => {
    setSavingId(finding.id);
    const customNote = (resolutionNotes[finding.id] || '').trim();
    const note =
      customNote ||
      `Manual review cleared by analyst after verifying ${finding.resolutionGuide?.requiredProof || finding.sourceDocumentIds.join(', ')}.`;

    try {
      await updateFindingReview(finding.id, 'Resolved' as FindingStatus, note);
      setExpandedResolveId(null);
      setRecentClearedMsg(
        `${finding.id} cleared & marked Resolved. ${finding.severity === 'Critical' ? 'Evidence verification status updated.' : 'Logged in Audit Trail.'}`
      );
    } finally {
      setSavingId(null);
    }
  };

  return (
    <section className="bg-white border border-[#DCE7DF] rounded-xl overflow-hidden flex flex-col">
      {/* Panel Header */}
      <div className="px-4 py-3 border-b border-[#DCE7DF] flex flex-wrap items-center justify-between gap-2 bg-white">
        <div className="min-w-0">
          <h2 className="font-display font-semibold text-[14px] text-[#17231E] leading-tight">
            Findings & Evidence Alerts
          </h2>
          <p className="text-[11px] text-[#64746B] mt-0.5">
            {openFindings.length} open ({criticalCount} critical) · {resolvedFindings.length} cleared
          </p>
        </div>

        <div className="inline-flex items-center p-0.5 bg-[#F0F5F1] border border-[#DCE7DF] rounded-lg shrink-0">
          {(
            [
              { id: 'open', label: `Open (${openFindings.length})` },
              { id: 'Critical', label: 'Critical' },
              { id: 'resolved', label: `Cleared (${resolvedFindings.length})` },
              { id: 'all', label: 'All' },
            ] as const
          ).map((tab) => (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStatusTab(tab.id)}
              className={`px-2 py-0.5 text-[11px] font-medium rounded-md transition-colors ${
                statusTab === tab.id
                  ? 'bg-white text-[#104B32] font-semibold'
                  : 'text-[#64746B] hover:text-[#17231E]'
              }`}
            >
              {tab.label}
            </button>
          ))}
        </div>
      </div>

      {/* Confirmation Banner when a Manual Review is Cleared */}
      {recentClearedMsg && (
        <div className="px-3.5 py-2 bg-[#F0F5F1] border-b border-[#DCE7DF] flex items-center justify-between gap-2 text-[11px] text-[#104B32]">
          <div className="flex items-center gap-1.5 min-w-0">
            <CheckCircle2 className="w-3.5 h-3.5 text-[#248451] shrink-0" />
            <span className="truncate font-medium">{recentClearedMsg}</span>
          </div>
          <button
            type="button"
            onClick={() => setRecentClearedMsg(null)}
            className="text-[10px] font-semibold text-[#176B45] hover:underline shrink-0"
          >
            Dismiss
          </button>
        </div>
      )}

      {/* Findings List */}
      <div className="divide-y divide-[#DCE7DF] max-h-[420px] overflow-y-auto">
        {visibleFindings.length === 0 ? (
          <div className="p-5 text-center space-y-1.5">
            <CheckCircle2 className="w-6 h-6 text-[#248451] mx-auto" />
            <div className="text-xs font-semibold text-[#17231E]">
              {statusTab === 'open' || statusTab === 'Critical'
                ? 'All manual reviews in this view have been cleared'
                : 'No findings match this filter'}
            </div>
            {statusTab === 'open' && resolvedFindings.length > 0 && (
              <button
                type="button"
                onClick={() => setStatusTab('resolved')}
                className="text-[11px] font-semibold text-[#176B45] hover:underline"
              >
                View {resolvedFindings.length} cleared finding(s)
              </button>
            )}
          </div>
        ) : (
          visibleFindings.map((finding) => {
            const isSelected = selectedFindingId === finding.id;
            const isResolved = finding.status === 'Resolved';
            const isGuideOpen = expandedResolveId === finding.id;
            const guide = finding.resolutionGuide;

            return (
              <div
                key={finding.id}
                onClick={() => selectFindingAndHighlight(finding)}
                role="button"
                tabIndex={0}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    selectFindingAndHighlight(finding);
                  }
                }}
                className={`p-3.5 text-left transition-colors cursor-pointer ${
                  isSelected ? 'bg-[#F0F5F1]/75' : 'bg-white hover:bg-[#F7FAF8]'
                }`}
              >
                {/* Title + Severity Row */}
                <div className="flex items-start justify-between gap-2">
                  <div className="flex items-start gap-2 min-w-0">
                    {isResolved ? (
                      <CheckCircle2 className="w-4 h-4 text-[#248451] shrink-0 mt-0.5" />
                    ) : finding.severity === 'Critical' ? (
                      <ShieldAlert className="w-4 h-4 text-[#DC4545] shrink-0 mt-0.5" />
                    ) : finding.severity === 'Warning' ? (
                      <AlertCircle className="w-4 h-4 text-[#D99124] shrink-0 mt-0.5" />
                    ) : (
                      <Info className="w-4 h-4 text-[#176B45] shrink-0 mt-0.5" />
                    )}
                    <div className="min-w-0">
                      <div className="text-[13px] font-semibold text-[#17231E] leading-snug">
                        {finding.title}
                      </div>
                      <div className="text-[11px] text-[#64746B] mt-0.5 flex flex-wrap items-center gap-x-1.5">
                        <span>{finding.affectedEntity}</span>
                        <span aria-hidden="true">·</span>
                        <span
                          className={`font-semibold ${
                            isResolved
                              ? 'text-[#248451]'
                              : finding.severity === 'Critical'
                                ? 'text-[#DC4545]'
                                : finding.severity === 'Warning'
                                  ? 'text-[#D99124]'
                                  : 'text-[#176B45]'
                          }`}
                        >
                          {finding.status}
                        </span>
                      </div>
                    </div>
                  </div>
                </div>

                {/* Explicit Numeric Comparison when available */}
                {finding.comparison && (
                  <div className="mt-2.5 grid grid-cols-3 gap-2 px-2.5 py-2 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF] text-[11px]">
                    <div>
                      <div className="text-[#64746B] truncate">{finding.comparison.labelA}</div>
                      <div className="font-mono-num font-semibold text-[#17231E] mt-0.5">
                        {formatINR(finding.comparison.valueA)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#64746B] truncate">{finding.comparison.labelB}</div>
                      <div className="font-mono-num font-semibold text-[#17231E] mt-0.5">
                        {formatINR(finding.comparison.valueB)}
                      </div>
                    </div>
                    <div>
                      <div className="text-[#64746B]">Difference</div>
                      <div className="font-mono-num font-semibold text-[#DC4545] mt-0.5">
                        {formatINR(finding.comparison.difference)}
                      </div>
                    </div>
                  </div>
                )}

                {/* Reason for detection */}
                <p className="mt-2 text-xs text-[#64746B] leading-relaxed">{finding.reason}</p>

                {/* Resolved Note Preview */}
                {isResolved && finding.analystNote && (
                  <div className="mt-2 px-2.5 py-1.5 rounded-md bg-[#F0F5F1] border border-[#248451]/25 text-[11px] text-[#104B32]">
                    <span className="font-semibold">Resolution logged: </span>
                    {finding.analystNote}
                  </div>
                )}

                {/* Footer Actions */}
                <div
                  className="mt-2.5 flex flex-wrap items-center justify-between gap-2 text-[11px]"
                  onClick={(e) => e.stopPropagation()}
                >
                  <div className="text-[#64746B] font-mono-num truncate">
                    Sources: {finding.sourceDocumentIds.join(', ')}
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <button
                      type="button"
                      onClick={() =>
                        openDocumentInVerification(finding.sourceDocumentIds[0] || 'DOC001')
                      }
                      className="inline-flex items-center gap-1 font-medium text-[#64746B] hover:text-[#17231E] transition-colors"
                    >
                      <span>Evidence</span>
                      <ExternalLink className="w-3 h-3" />
                    </button>

                    {!isResolved && (
                      <button
                        type="button"
                        onClick={() =>
                          setExpandedResolveId(isGuideOpen ? null : finding.id)
                        }
                        className="inline-flex items-center gap-1 px-2.5 py-1 rounded-md border border-[#176B45] bg-[#F0F5F1] hover:bg-[#176B45] text-[#104B32] hover:text-white font-semibold transition-colors"
                      >
                        <ClipboardCheck className="w-3 h-3" />
                        <span>{isGuideOpen ? 'Hide Guide' : 'How to Resolve'}</span>
                        {isGuideOpen ? (
                          <ChevronUp className="w-3 h-3" />
                        ) : (
                          <ChevronDown className="w-3 h-3" />
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Step-by-Step Resolution Guide & Clear Manual Review Workflow */}
                {!isResolved && isGuideOpen && (
                  <div
                    onClick={(e) => e.stopPropagation()}
                    className="mt-3 p-3 rounded-lg bg-white border border-[#176B45]/40 space-y-3 text-xs"
                  >
                    <div>
                      <div className="font-semibold text-[#104B32] text-[12px]">
                        How to Clear This Manual Review
                      </div>
                      {guide && (
                        <p className="text-[11px] text-[#64746B] mt-0.5 leading-relaxed">
                          <strong className="text-[#17231E]">Required proof:</strong>{' '}
                          {guide.requiredProof}
                        </p>
                      )}
                    </div>

                    {/* Interactive Checklist Steps */}
                    {guide && guide.steps.length > 0 && (
                      <div className="space-y-1.5">
                        {guide.steps.map((step, idx) => {
                          const key = `${finding.id}:${idx}`;
                          const isChecked = Boolean(checkedSteps[key]);
                          return (
                            <label
                              key={idx}
                              className="flex items-start gap-2 cursor-pointer text-[11px] text-[#17231E]"
                            >
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => toggleStep(finding.id, idx)}
                                className="mt-0.5 rounded border-[#DCE7DF] text-[#176B45] focus:ring-[#176B45]"
                              />
                              <span className={isChecked ? 'line-through text-[#64746B]' : ''}>
                                {step}
                              </span>
                            </label>
                          );
                        })}
                      </div>
                    )}

                    {/* Quick Action Shortcuts */}
                    <div className="flex flex-wrap items-center gap-1.5 pt-1">
                      <button
                        type="button"
                        onClick={() => handlePrimaryAction(finding)}
                        className="px-2.5 py-1.5 rounded-md bg-[#F0F5F1] border border-[#DCE7DF] hover:border-[#176B45] text-[11px] font-semibold text-[#104B32] inline-flex items-center gap-1.5 transition-colors"
                      >
                        {guide?.primaryActionTarget === 'document-upload' ? (
                          <UploadCloud className="w-3.5 h-3.5 text-[#176B45]" />
                        ) : (
                          <FileSearch className="w-3.5 h-3.5 text-[#176B45]" />
                        )}
                        <span>{guide?.primaryActionLabel || 'Inspect Document'}</span>
                      </button>

                      <button
                        type="button"
                        onClick={() => setActivePage('ai-investigator')}
                        className="px-2.5 py-1.5 rounded-md bg-white border border-[#DCE7DF] hover:border-[#176B45] text-[11px] font-medium text-[#17231E] inline-flex items-center gap-1 transition-colors"
                      >
                        <Layers className="w-3.5 h-3.5 text-[#176B45]" />
                        <span>Ask 5-Agent AI</span>
                      </button>
                    </div>

                    {/* Resolution Note & Clear Button */}
                    <div className="pt-2 border-t border-[#DCE7DF] space-y-2">
                      <div>
                        <label
                          htmlFor={`resolve-note-${finding.id}`}
                          className="block text-[11px] font-medium text-[#17231E] mb-1"
                        >
                          Resolution / Verification Note (logged to Audit Trail)
                        </label>
                        <input
                          id={`resolve-note-${finding.id}`}
                          type="text"
                          value={resolutionNotes[finding.id] || ''}
                          onChange={(e) =>
                            setResolutionNotes((prev) => ({
                              ...prev,
                              [finding.id]: e.target.value,
                            }))
                          }
                          placeholder="e.g., Verified signed receipt / uploaded missing proof..."
                          className="w-full h-8 px-2.5 text-[11px] bg-[#F7FAF8] border border-[#DCE7DF] rounded-md text-[#17231E] placeholder:text-[#64746B] focus:outline-none focus:border-[#176B45] focus:bg-white"
                        />
                      </div>

                      <div className="flex items-center justify-between gap-2">
                        <span className="text-[10px] text-[#64746B] leading-tight">
                          {guide?.clearingEffect || 'Clears this alert from Open queue.'}
                        </span>
                        <button
                          type="button"
                          disabled={savingId === finding.id}
                          onClick={() => handleClearManualReview(finding)}
                          className="px-3 py-1.5 rounded-md bg-[#176B45] hover:bg-[#104B32] disabled:opacity-60 text-white text-[11px] font-semibold inline-flex items-center gap-1 shrink-0 transition-colors"
                        >
                          <CheckCircle2 className="w-3.5 h-3.5" />
                          <span>
                            {savingId === finding.id ? 'Clearing...' : 'Clear Manual Review'}
                          </span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}
              </div>
            );
          })
        )}
      </div>
    </section>
  );
}
