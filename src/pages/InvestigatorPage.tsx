import React, { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  CheckCircle2,
  Cpu,
  ExternalLink,
  Globe,
  Layers,
  Loader2,
  Network,
  SearchCheck,
  Send,
  Wrench,
  Zap,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { InvestigationCardResponse } from '../types/evidenceos';
import { AgentId, MultiAgentRunResult } from '../types/multiAgent';
import { MultiAgentRunView } from '../components/investigator/MultiAgentRunView';

type InvestigatorMode = 'multi_agent' | 'deep_thinking' | 'fast_lite' | 'search_grounded';

const EXAMPLE_QUESTIONS = [
  'Why is invoice INV001 flagged and how do the SBI bank statement and payment receipt register conflict?',
  'Trace the circular transaction path and evaluate corroborating vs. missing evidence.',
  'Conduct a full multi-agent audit of Kaveri Textiles financial evidence and transaction anomalies.',
  "Why is Kumar's ₹5,000 cash balance unverified and what proof is required?",
  'Which financial records contradict each other across all submitted documents?',
  'Map all connected counterparties and bank transfers across the Evidence Graph.',
];

const PIPELINE_STAGES: Array<{ id: AgentId; step: number; name: string; subtitle: string }> = [
  { id: 'evidence_graph_analyst', step: 1, name: 'Evidence Graph Analyst', subtitle: 'BFS traversal & provenance' },
  { id: 'intelligence_analyst', step: 2, name: 'Intelligence Analyst', subtitle: 'Cross-source patterns' },
  { id: 'investigation_reasoner', step: 3, name: 'Investigation Reasoner', subtitle: 'Multi-hop pathfinding' },
  { id: 'verification_validator', step: 4, name: 'Verification Gate', subtitle: 'Anti-hallucination audit' },
  { id: 'recommendation_strategist', step: 5, name: 'Recommendations', subtitle: 'Prioritized actions' },
];

export function InvestigatorPage() {
  const {
    documents,
    findings,
    financialBaseline,
    investigations,
    addInvestigationResult,
    multiAgentRuns,
    addMultiAgentRun,
    activeWorkspace,
    getAuthHeaders,
    openDocumentInVerification,
    setGraphHighlight,
    setGraphMode,
    setActivePage,
  } = useWorkspace();

  const [queryInput, setQueryInput] = useState('');
  const [mode, setMode] = useState<InvestigatorMode>('multi_agent');
  const [loading, setLoading] = useState(false);
  const [activeStage, setActiveStage] = useState<AgentId | 'orchestrator' | null>(null);
  const [completedStages, setCompletedStages] = useState<Set<AgentId>>(new Set());
  const [progressMessage, setProgressMessage] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const buildCompactWorkspacePayload = () => ({
    businessId: activeWorkspace.id,
    documents: documents.map((d) => ({
      id: d.id,
      businessId: d.businessId,
      fileName: d.fileName,
      category: d.category,
      subcategory: d.subcategory,
      uploadDate: d.uploadDate,
      fileSize: d.fileSize,
      mimeType: d.mimeType,
      uploadStatus: d.uploadStatus,
      ocrStatus: d.ocrStatus,
      verificationStatus: d.verificationStatus,
      language: d.language,
      pageCount: d.pageCount,
      sha256Short: d.sha256Short,
      extractedSummary: d.extractedSummary,
      previewText: d.previewText.slice(0, 2500),
      isDemo: d.isDemo,
      records: d.records,
      completenessChecks: d.completenessChecks,
      internalConsistencyNotes: d.internalConsistencyNotes,
    })),
    findings: findings.map((f) => ({
      id: f.id,
      status: f.status,
      analystNote: f.analystNote,
    })),
    financialBaseline,
  });

  const runMultiAgentOrchestration = async (q: string) => {
    setActiveStage('evidence_graph_analyst');
    setCompletedStages(new Set());
    setProgressMessage('Initializing EvidenceOS 5-Agent Orchestrator...');

    const body = JSON.stringify({
      query: q,
      ...buildCompactWorkspacePayload(),
    });

    const stageOrder: AgentId[] = [
      'evidence_graph_analyst',
      'intelligence_analyst',
      'investigation_reasoner',
      'verification_validator',
      'recommendation_strategist',
    ];

    const markUpToStage = (stage: AgentId | 'orchestrator') => {
      setActiveStage(stage);
      if (stage === 'orchestrator') return;
      const idx = stageOrder.indexOf(stage);
      if (idx > 0) {
        setCompletedStages(new Set(stageOrder.slice(0, idx)));
      }
    };

    try {
      const res = await fetch('/api/v1/multi-agent/investigate/stream', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body,
      });

      if (!res.ok || !res.body) {
        // Fallback to standard JSON endpoint
        const fallbackRes = await fetch('/api/v1/multi-agent/investigate', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
          body,
        });
        const fallbackData = await fallbackRes.json();
        if (!fallbackRes.ok || !fallbackData.run) {
          throw new Error(fallbackData.error || `Multi-agent request failed (HTTP ${fallbackRes.status})`);
        }
        setCompletedStages(new Set(stageOrder));
        await addMultiAgentRun(fallbackData.run as MultiAgentRunResult);
        return;
      }

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let finalRun: MultiAgentRunResult | null = null;
      let streamError: string | null = null;

      while (true) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });

        const frames = buffer.split('\n\n');
        buffer = frames.pop() || '';

        for (const frame of frames) {
          const lines = frame.split('\n');
          let eventType = 'message';
          let dataLine = '';
          for (const line of lines) {
            if (line.startsWith('event:')) eventType = line.slice(6).trim();
            else if (line.startsWith('data:')) dataLine += line.slice(5).trim();
          }
          if (!dataLine) continue;
          try {
            const parsed = JSON.parse(dataLine);
            if (eventType === 'progress') {
              markUpToStage(parsed.stage);
              if (parsed.message) setProgressMessage(parsed.message);
            } else if (eventType === 'result' && parsed.run) {
              finalRun = parsed.run as MultiAgentRunResult;
              setCompletedStages(new Set(stageOrder));
            } else if (eventType === 'error') {
              streamError = parsed.error || 'Multi-agent stream failed.';
            }
          } catch {
            // Ignore malformed keepalive chunks
          }
        }
      }

      if (streamError) {
        throw new Error(streamError);
      }
      if (!finalRun) {
        throw new Error('Orchestrator stream closed before returning a validated result.');
      }

      await addMultiAgentRun(finalRun);
    } finally {
      setActiveStage(null);
      setProgressMessage(null);
    }
  };

  const runInvestigation = async (questionText: string) => {
    const q = questionText.trim();
    if (!q) return;

    setLoading(true);
    setErrorMsg(null);
    try {
      if (mode === 'multi_agent') {
        await runMultiAgentOrchestration(q);
        setQueryInput('');
        return;
      }

      const res = await fetch('/api/v1/investigations/default/query', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...getAuthHeaders() },
        body: JSON.stringify({
          businessId: activeWorkspace.id,
          query: q,
          mode,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || `Investigation request failed (HTTP ${res.status})`);
      }

      const card: InvestigationCardResponse = data.investigation;
      await addInvestigationResult(card);
      setQueryInput('');
    } catch (err) {
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Unable to complete AI investigation. Verify Gemini API connectivity.'
      );
    } finally {
      setLoading(false);
    }
  };

  const handleHighlightFromRun = (
    nodeIds: string[],
    edgeIds: string[],
    reasonLabel: string,
    useTransactionGraph?: boolean
  ) => {
    if (useTransactionGraph) {
      setGraphMode('transactions');
    } else {
      setGraphMode('evidence');
    }
    setGraphHighlight({
      nodeIds,
      edgeIds,
      reasonLabel,
      source: 'investigator',
    });
    setActivePage(useTransactionGraph ? 'transaction-investigation' : 'evidence-network');
  };

  return (
    <div className="p-5 max-w-[1400px] mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-wrap items-end justify-between gap-4">
        <div>
          <h2 className="font-display text-xl font-bold text-[#17231E]">
            Multi-Agent AI Investigator
          </h2>
          <p className="text-sm text-[#64746B] mt-0.5">
            Orchestrated 5-agent EvidenceOS intelligence pipeline grounded in the live evidence
            graph, extracted documents, findings, and deterministic verification gates.
          </p>
        </div>

        {/* Mode Selector */}
        <div className="inline-flex flex-wrap items-center p-1 bg-white border border-[#DCE7DF] rounded-xl gap-1">
          <button
            type="button"
            onClick={() => setMode('multi_agent')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              mode === 'multi_agent'
                ? 'bg-[#176B45] text-white'
                : 'text-[#64746B] hover:text-[#17231E]'
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>5-Agent Pipeline</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('deep_thinking')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              mode === 'deep_thinking'
                ? 'bg-[#176B45] text-white'
                : 'text-[#64746B] hover:text-[#17231E]'
            }`}
          >
            <Cpu className="w-3.5 h-3.5" />
            <span>Single-Agent Deep Thinking</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('fast_lite')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              mode === 'fast_lite'
                ? 'bg-[#176B45] text-white'
                : 'text-[#64746B] hover:text-[#17231E]'
            }`}
          >
            <Zap className="w-3.5 h-3.5" />
            <span>Flash-Lite</span>
          </button>
          <button
            type="button"
            onClick={() => setMode('search_grounded')}
            className={`px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap ${
              mode === 'search_grounded'
                ? 'bg-[#176B45] text-white'
                : 'text-[#64746B] hover:text-[#17231E]'
            }`}
          >
            <Globe className="w-3.5 h-3.5" />
            <span>Search Grounded</span>
          </button>
        </div>
      </div>

      {/* 5-Agent Architecture Strip (Always visible in Multi-Agent mode) */}
      {mode === 'multi_agent' && (
        <section className="bg-white border border-[#DCE7DF] rounded-xl p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <span className="font-semibold text-[#17231E]">
              Orchestrated Multi-Agent Workflow ({documents.length} workspace docs · {findings.length} findings connected)
            </span>
            {progressMessage ? (
              <span className="font-mono-num text-[11px] text-[#176B45] font-semibold inline-flex items-center gap-1.5">
                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                <span>{progressMessage}</span>
              </span>
            ) : (
              <span className="text-[11px] text-[#64746B]">
                Structured JSON handoffs · Provenance ID gate · Adaptive multi-hop expansion
              </span>
            )}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-5 gap-2">
            {PIPELINE_STAGES.map((stage) => {
              const isRunning = loading && activeStage === stage.id;
              const isDone = loading && completedStages.has(stage.id);
              return (
                <div
                  key={stage.id}
                  className={`p-2.5 rounded-lg border text-xs transition-colors ${
                    isRunning
                      ? 'border-[#176B45] bg-[#F0F5F1]'
                      : isDone
                        ? 'border-[#248451]/40 bg-[#FAFDFB]'
                        : 'border-[#DCE7DF] bg-[#FAFDFB]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-1">
                    <span className="font-mono-num text-[10px] font-bold text-[#176B45]">
                      AGENT {stage.step}
                    </span>
                    {isRunning ? (
                      <Loader2 className="w-3.5 h-3.5 text-[#176B45] animate-spin" />
                    ) : isDone ? (
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#248451]" />
                    ) : null}
                  </div>
                  <div className="font-semibold text-[#17231E] mt-0.5 truncate">{stage.name}</div>
                  <div className="text-[11px] text-[#64746B] truncate">{stage.subtitle}</div>
                </div>
              );
            })}
          </div>
        </section>
      )}

      {/* Query Composer + Suggested Investigative Prompts */}
      <section className="bg-white border border-[#DCE7DF] rounded-xl p-4 space-y-3">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            runInvestigation(queryInput);
          }}
          className="flex flex-col sm:flex-row gap-2.5"
        >
          <div className="relative flex-1">
            <SearchCheck className="w-4 h-4 text-[#176B45] absolute left-3.5 top-3" />
            <input
              type="text"
              value={queryInput}
              onChange={(e) => setQueryInput(e.target.value)}
              placeholder={
                mode === 'multi_agent'
                  ? 'Ask the 5-agent pipeline to investigate Kaveri Textiles evidence, contradictions, or graph paths...'
                  : 'Ask an investigative question (e.g., Why is invoice INV001 flagged? or Check RBI MSME lending norms)...'
              }
              className="w-full h-10 pl-10 pr-4 text-sm bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg text-[#17231E] placeholder:text-[#64746B] focus:outline-none focus:border-[#176B45] focus:bg-white"
            />
          </div>
          <button
            type="submit"
            disabled={loading || !queryInput.trim()}
            className="h-10 px-5 rounded-lg bg-[#176B45] hover:bg-[#104B32] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap shrink-0 transition-colors"
          >
            <Send className="w-3.5 h-3.5" />
            <span>
              {loading
                ? mode === 'multi_agent'
                  ? 'Running 5 Agents...'
                  : 'Investigating...'
                : mode === 'multi_agent'
                  ? 'Run 5-Agent Investigation'
                  : 'Run Investigation'}
            </span>
          </button>
        </form>

        <div className="flex flex-wrap items-center gap-1.5 pt-1">
          <span className="text-[11px] font-medium text-[#64746B] mr-1">Example prompts:</span>
          {EXAMPLE_QUESTIONS.map((q) => (
            <button
              key={q}
              type="button"
              disabled={loading}
              onClick={() => {
                setQueryInput(q);
                runInvestigation(q);
              }}
              className="px-2.5 py-1 rounded-md border border-[#DCE7DF] bg-[#F7FAF8] hover:border-[#176B45] hover:bg-[#F0F5F1] text-[11px] text-[#17231E] transition-colors"
            >
              {q}
            </button>
          ))}
        </div>

        {errorMsg && (
          <div className="p-3 rounded-lg bg-[#FEF2F2] border border-[#DC4545]/30 text-xs text-[#DC4545] flex items-start gap-2">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}
      </section>

      {/* Orchestrated Multi-Agent Run Results */}
      {multiAgentRuns.length > 0 && (
        <section className="space-y-4">
          <div className="flex items-center justify-between text-xs">
            <span className="font-display font-semibold text-sm text-[#17231E]">
              Orchestrated Multi-Agent Runs ({multiAgentRuns.length})
            </span>
            <span className="text-[#64746B]">
              Select any agent tab on a run card to inspect structured JSON outputs & validation audit
            </span>
          </div>
          {multiAgentRuns.map((run) => (
            <MultiAgentRunView
              key={run.runId}
              run={run}
              onOpenDocument={openDocumentInVerification}
              onHighlightGraph={handleHighlightFromRun}
            />
          ))}
        </section>
      )}

      {/* Single-Agent Investigation Cards (when executed via Deep Thinking / Flash-Lite / Search Grounded) */}
      {investigations.length > 0 && (
        <section className="space-y-4">
          <div className="font-display font-semibold text-sm text-[#17231E]">
            Single-Agent Tool-Calling Investigations ({investigations.length})
          </div>
          {investigations.map((card) => (
            <article
              key={card.id}
              className="bg-white border border-[#DCE7DF] rounded-xl overflow-hidden"
            >
              {/* Card Header */}
              <div className="px-5 py-3.5 border-b border-[#DCE7DF] bg-[#F7FAF8] flex flex-wrap items-center justify-between gap-2">
                <div>
                  <div className="text-[11px] text-[#64746B] font-mono-num flex items-center gap-2">
                    <span>{card.id}</span>
                    <span>·</span>
                    <span>{card.modelUsed}</span>
                    {card.thinkingMode && (
                      <>
                        <span>·</span>
                        <span className="text-[#176B45] font-semibold">High Thinking</span>
                      </>
                    )}
                    {card.searchGrounded && (
                      <>
                        <span>·</span>
                        <span className="text-[#176B45] font-semibold">Google Search Grounded</span>
                      </>
                    )}
                  </div>
                  <h3 className="font-display font-semibold text-[15px] text-[#17231E] mt-0.5">
                    {card.query}
                  </h3>
                </div>

                <div className="flex items-center gap-3 text-xs">
                  <span
                    className={`font-semibold uppercase tracking-wide text-[11px] ${
                      card.riskLevel === 'high'
                        ? 'text-[#DC4545]'
                        : card.riskLevel === 'elevated'
                          ? 'text-[#D99124]'
                          : 'text-[#248451]'
                    }`}
                  >
                    Signal Level: {card.riskLevel}
                  </span>
                  {card.highlightedNodeIds.length > 0 && (
                    <button
                      type="button"
                      onClick={() => {
                        setGraphHighlight({
                          nodeIds: card.highlightedNodeIds,
                          edgeIds: [],
                          reasonLabel: `Investigator focus: ${card.query}`,
                          source: 'investigator',
                        });
                        setActivePage('overview');
                      }}
                      className="px-2.5 py-1 rounded-lg border border-[#DCE7DF] bg-white hover:border-[#176B45] text-[#176B45] font-semibold inline-flex items-center gap-1"
                    >
                      <Network className="w-3.5 h-3.5" />
                      <span>Highlight on Graph</span>
                    </button>
                  )}
                </div>
              </div>

              {/* Card Body */}
              <div className="p-5 space-y-4">
                <p className="text-sm text-[#17231E] leading-relaxed whitespace-pre-line">
                  {card.summary}
                </p>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  <div className="p-3.5 rounded-lg bg-[#FAFDFB] border border-[#DCE7DF] space-y-2">
                    <div className="text-xs font-semibold text-[#104B32] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 text-[#248451]" />
                      <span>Verified Evidence Facts</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-[#17231E]">
                      {card.verifiedFacts.map((fact, idx) => (
                        <li key={idx} className="leading-relaxed">
                          • {fact}
                        </li>
                      ))}
                    </ul>
                  </div>

                  <div className="p-3.5 rounded-lg bg-[#FAFDFB] border border-[#DCE7DF] space-y-2">
                    <div className="text-xs font-semibold text-[#17231E] flex items-center gap-1.5">
                      <AlertCircle className="w-3.5 h-3.5 text-[#D99124]" />
                      <span>Evidence Gaps & Explicit Assumptions</span>
                    </div>
                    <ul className="space-y-1.5 text-xs text-[#64746B]">
                      {card.assumptionsAndGaps.map((gap, idx) => (
                        <li key={idx} className="leading-relaxed">
                          • {gap}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                {card.toolTraces.length > 0 && (
                  <div className="pt-3 border-t border-[#DCE7DF] space-y-2">
                    <div className="text-xs font-semibold text-[#17231E] flex items-center gap-1.5">
                      <Wrench className="w-3.5 h-3.5 text-[#176B45]" />
                      <span>Evidence Tools Invoked ({card.toolTraces.length})</span>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      {card.toolTraces.map((trace, i) => (
                        <div
                          key={i}
                          className="p-2.5 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF] text-[11px]"
                        >
                          <div className="font-mono-num font-semibold text-[#104B32]">
                            {trace.toolName}({JSON.stringify(trace.arguments)})
                          </div>
                          <div className="text-[#64746B] mt-0.5">{trace.resultSummary}</div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {card.groundingSources && card.groundingSources.length > 0 && (
                  <div className="pt-3 border-t border-[#DCE7DF] space-y-1.5">
                    <div className="text-xs font-semibold text-[#17231E] flex items-center gap-1.5">
                      <BookOpen className="w-3.5 h-3.5 text-[#176B45]" />
                      <span>Google Search Grounding Citations</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      {card.groundingSources.map((src, idx) => (
                        <a
                          key={idx}
                          href={src.uri}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 text-xs text-[#176B45] hover:underline bg-[#F0F5F1] px-2.5 py-1 rounded-md border border-[#DCE7DF]"
                        >
                          <span>{src.title}</span>
                          <ExternalLink className="w-3 h-3" />
                        </a>
                      ))}
                    </div>
                  </div>
                )}

                {card.citedDocumentIds.length > 0 && (
                  <div className="pt-3 border-t border-[#DCE7DF] flex flex-wrap items-center justify-between gap-2 text-xs">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="text-[#64746B] font-medium">Cited Documents:</span>
                      {card.citedDocumentIds.map((docId) => (
                        <button
                          key={docId}
                          type="button"
                          onClick={() => openDocumentInVerification(docId)}
                          className="font-mono-num font-semibold text-[#176B45] hover:underline inline-flex items-center gap-0.5"
                        >
                          {docId}
                          <ExternalLink className="w-3 h-3" />
                        </button>
                      ))}
                    </div>
                    <span className="text-[11px] text-[#64746B]">
                      EvidenceOS AI Investigator never makes lending decisions or declares fraud without authoritative proof.
                    </span>
                  </div>
                )}
              </div>
            </article>
          ))}
        </section>
      )}

      {/* Empty State */}
      {multiAgentRuns.length === 0 && investigations.length === 0 && (
        <div className="bg-white border border-[#DCE7DF] rounded-xl p-10 text-center space-y-2">
          <Layers className="w-8 h-8 text-[#176B45] mx-auto" />
          <div className="font-display font-semibold text-sm text-[#17231E]">
            Ready to Run Orchestrated Multi-Agent Investigation
          </div>
          <p className="text-xs text-[#64746B] max-w-lg mx-auto leading-relaxed">
            Select an example prompt above or ask a custom question. Agent 1 traverses the actual
            EvidenceOS graph, Agent 2 correlates cross-source patterns, Agent 3 performs multi-hop
            reasoning, Agent 4 audits provenance and blocks unsupported claims, and Agent 5 outputs
            prioritized, document-linked actions.
          </p>
        </div>
      )}
    </div>
  );
}
