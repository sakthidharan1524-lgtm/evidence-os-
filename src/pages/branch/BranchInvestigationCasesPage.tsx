import React, { useState } from 'react';
import {
  Clock,
  FilePlus2,
  FolderKanban,
  MessageSquarePlus,
  Network,
  UserCheck,
} from 'lucide-react';
import { InvestigationCaseRecord, RiskLevel } from '../../../shared/branchIntelligenceTypes';
import { useBranchIntelligence } from '../../context/BranchIntelligenceContext';

const CASE_STATUSES: InvestigationCaseRecord['status'][] = [
  'Open',
  'Under Review',
  'Escalated',
  'Resolved',
  'Closed',
];

export function BranchInvestigationCasesPage() {
  const {
    cases,
    alerts,
    navigateToAccountInvestigation,
    navigateToNetworkGraph,
    setInspectedAlert,
    setInspectedTransactionId,
    handleCreateCustomCase,
    handleUpdateCaseStatus,
    handleAddCaseNote,
  } = useBranchIntelligence();

  const [selectedCaseId, setSelectedCaseId] = useState<string>(cases[0]?.case_id ?? '');
  const [noteInput, setNoteInput] = useState<string>('');
  const [noteAuthor, setNoteAuthor] = useState<string>('R. Balasubramanian (Senior Fraud Analyst)');
  const [newCaseModalOpen, setNewCaseModalOpen] = useState<boolean>(false);

  // New Case Form
  const [newTitle, setNewTitle] = useState<string>('');
  const [newPrimaryAcc, setNewPrimaryAcc] = useState<string>('ACC-CBE-0020');
  const [newPriority, setNewPriority] = useState<RiskLevel>('Critical');
  const [newSummary, setNewSummary] = useState<string>('');

  const activeCase =
    cases.find((c) => c.case_id === selectedCaseId) || cases[0] || null;

  const submitNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!activeCase || !noteInput.trim()) return;
    await handleAddCaseNote(activeCase.case_id, noteAuthor, noteInput);
    setNoteInput('');
  };

  const submitNewCase = async (e: React.FormEvent) => {
    e.preventDefault();
    await handleCreateCustomCase({
      title: newTitle || `Fraud Investigation Dossier: ${newPrimaryAcc}`,
      primary_account_id: newPrimaryAcc.toUpperCase(),
      priority: newPriority,
      summary: newSummary || `Opened manual investigation case for ${newPrimaryAcc}.`,
      assigned_investigator: noteAuthor,
    });
    setNewCaseModalOpen(false);
    setNewTitle('');
    setNewSummary('');
  };

  return (
    <div className="p-5 lg:p-6 space-y-5 bg-[#080C14] min-h-full text-slate-100">
      {/* Header */}
      <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 flex flex-col lg:flex-row lg:items-center lg:justify-between gap-4">
        <div>
          <div className="text-[11px] font-mono uppercase tracking-wider text-emerald-400">
            INVESTIGATION CASE MANAGEMENT &amp; COMPLIANCE AUDIT TRAIL
          </div>
          <h2 className="font-display font-bold text-xl text-white flex items-center gap-2 mt-0.5">
            <FolderKanban className="w-5 h-5 text-emerald-400" />
            <span>Branch Fraud Investigation Cases ({cases.length})</span>
          </h2>
          <p className="text-xs text-slate-400 mt-0.5">
            Manage investigation lifecycle (Open → Under Review → Escalated → Resolved → Closed),
            append immutable investigator notes, and link multi-account evidence.
          </p>
        </div>

        <button
          type="button"
          onClick={() => setNewCaseModalOpen(true)}
          className="h-10 px-4 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-bold inline-flex items-center gap-2 shrink-0 cursor-pointer"
        >
          <FilePlus2 className="w-4 h-4" />
          <span>Create Investigation Case</span>
        </button>
      </div>

      {/* Create Case Modal */}
      {newCaseModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/75 flex items-center justify-center p-4">
          <form
            onSubmit={submitNewCase}
            className="w-full max-w-lg bg-[#0F172A] border border-slate-700 rounded-xl p-5 space-y-4 text-xs"
          >
            <h3 className="font-display font-bold text-base text-white">
              Open New Fraud Investigation Case
            </h3>
            <div className="space-y-1">
              <label className="text-slate-300 font-medium">Case Title</label>
              <input
                type="text"
                required
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
                placeholder="e.g., Pollachi Feeder-to-Mule Pass-Through Probe"
                className="w-full h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Primary Account ID</label>
                <input
                  type="text"
                  required
                  value={newPrimaryAcc}
                  onChange={(e) => setNewPrimaryAcc(e.target.value)}
                  className="w-full h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 text-emerald-400 font-mono"
                />
              </div>
              <div className="space-y-1">
                <label className="text-slate-300 font-medium">Priority Tier</label>
                <select
                  value={newPriority}
                  onChange={(e) => setNewPriority(e.target.value as RiskLevel)}
                  className="w-full h-9 px-3 rounded-lg bg-slate-900 border border-slate-700 text-white"
                >
                  <option value="Critical">Critical</option>
                  <option value="High">High</option>
                  <option value="Medium">Medium</option>
                  <option value="Low">Low</option>
                </select>
              </div>
            </div>
            <div className="space-y-1">
              <label className="text-slate-300 font-medium">Investigation Scope Summary</label>
              <textarea
                rows={3}
                required
                value={newSummary}
                onChange={(e) => setNewSummary(e.target.value)}
                placeholder="Summarize the flagged transaction pattern and evidence scope..."
                className="w-full p-3 rounded-lg bg-slate-900 border border-slate-700 text-white"
              />
            </div>
            <div className="flex justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setNewCaseModalOpen(false)}
                className="px-3.5 py-2 rounded-lg bg-slate-800 text-slate-300"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="px-4 py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-bold"
              >
                Create Case
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Split Workspace: Cases List + Active Case Dossier */}
      <div className="grid grid-cols-1 lg:grid-cols-3 gap-5">
        {/* Left Column: Cases List */}
        <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3">
          <div className="font-display font-semibold text-sm text-white">
            Case Queue ({cases.length})
          </div>
          <div className="space-y-2.5 max-h-[600px] overflow-y-auto">
            {cases.map((c) => {
              const selected = activeCase?.case_id === c.case_id;
              return (
                <button
                  key={c.case_id}
                  type="button"
                  onClick={() => setSelectedCaseId(c.case_id)}
                  className={`w-full p-3.5 rounded-xl border text-left transition-all cursor-pointer space-y-1.5 ${
                    selected
                      ? 'bg-emerald-950/50 border-emerald-500'
                      : 'bg-[#0A0F1D] border-slate-800 hover:border-slate-700'
                  }`}
                >
                  <div className="flex items-center justify-between text-xs font-mono">
                    <span className="font-bold text-emerald-400">{c.case_id}</span>
                    <span
                      className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                        c.status === 'Escalated'
                          ? 'bg-red-950 text-red-400 border border-red-800'
                          : c.status === 'Under Review'
                          ? 'bg-amber-950 text-amber-300 border border-amber-800'
                          : c.status === 'Resolved' || c.status === 'Closed'
                          ? 'bg-emerald-950 text-emerald-300 border border-emerald-800'
                          : 'bg-slate-800 text-slate-200'
                      }`}
                    >
                      {c.status}
                    </span>
                  </div>
                  <div className="text-xs font-semibold text-white line-clamp-2">{c.title}</div>
                  <div className="text-[11px] font-mono text-slate-400">
                    Primary: {c.primary_account_id} • {c.priority} Priority • {c.notes.length} Notes
                  </div>
                </button>
              );
            })}
          </div>
        </div>

        {/* Right 2 Columns: Active Case Dossier */}
        {activeCase && (
          <div className="lg:col-span-2 space-y-4">
            <div className="p-5 rounded-xl bg-[#0F172A] border border-slate-800 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-start sm:justify-between gap-3 border-b border-slate-800 pb-4">
                <div>
                  <div className="flex items-center gap-2 font-mono text-xs">
                    <span className="text-emerald-400 font-bold">{activeCase.case_id}</span>
                    <span className="text-slate-400">•</span>
                    <span className="text-slate-300">
                      Assigned: {activeCase.assigned_investigator}
                    </span>
                  </div>
                  <h3 className="font-display font-bold text-lg text-white mt-1">
                    {activeCase.title}
                  </h3>
                </div>

                {/* Status Transition Selector */}
                <div className="flex flex-wrap items-center gap-1.5">
                  {CASE_STATUSES.map((st) => (
                    <button
                      key={st}
                      type="button"
                      disabled={activeCase.status === 'Closed'}
                      onClick={() => handleUpdateCaseStatus(activeCase.case_id, st)}
                      className={`px-2.5 py-1 rounded-lg font-mono text-[11px] transition-colors cursor-pointer ${
                        activeCase.status === st
                          ? 'bg-emerald-600 text-white font-bold'
                          : 'bg-slate-900 hover:bg-slate-800 text-slate-300 border border-slate-800 disabled:opacity-40'
                      }`}
                    >
                      {st}
                    </button>
                  ))}
                </div>
              </div>

              <div className="p-3.5 rounded-xl bg-[#0A0F1D] border border-slate-800 text-xs space-y-1">
                <div className="font-semibold text-slate-300">Investigation Summary</div>
                <p className="text-slate-200 leading-relaxed">{activeCase.summary}</p>
              </div>

              {/* Linked Entities & Actions */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
                <div className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-mono text-slate-400">
                    Linked Accounts ({activeCase.linked_account_ids.length})
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {activeCase.linked_account_ids.map((accId) => (
                      <button
                        key={accId}
                        type="button"
                        onClick={() => navigateToAccountInvestigation(accId)}
                        className="px-2 py-0.5 rounded bg-slate-900 hover:bg-emerald-950 border border-slate-700 font-mono text-[11px] text-emerald-400"
                      >
                        {accId}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-mono text-slate-400">
                    Linked Alerts ({activeCase.linked_alert_ids.length})
                  </div>
                  <div className="flex flex-wrap gap-1">
                    {activeCase.linked_alert_ids.map((alId) => {
                      const al = alerts.find((a) => a.alert_id === alId);
                      return (
                        <button
                          key={alId}
                          type="button"
                          onClick={() => al && setInspectedAlert(al)}
                          className="px-2 py-0.5 rounded bg-red-950/60 border border-red-800 font-mono text-[11px] text-red-300"
                        >
                          {alId}
                        </button>
                      );
                    })}
                  </div>
                </div>

                <div className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-1.5">
                  <div className="text-[11px] font-mono text-slate-400">
                    Linked Transactions ({activeCase.linked_transaction_ids.length})
                  </div>
                  <div className="flex flex-wrap gap-1 max-h-20 overflow-y-auto">
                    {activeCase.linked_transaction_ids.map((txId) => (
                      <button
                        key={txId}
                        type="button"
                        onClick={() => setInspectedTransactionId(txId)}
                        className="px-2 py-0.5 rounded bg-slate-900 border border-slate-800 font-mono text-[11px] text-slate-300 hover:text-emerald-300"
                      >
                        {txId}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => navigateToAccountInvestigation(activeCase.primary_account_id)}
                  className="px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold inline-flex items-center gap-1.5"
                >
                  <UserCheck className="w-3.5 h-3.5" />
                  <span>Investigate Primary Account ({activeCase.primary_account_id})</span>
                </button>
                <button
                  type="button"
                  onClick={() =>
                    navigateToNetworkGraph({
                      viewMode: 'account_investigation',
                      accountId: activeCase.primary_account_id,
                    })
                  }
                  className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-200 text-xs font-medium inline-flex items-center gap-1.5"
                >
                  <Network className="w-3.5 h-3.5 text-emerald-400" />
                  <span>Open Case Network Graph</span>
                </button>
              </div>
            </div>

            {/* Investigator Notes & Audit Log */}
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {/* Notes */}
              <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3 text-xs">
                <div className="font-semibold text-white flex items-center gap-1.5">
                  <MessageSquarePlus className="w-4 h-4 text-emerald-400" />
                  <span>Investigator Notes ({activeCase.notes.length})</span>
                </div>

                <form onSubmit={submitNote} className="space-y-2">
                  <input
                    type="text"
                    value={noteAuthor}
                    onChange={(e) => setNoteAuthor(e.target.value)}
                    placeholder="Investigator Name"
                    className="w-full h-8 px-2.5 rounded bg-slate-900 border border-slate-700 text-slate-200 text-xs"
                  />
                  <div className="flex gap-2">
                    <input
                      type="text"
                      value={noteInput}
                      onChange={(e) => setNoteInput(e.target.value)}
                      placeholder="Append evidence note or compliance observation..."
                      className="flex-1 h-9 px-3 rounded bg-slate-900 border border-slate-700 text-white text-xs"
                    />
                    <button
                      type="submit"
                      className="px-3 py-1.5 rounded bg-emerald-600 hover:bg-emerald-500 text-white font-semibold"
                    >
                      Add Note
                    </button>
                  </div>
                </form>

                <div className="space-y-2 max-h-56 overflow-y-auto pt-1">
                  {activeCase.notes.map((n) => (
                    <div
                      key={n.note_id}
                      className="p-3 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-1"
                    >
                      <div className="flex justify-between font-mono text-[10px] text-slate-400">
                        <span className="text-emerald-400 font-semibold">{n.author}</span>
                        <span>{n.created_at.slice(0, 19).replace('T', ' ')}</span>
                      </div>
                      <p className="text-slate-200">{n.note_text}</p>
                    </div>
                  ))}
                </div>
              </div>

              {/* Immutable Case Audit Trail */}
              <div className="p-4 rounded-xl bg-[#0F172A] border border-slate-800 space-y-3 text-xs">
                <div className="font-semibold text-white flex items-center gap-1.5">
                  <Clock className="w-4 h-4 text-emerald-400" />
                  <span>Case Audit History ({activeCase.audit_trail.length})</span>
                </div>
                <div className="space-y-2 max-h-72 overflow-y-auto">
                  {activeCase.audit_trail.map((ev, i) => (
                    <div
                      key={i}
                      className="p-2.5 rounded-lg bg-[#0A0F1D] border border-slate-800 space-y-0.5"
                    >
                      <div className="flex justify-between font-mono text-[10px]">
                        <span className="text-emerald-400 font-bold">{ev.action}</span>
                        <span className="text-slate-400">
                          {ev.timestamp.slice(0, 19).replace('T', ' ')}
                        </span>
                      </div>
                      <div className="text-slate-200">{ev.detail}</div>
                      <div className="text-[10px] text-slate-400">Actor: {ev.actor}</div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
