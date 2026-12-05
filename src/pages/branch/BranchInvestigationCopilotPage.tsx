import React, { useState } from 'react';
import {
  Bot,
  CheckCircle2,
  Compass,
  HelpCircle,
  Send,
  ShieldAlert,
  Sparkles,
} from 'lucide-react';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

const SUGGESTED_QUESTIONS = [
  'Which accounts are most suspicious in this branch?',
  'Why was account ACC-CBE-0020 flagged?',
  'Explain the circular transaction ring involving ACC-CBE-0093.',
  'Show the evidence behind alert ALT-CBE-0001.',
  'What should an investigator check next for ACC-CBE-0007 and MER-CBE-019?',
];

interface CopilotResult {
  answerMarkdown: string;
  citedAccountIds: string[];
  citedTransactionIds: string[];
  citedAlertIds: string[];
  verifiedFacts: string[];
  riskIndicators: string[];
  investigativeHypotheses: string[];
  recommendedActions: string[];
  modelUsed: string;
}

export function BranchInvestigationCopilotPage() {
  const {
    alerts,
    navigateToAccountInvestigation,
    setInspectedTransactionId,
    setInspectedAlert,
  } = useBranchIntelligence();

  const [question, setQuestion] = useState<string>(SUGGESTED_QUESTIONS[0]);
  const [loading, setLoading] = useState<boolean>(false);
  const [result, setResult] = useState<CopilotResult | null>(null);

  const runCopilotQuery = async (qText: string) => {
    const trimmed = qText.trim();
    if (!trimmed) return;
    try {
      setLoading(true);
      const res = await fetch('/api/v1/branch/copilot', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: trimmed }),
      });
      if (res.ok) {
        const data = await res.json();
        setResult(data);
      }
    } finally {
      setLoading(false);
    }
  };

  React.useEffect(() => {
    runCopilotQuery(SUGGESTED_QUESTIONS[0]);
  }, []);

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Header */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
            GROUNDED AI INVESTIGATION COPILOT • ZERO-FABRICATION EVIDENCE SYNTHESIS
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2 mt-0.5">
            <Bot className="w-5 h-5 text-emerald-400" />
            <span>EvidenceOS Financial Crime Investigation Copilot</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5 max-w-3xl">
            Answers investigator queries strictly using retrieved branch records, deterministic
            graph topology, and verified transaction IDs. Distinguishes facts, risk indicators, and
            hypotheses without making autonomous legal guilt declarations.
          </p>
        </div>
      </div>

      {/* Query Prompt Box & Suggested Questions */}
      <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runCopilotQuery(question);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <input
            type="text"
            value={question}
            onChange={(e) => setQuestion(e.target.value)}
            placeholder="Ask an investigation question about Coimbatore Rural Bank – Demo Branch..."
            className="flex-1 h-10 px-3.5 rounded-lg bg-slate-900 border border-slate-700 text-xs text-white placeholder:text-slate-400 focus:outline-none focus:border-emerald-500"
          />
          <button
            type="submit"
            disabled={loading}
            className="h-10 px-5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-50 text-white text-xs font-bold inline-flex items-center justify-center gap-2 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>{loading ? 'Analysing Ledger Evidence...' : 'Investigate with Copilot'}</span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-mono text-slate-400 mr-1">Suggested Queries:</span>
          {SUGGESTED_QUESTIONS.map((sq, i) => (
            <button
              key={i}
              type="button"
              onClick={() => {
                setQuestion(sq);
                runCopilotQuery(sq);
              }}
              className="px-2.5 py-1 rounded-lg bg-[#0A0F1D] hover:bg-slate-800 border border-slate-800 text-[11px] text-emerald-400 transition-colors cursor-pointer"
            >
              {sq}
            </button>
          ))}
        </div>
      </div>

      {loading && (
        <div className="p-10 rounded-xl bg-[#0F172A] border border-slate-800 text-center space-y-2">
          <div className="w-7 h-7 border-2 border-emerald-500 border-t-transparent rounded-full animate-spin mx-auto" />
          <div className="text-xs font-mono text-slate-300">
            Retrieving branch records, alerts, and graph paths for grounded synthesis...
          </div>
        </div>
      )}

      {!loading && result && (
        <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
          {/* Left 2 Columns: Copilot Response & Facts vs Indicators vs Hypotheses */}
          <div className="lg:col-span-2 space-y-4">
            <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
              <div className="flex items-center justify-between border-b border-slate-800 pb-2.5">
                <span className="text-xs font-mono font-semibold text-emerald-400 flex items-center gap-1.5">
                  <Sparkles className="w-4 h-4" />
                  <span>Grounded Copilot Narrative Synthesis</span>
                </span>
                <span className="text-[11px] font-mono text-slate-400">
                  Engine: {result.modelUsed}
                </span>
              </div>

              <div className="text-xs text-slate-200 whitespace-pre-wrap leading-relaxed font-sans">
                {result.answerMarkdown}
              </div>
            </div>

            {/* Structured Fact / Indicator / Hypothesis Separation */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-2 text-xs">
                <div className="font-semibold text-emerald-400 flex items-center gap-1.5">
                  <CheckCircle2 className="w-4 h-4" />
                  <span>1. Verified Ledger Facts</span>
                </div>
                {result.verifiedFacts.map((f, i) => (
                  <div key={i} className="p-2.5 rounded bg-[#0A0F1D] border border-slate-800 text-slate-300">
                    {f}
                  </div>
                ))}
              </div>

              <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-2 text-xs">
                <div className="font-semibold text-red-400 flex items-center gap-1.5">
                  <ShieldAlert className="w-4 h-4" />
                  <span>2. Deterministic Risk Indicators</span>
                </div>
                {result.riskIndicators.map((r, i) => (
                  <div key={i} className="p-2.5 rounded bg-[#0A0F1D] border border-red-950 text-slate-300">
                    {r}
                  </div>
                ))}
              </div>
            </div>
          </div>

          {/* Right Column: Cited Evidence Links & Recommended Investigator Actions */}
          <div className="space-y-4">
            <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3 text-xs">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <Compass className="w-4 h-4 text-emerald-400" />
                <span>Recommended Next Investigative Actions</span>
              </div>
              <div className="space-y-2">
                {result.recommendedActions.map((act, i) => (
                  <div
                    key={i}
                    className="p-2.5 rounded-lg bg-[#0A0F1D] border border-slate-800 text-slate-200"
                  >
                    <span className="font-mono text-emerald-400 font-bold mr-1.5">
                      Step {i + 1}:
                    </span>
                    {act}
                  </div>
                ))}
              </div>
            </div>

            <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3 text-xs">
              <div className="font-semibold text-white flex items-center gap-1.5">
                <HelpCircle className="w-4 h-4 text-amber-400" />
                <span>Investigative Hypotheses (Requires Human Verification)</span>
              </div>
              {result.investigativeHypotheses.map((hyp, i) => (
                <div
                  key={i}
                  className="p-2.5 rounded-lg bg-[#0A0F1D] border border-amber-900/40 text-slate-300"
                >
                  {hyp}
                </div>
              ))}
            </div>

            {/* Clickable Cited Entities */}
            <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3 text-xs">
              <div className="font-semibold text-white">
                Cited Evidence Records (Click to Inspect)
              </div>

              <div>
                <div className="text-[11px] font-mono text-slate-400 mb-1">
                  Cited Accounts ({result.citedAccountIds.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.citedAccountIds.map((accId) => (
                    <button
                      key={accId}
                      type="button"
                      onClick={() => navigateToAccountInvestigation(accId)}
                      className="px-2 py-1 rounded bg-slate-900 hover:bg-emerald-950 border border-slate-700 font-mono text-[11px] text-emerald-400"
                    >
                      {accId}
                    </button>
                  ))}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-mono text-slate-400 mb-1">
                  Cited Alerts ({result.citedAlertIds.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.citedAlertIds.map((alId) => {
                    const found = alerts.find((a) => a.alert_id === alId);
                    return (
                      <button
                        key={alId}
                        type="button"
                        onClick={() => found && setInspectedAlert(found)}
                        className="px-2 py-1 rounded bg-red-950/60 hover:bg-red-900/60 border border-red-800 font-mono text-[11px] text-red-300"
                      >
                        {alId}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div>
                <div className="text-[11px] font-mono text-slate-400 mb-1">
                  Cited Transactions ({result.citedTransactionIds.length})
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {result.citedTransactionIds.slice(0, 12).map((txId) => (
                    <button
                      key={txId}
                      type="button"
                      onClick={() => setInspectedTransactionId(txId)}
                      className="px-2 py-1 rounded bg-slate-900 hover:bg-slate-800 border border-slate-800 font-mono text-[11px] text-slate-300"
                    >
                      {txId}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
