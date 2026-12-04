import React, { useEffect, useState } from 'react';
import {
  Archive,
  CheckCircle2,
  Database,
  HelpCircle,
  Lock,
  LogIn,
  LogOut,
  Save,
  Server,
  ShieldAlert,
  ShieldCheck,
  Trash2,
  UserCheck,
} from 'lucide-react';
import { useWorkspace } from '../context/WorkspaceContext';
import { AccessRole } from '../types/evidenceos';

interface SettingsPageProps {
  section: 'integrations' | 'settings' | 'help';
}

export function SettingsPage({ section }: SettingsPageProps) {
  const {
    backendHealth,
    user,
    loginWithGoogle,
    logout,
    authLoading,
    authError,
    activeRole,
    setActiveRole,
    retentionPolicy,
    updateWorkspaceRetentionPolicy,
    legacyQuarantinedRecords,
    disposeLegacyRecord,
  } = useWorkspace();

  const [retentionDays, setRetentionDays] = useState<number>(retentionPolicy.defaultRetentionDays);
  const [autoRedact, setAutoRedact] = useState<boolean>(
    retentionPolicy.autoRedactPersonalIdentifiers
  );
  const [requireAuth, setRequireAuth] = useState<boolean>(
    retentionPolicy.requireSubmitterAuthorization
  );
  const [restrictRaw, setRestrictRaw] = useState<boolean>(
    retentionPolicy.restrictRawDocumentToPrivilegedRoles
  );
  const [savingPolicy, setSavingPolicy] = useState(false);
  const [policyNotice, setPolicyNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);
  const [disposingId, setDisposingId] = useState<string | null>(null);
  const [legacyNotice, setLegacyNotice] = useState<{
    type: 'success' | 'error';
    text: string;
  } | null>(null);

  useEffect(() => {
    setRetentionDays(retentionPolicy.defaultRetentionDays);
    setAutoRedact(retentionPolicy.autoRedactPersonalIdentifiers);
    setRequireAuth(retentionPolicy.requireSubmitterAuthorization);
    setRestrictRaw(retentionPolicy.restrictRawDocumentToPrivilegedRoles);
  }, [retentionPolicy]);

  const handleSaveRetention = async (e: React.FormEvent) => {
    e.preventDefault();
    setSavingPolicy(true);
    setPolicyNotice(null);
    try {
      await updateWorkspaceRetentionPolicy({
        defaultRetentionDays: retentionDays,
        autoRedactPersonalIdentifiers: autoRedact,
        requireSubmitterAuthorization: requireAuth,
        restrictRawDocumentToPrivilegedRoles: restrictRaw,
      });
      setPolicyNotice({
        type: 'success',
        text: `Saved workspace privacy & retention policy (${retentionDays} days, auto-redaction ${autoRedact ? 'ON' : 'OFF'}).`,
      });
    } catch (err) {
      setPolicyNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to save retention policy.',
      });
    } finally {
      setSavingPolicy(false);
    }
  };

  const handleLegacyDisposition = async (
    recordId: string,
    disposition: 'archive_compliance_receipt' | 'purge_authorized'
  ) => {
    setDisposingId(recordId);
    setLegacyNotice(null);
    try {
      await disposeLegacyRecord(
        recordId,
        disposition,
        disposition === 'archive_compliance_receipt'
          ? 'Archived metadata-only compliance receipt; raw message body permanently restricted.'
          : 'Executed authorized permanent purge of historical WhatsApp record.'
      );
      setLegacyNotice({
        type: 'success',
        text:
          disposition === 'archive_compliance_receipt'
            ? `Archived compliance receipt for ${recordId}. Processing remains permanently restricted.`
            : `Completed authorized purge for ${recordId} and recorded governance audit entry.`,
      });
    } catch (err) {
      setLegacyNotice({
        type: 'error',
        text: err instanceof Error ? err.message : 'Unable to update legacy record disposition.',
      });
    } finally {
      setDisposingId(null);
    }
  };

  if (section === 'integrations') {
    return (
      <div className="p-5 max-w-[1200px] mx-auto space-y-5">
        <div>
          <h2 className="font-display text-xl font-bold text-[#17231E]">
            Integrations &amp; Service Architecture
          </h2>
          <p className="text-sm text-[#64746B] mt-0.5">
            Transparent status of connected business evidence services and privacy safeguards.
          </p>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Python FastAPI Backend */}
          <div className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-semibold text-sm text-[#17231E]">
                <Server className="w-4 h-4 text-[#176B45]" />
                <span>External Python FastAPI Engine</span>
              </div>
              <span
                className={`text-xs font-semibold ${
                  backendHealth.pythonBackendReachable ? 'text-[#248451]' : 'text-[#D99124]'
                }`}
              >
                {backendHealth.pythonBackendReachable
                  ? 'Connected'
                  : 'Not Deployed (Demo Mode Active)'}
              </span>
            </div>
            <p className="text-xs text-[#64746B] leading-relaxed">
              Dedicated FastAPI service (<code className="font-mono-num">python-backend/</code>) for
              NetworkX graph processing, RapidFuzz entity resolution, Decimal verification, PyMuPDF
              batch extraction, and PostgreSQL persistence. Configure{' '}
              <code className="font-mono-num">PYTHON_BACKEND_URL</code> and{' '}
              <code className="font-mono-num">BACKEND_SERVICE_TOKEN</code> on the Node BFF to route live traffic.
            </p>
          </div>

          {/* Privacy, Authorization & Data Minimisation Layer */}
          <div className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-semibold text-sm text-[#17231E]">
                <ShieldCheck className="w-4 h-4 text-[#176B45]" />
                <span>Privacy, Authorization &amp; PII Minimisation Layer</span>
              </div>
              <span className="text-xs font-semibold text-[#248451]">
                {backendHealth.privacyLayerEnabled ? 'Active & Enforced' : 'Checking'}
              </span>
            </div>
            <p className="text-xs text-[#64746B] leading-relaxed">
              Enforces explicit submitter authorization, declared business purpose validation,
              automated personal identifier detection and masking (personal phones, personal emails,
              residential addresses, Aadhaar/personal PAN, individual bank accounts), RBAC, and
              permanent blocking of private WhatsApp ingestion (HTTP 410 Gone).
            </p>
          </div>

          {/* Firebase Auth & Firestore */}
          <div className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-semibold text-sm text-[#17231E]">
                <Database className="w-4 h-4 text-[#176B45]" />
                <span>Firebase Auth &amp; Firestore Persistence</span>
              </div>
              <span className="text-xs font-semibold text-[#248451]">Provisioned</span>
            </div>
            <p className="text-xs text-[#64746B] leading-relaxed">
              Google Sign-In authentication and owner-isolated Firestore collections persist authorized
              business document metadata, privacy/retention policies, manual OCR corrections, finding
              reviews, isolated simulations (<code className="font-mono-num">simulated: true</code>),
              and immutable audit logs.
            </p>
          </div>

          {/* Optional Local PaddleOCR Adapter */}
          <div className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-2.5">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2 font-display font-semibold text-sm text-[#17231E]">
                <Lock className="w-4 h-4 text-[#176B45]" />
                <span>Optional PaddleOCR Fallback Adapter</span>
              </div>
              <span className="text-xs font-semibold text-[#64746B]">
                {backendHealth.paddleOcrEnabled ? 'Enabled' : 'Disabled by Default'}
              </span>
            </div>
            <p className="text-xs text-[#64746B] leading-relaxed">
              Primary OCR runs through server-side Gemini (<code className="font-mono-num">{backendHealth.geminiModel}</code>).
              A modular PaddleOCR adapter exists in <code className="font-mono-num">python-backend/app/ocr/paddle_adapter.py</code>{' '}
              and remains disabled (<code className="font-mono-num">ENABLE_PADDLE_OCR=false</code>) unless
              local recognition benchmarks justify enabling it.
            </p>
          </div>
        </div>
      </div>
    );
  }

  if (section === 'help') {
    return (
      <div className="p-5 max-w-[1100px] mx-auto space-y-5">
        <div>
          <h2 className="font-display text-xl font-bold text-[#17231E]">
            EvidenceOS Methodology &amp; Privacy Governance
          </h2>
          <p className="text-sm text-[#64746B] mt-0.5">
            &ldquo;Evidence first. Intelligence second. Decisions with accountability.&rdquo;
          </p>
        </div>

        <div className="bg-white border border-[#DCE7DF] rounded-xl p-6 space-y-4 text-xs text-[#17231E] leading-relaxed">
          <div className="flex items-center gap-2 font-display font-semibold text-sm">
            <HelpCircle className="w-4 h-4 text-[#176B45]" />
            <span>Core Investigation, Accuracy &amp; Privacy Principles</span>
          </div>
          <ul className="space-y-2 text-[#64746B]">
            <li>
              <strong className="text-[#17231E]">1. Authorized Business Evidence Only:</strong>{' '}
              EvidenceOS processes legitimate business financial, transaction, and operational
              records (bank statements, invoices, GST filings, ledgers, utility bills, contracts)
              with explicit submitter authorization. Private messaging and WhatsApp chat ingestion
              are permanently disabled.
            </li>
            <li>
              <strong className="text-[#17231E]">2. Data Minimisation &amp; PII Masking:</strong>{' '}
              Unnecessary personal identifiers (personal phones, residential addresses, personal
              emails, government IDs, full individual bank accounts) are detected and masked while
              preserving business-critical verification fields (GSTIN, invoice numbers, UTRs, dates,
              amounts).
            </li>
            <li>
              <strong className="text-[#17231E]">3. Never Guess Illegible Figures:</strong> Handwritten
              ledger amounts that are smudged or unreadable are normalized to{' '}
              <code className="font-mono-num">null</code> and flagged for analyst manual review.
              Original OCR text is preserved permanently even after manual correction.
            </li>
            <li>
              <strong className="text-[#17231E]">4. Investigation Signals, Not Fraud Accusations:</strong>{' '}
              Amount variances, missing bank entries, and circular transaction loops (A → B → C → A)
              are surfaced with exact document citations and explanations.
            </li>
            <li>
              <strong className="text-[#17231E]">5. Deterministic Reconciliation &amp; Graph Intelligence:</strong>{' '}
              Cross-document amount reconciliation, entity matching, and directed transaction cycle
              detection are computed deterministically from extracted evidence — never fabricated by an LLM.
            </li>
          </ul>
        </div>
      </div>
    );
  }

  return (
    <div className="p-5 max-w-[1040px] mx-auto space-y-5">
      <div>
        <h2 className="font-display text-xl font-bold text-[#17231E]">
          Workspace Settings &amp; Privacy Governance
        </h2>
        <p className="text-sm text-[#64746B] mt-0.5">
          Manage analyst identity, role-based access control, data retention, PII minimisation, and legacy migration compliance.
        </p>
      </div>

      {/* Analyst Account & Firebase Auth */}
      <section className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-4">
        <div className="flex items-center justify-between gap-3">
          <div>
            <h3 className="font-display font-semibold text-sm text-[#17231E]">
              Analyst Account (Firebase Google Sign-In)
            </h3>
            <p className="text-xs text-[#64746B] mt-0.5">
              Sign in with Google to synchronize uploaded business document metadata, privacy
              retention settings, manual OCR corrections, and audit logs to Firestore.
            </p>
          </div>

          {user ? (
            <button
              type="button"
              onClick={logout}
              disabled={authLoading}
              className="px-3.5 py-2 rounded-lg border border-[#DCE7DF] hover:bg-[#F0F5F1] text-xs font-semibold text-[#17231E] inline-flex items-center gap-1.5"
            >
              <LogOut className="w-3.5 h-3.5" />
              <span>Sign Out</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={loginWithGoogle}
              disabled={authLoading}
              className="px-4 py-2 rounded-lg bg-[#176B45] hover:bg-[#104B32] text-white text-xs font-semibold inline-flex items-center gap-1.5"
            >
              <LogIn className="w-3.5 h-3.5" />
              <span>{authLoading ? 'Signing in...' : 'Sign in with Google'}</span>
            </button>
          )}
        </div>

        {authError && (
          <div className="text-xs text-[#DC4545] bg-[#FEF2F2] border border-[#DC4545]/30 p-3 rounded-lg">
            {authError}
          </div>
        )}

        {user && (
          <div className="p-3.5 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF] flex items-center justify-between text-xs">
            <div>
              <div className="font-semibold text-[#17231E]">{user.displayName}</div>
              <div className="text-[#64746B]">{user.email}</div>
            </div>
            <div className="inline-flex items-center gap-1.5 text-[#248451] font-semibold">
              <CheckCircle2 className="w-4 h-4" />
              <span>Firestore Sync Active</span>
            </div>
          </div>
        )}
      </section>

      {/* Role-Based Access Control (RBAC) */}
      <section className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-display font-semibold text-sm text-[#17231E]">
            <UserCheck className="w-4 h-4 text-[#176B45]" />
            <span>Role-Based Access Control (Active Session Role)</span>
          </div>
          <span className="font-mono-num text-[11px] font-semibold text-[#104B32] uppercase">
            Active: {activeRole}
          </span>
        </div>
        <p className="text-[#64746B]">
          Enforces least-privilege permissions on server API endpoints and UI views.{' '}
          <strong>Reviewer</strong> cannot upload documents, view raw unredacted scans, delete
          evidence, or alter retention policies (enforced via HTTP 403 on backend).
        </p>
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1">
          {(
            [
              {
                role: 'analyst',
                title: 'Analyst (Authorized)',
                desc: 'Upload authorized business docs, view proofs, run 5-agent audits, delete workspace docs.',
              },
              {
                role: 'admin',
                title: 'Workspace Admin',
                desc: 'Full workspace governance, retention policies, legacy quarantine disposition, and audits.',
              },
              {
                role: 'reviewer',
                title: 'Reviewer (Restricted)',
                desc: 'Read-only access to minimized OCR text, graphs, and AI findings. Raw files & writes blocked.',
              },
            ] as Array<{ role: AccessRole; title: string; desc: string }>
          ).map((item) => (
            <button
              key={item.role}
              type="button"
              onClick={() => setActiveRole(item.role)}
              className={`p-3 rounded-lg border text-left transition-colors ${
                activeRole === item.role
                  ? 'border-[#176B45] bg-[#F0F5F1]'
                  : 'border-[#DCE7DF] bg-[#FAFDFB] hover:border-[#176B45]/50'
              }`}
            >
              <div className="font-semibold text-[#17231E]">{item.title}</div>
              <div className="text-[11px] text-[#64746B] mt-1 leading-snug">{item.desc}</div>
            </button>
          ))}
        </div>
      </section>

      {/* Configurable Data Retention & PII Minimisation Policy */}
      <form
        onSubmit={handleSaveRetention}
        className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-4 text-xs"
      >
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-2 font-display font-semibold text-sm text-[#17231E]">
            <ShieldCheck className="w-4 h-4 text-[#176B45]" />
            <span>Data Retention &amp; PII Minimisation Policy</span>
          </div>
          <span className="font-mono-num text-[11px] text-[#64746B]">
            Updated: {retentionPolicy.updatedAt.slice(0, 10)}
          </span>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
          <div>
            <label className="block text-[11px] font-semibold text-[#17231E] mb-1">
              Default Document Retention Period (Days)
            </label>
            <select
              value={retentionDays}
              onChange={(e) => setRetentionDays(Number(e.target.value))}
              className="w-full h-9 px-3 bg-[#F7FAF8] border border-[#DCE7DF] rounded-lg text-xs font-mono-num text-[#17231E]"
            >
              <option value={90}>90 days (Quarterly Review)</option>
              <option value={180}>180 days (6 Months)</option>
              <option value={365}>365 days (1 Year — Recommended)</option>
              <option value={730}>730 days (2 Years)</option>
              <option value={1825}>1825 days (5 Years — Statutory Financial)</option>
            </select>
          </div>

          <div className="space-y-2.5 pt-1">
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={autoRedact}
                onChange={(e) => setAutoRedact(e.target.checked)}
                className="accent-[#176B45]"
              />
              <span className="text-[#17231E]">
                Auto-detect &amp; mask unnecessary personal identifiers (PII)
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={requireAuth}
                onChange={(e) => setRequireAuth(e.target.checked)}
                className="accent-[#176B45]"
              />
              <span className="text-[#17231E]">
                Require explicit submitter authorization &amp; purpose before ingestion
              </span>
            </label>
            <label className="flex items-center gap-2 cursor-pointer">
              <input
                type="checkbox"
                checked={restrictRaw}
                onChange={(e) => setRestrictRaw(e.target.checked)}
                className="accent-[#176B45]"
              />
              <span className="text-[#17231E]">
                Restrict raw unredacted document preview/download to Analyst &amp; Admin roles
              </span>
            </label>
          </div>
        </div>

        {policyNotice && (
          <div
            className={`p-3 rounded-lg border ${
              policyNotice.type === 'error'
                ? 'bg-[#FEF2F2] border-[#DC4545]/30 text-[#DC4545]'
                : 'bg-[#F0F5F1] border-[#176B45]/30 text-[#104B32]'
            }`}
          >
            {policyNotice.text}
          </div>
        )}

        <div className="flex justify-end">
          <button
            type="submit"
            disabled={savingPolicy}
            className="px-4 py-2 rounded-lg bg-[#176B45] hover:bg-[#104B32] disabled:opacity-50 text-white text-xs font-semibold inline-flex items-center gap-1.5"
          >
            <Save className="w-3.5 h-3.5" />
            <span>{savingPolicy ? 'Saving Policy...' : 'Save Retention & Privacy Policy'}</span>
          </button>
        </div>
      </form>

      {/* Legacy WhatsApp Non-Destructive Quarantine & Migration Ledger */}
      <section className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2 font-display font-semibold text-sm text-[#17231E]">
            <ShieldAlert className="w-4 h-4 text-[#D99124]" />
            <span>Legacy WhatsApp Quarantine &amp; Retention Migration</span>
          </div>
          <span className="font-mono-num text-[11px] text-[#64746B]">
            {legacyQuarantinedRecords.length} historical record(s)
          </span>
        </div>
        <p className="text-[#64746B] leading-relaxed">
          WhatsApp ingestion has been permanently decommissioned. Pre-existing historical WhatsApp
          records are <strong>not</strong> silently deleted; they are quarantined below, restricted
          from OCR, evidence graphs, findings, and all 5 AI agents, and require explicit compliance
          disposition.
        </p>

        {legacyNotice && (
          <div
            className={`p-3 rounded-lg border ${
              legacyNotice.type === 'error'
                ? 'bg-[#FEF2F2] border-[#DC4545]/30 text-[#DC4545]'
                : 'bg-[#F0F5F1] border-[#176B45]/30 text-[#104B32]'
            }`}
          >
            {legacyNotice.text}
          </div>
        )}

        <div className="divide-y divide-[#DCE7DF] border border-[#DCE7DF] rounded-lg overflow-hidden">
          {legacyQuarantinedRecords.map((rec) => (
            <div key={rec.recordId} className="p-3.5 bg-[#FAFDFB] space-y-2">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="font-mono-num font-semibold text-[#17231E]">
                    {rec.recordId}
                  </span>{' '}
                  <span className="text-[#64746B]">
                    (Original: {rec.originalDocumentId} · {rec.fileNameMasked})
                  </span>
                </div>
                <span
                  className={`font-mono-num text-[11px] font-semibold uppercase ${
                    rec.retentionStatus === 'quarantined_pending_disposition'
                      ? 'text-[#D99124]'
                      : rec.retentionStatus === 'archived_compliance_receipt'
                        ? 'text-[#176B45]'
                        : 'text-[#64746B]'
                  }`}
                >
                  {rec.retentionStatus.replace(/_/g, ' ')}
                </span>
              </div>
              <p className="text-[11px] text-[#64746B]">{rec.quarantineReason}</p>
              {rec.dispositionNote && (
                <div className="text-[11px] text-[#104B32] font-medium">
                  Disposition ({rec.dispositionBy} · {rec.dispositionAt?.slice(0, 10)}):{' '}
                  {rec.dispositionNote}
                </div>
              )}
              {rec.retentionStatus === 'quarantined_pending_disposition' && (
                <div className="flex flex-wrap items-center gap-2 pt-1">
                  <button
                    type="button"
                    disabled={disposingId === rec.recordId || activeRole === 'reviewer'}
                    onClick={() =>
                      handleLegacyDisposition(rec.recordId, 'archive_compliance_receipt')
                    }
                    className="px-3 py-1.5 rounded-lg border border-[#176B45] bg-white hover:bg-[#F0F5F1] disabled:opacity-45 text-[#176B45] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Archive className="w-3.5 h-3.5" />
                    <span>Archive Compliance Receipt</span>
                  </button>
                  <button
                    type="button"
                    disabled={disposingId === rec.recordId || activeRole === 'reviewer'}
                    onClick={() => handleLegacyDisposition(rec.recordId, 'purge_authorized')}
                    className="px-3 py-1.5 rounded-lg border border-[#DC4545]/50 bg-white hover:bg-[#FEF2F2] disabled:opacity-45 text-[#DC4545] font-semibold inline-flex items-center gap-1.5"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                    <span>Authorized Permanent Purge</span>
                  </button>
                </div>
              )}
            </div>
          ))}
        </div>
      </section>

      {/* AI & Security Configuration (Read-Only Server Environment Summary) */}
      <section className="bg-white border border-[#DCE7DF] rounded-xl p-5 space-y-3 text-xs">
        <div className="flex items-center gap-2 font-display font-semibold text-sm text-[#17231E]">
          <Lock className="w-4 h-4 text-[#176B45]" />
          <span>Server-Side AI &amp; Privacy Runtime</span>
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 pt-1">
          <div className="p-3 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF]">
            <div className="text-[#64746B]">Configured OCR / Low-Latency Model</div>
            <div className="font-mono-num font-semibold text-[#17231E] mt-0.5">
              {backendHealth.geminiModel}
            </div>
          </div>
          <div className="p-3 rounded-lg bg-[#F7FAF8] border border-[#DCE7DF]">
            <div className="text-[#64746B]">Configured Reasoning / Grounding Model</div>
            <div className="font-mono-num font-semibold text-[#17231E] mt-0.5">
              {backendHealth.geminiReasoningModel}
            </div>
          </div>
        </div>
        <p className="text-[11px] text-[#64746B]">
          All Gemini API calls execute exclusively on the server side via the official Google GenAI
          SDK after passing through the EvidenceOS Privacy &amp; Data Minimisation Layer. Sensitive
          identifiers are never written to browser logs.
        </p>
      </section>
    </div>
  );
}
