/**
 * EvidenceOS — Grounded Investigation Copilot Service
 *
 * Retrieves verified branch records, alerts, accounts, merchants, and transactions
 * relevant to an investigator's question and synthesizes a strictly grounded answer
 * via Gemini (when configured) or a deterministic evidence summary fallback.
 */

import { GoogleGenAI } from '@google/genai';
import {
  DEMO_BRANCH_NAME,
  FOREIGN_PROXY_DEVICE_ID,
  SHARED_EMULATOR_DEVICE_ID,
} from '../../../shared/branchDatasetGenerator';
import type { FraudAnalysisOutput } from '../../../shared/fraud/riskScoring';
import { OCR_LITE_MODEL } from '../geminiService';

export interface CopilotQueryParams {
  question: string;
  focusAccountId?: string;
  focusAlertId?: string;
}

export interface CopilotQueryResult {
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

export async function executeBranchInvestigationCopilot(
  analysis: FraudAnalysisOutput,
  params: CopilotQueryParams
): Promise<CopilotQueryResult> {
  const q = params.question.trim();

  const mentionedAccMatches = q.match(/ACC-CBE-\d{4}/gi) ?? [];
  const mentionedAlertMatches = q.match(/ALT-CBE-\d{4}/gi) ?? [];
  const mentionedMerMatches = q.match(/MER-CBE-\d{3}/gi) ?? [];

  const targetAccIds = new Set<string>(
    [params.focusAccountId, ...mentionedAccMatches.map((m) => m.toUpperCase())].filter(
      Boolean
    ) as string[]
  );
  const targetAlertIds = new Set<string>(
    [params.focusAlertId, ...mentionedAlertMatches.map((m) => m.toUpperCase())].filter(
      Boolean
    ) as string[]
  );

  const relevantAlerts =
    targetAlertIds.size > 0
      ? analysis.alerts.filter((a) => targetAlertIds.has(a.alert_id))
      : targetAccIds.size > 0
      ? analysis.alerts.filter(
          (a) =>
            targetAccIds.has(a.primary_account_id) ||
            a.related_account_ids.some((id) => targetAccIds.has(id))
        )
      : analysis.alerts.slice(0, 11);

  for (const al of relevantAlerts) {
    targetAccIds.add(al.primary_account_id);
    for (const rId of al.related_account_ids.slice(0, 4)) targetAccIds.add(rId);
  }

  const relevantAccounts = analysis.accounts
    .filter((a) => targetAccIds.has(a.account_id))
    .slice(0, 14);

  const relevantTxIds = new Set<string>();
  for (const al of relevantAlerts) {
    for (const tId of al.related_transaction_ids.slice(0, 6)) relevantTxIds.add(tId);
  }
  const relevantTransactions = analysis.transactions
    .filter((t) => relevantTxIds.has(t.transaction_id))
    .slice(0, 20);

  const relevantMerchants =
    mentionedMerMatches.length > 0
      ? analysis.merchants.filter((m) =>
          mentionedMerMatches.map((x) => x.toUpperCase()).includes(m.merchant_id)
        )
      : analysis.merchants.filter((m) => m.risk_score >= 60);

  const verifiedFacts: string[] = [
    `Branch Environment: ${analysis.branch.branch_name} (${analysis.branch.branch_id}) with ${analysis.accounts.length.toLocaleString()} accounts and ${analysis.transactions.length.toLocaleString()} transactions analysed.`,
    ...relevantAlerts.slice(0, 4).map(
      (al) =>
        `[${al.alert_id}] ${al.title}: ${al.related_transaction_ids.length} verified transactions totalling ₹${al.total_flagged_amount.toLocaleString('en-IN')} (Primary Account: ${al.primary_account_id}).`
    ),
  ];

  const riskIndicators: string[] = relevantAlerts.slice(0, 4).map(
    (al) => `${al.category_label} (${al.risk_score}/100 ${al.severity}): ${al.detection_reason}`
  );

  const muleAccs = analysis.alerts
    .filter((a) => a.alert_category === 'MULE_ACCOUNT_NETWORK')
    .map((a) => a.primary_account_id);
  const circAccs = analysis.alerts
    .filter((a) => a.alert_category === 'CIRCULAR_TRANSACTION')
    .map((a) => a.primary_account_id);
  const atoAlerts = analysis.alerts.filter((a) => a.alert_category === 'ACCOUNT_TAKEOVER');
  const sharedAlerts = analysis.alerts.filter(
    (a) => a.alert_category === 'SHARED_DEVICE_IDENTITY'
  );
  const merchAlerts = analysis.alerts.filter((a) => a.alert_category === 'SUSPICIOUS_MERCHANT');

  const investigativeHypotheses: string[] = [
    muleAccs.length > 0
      ? `Coordinated feeder-to-mule aggregation (${muleAccs.join(', ')}) indicates potential layering of pooled funds prior to IMPS/NEFT clearing exit.`
      : 'Multi-hop fan-in transfer topologies warrant review for potential mule aggregation.',
    circAccs.length > 0
      ? `Closed rapid circular loops (${circAccs.join(', ')}) completing within <6 hours with >96% capital conservation indicate potential artificial turnover or round-trip layering rather than multi-week trade settlement.`
      : 'Rapid closed-loop transfer paths should be verified against GST invoices and e-way bills.',
    atoAlerts.length > 0
      ? `Foreign proxy device ${atoAlerts[0].device_id ?? FOREIGN_PROXY_DEVICE_ID} replacing registered telemetry on ${atoAlerts.map((a) => a.primary_account_id).join(', ')} prior to rapid balance drain is consistent with credential compromise / Account Takeover.`
      : 'Unregistered device switches coupled with off-hour high-value transfers indicate potential credential compromise.',
  ];

  const recommendedActions: string[] = [
    muleAccs.length > 0 || atoAlerts.length > 0
      ? `Place temporary debit holds on primary aggregator accounts (${muleAccs.join(', ') || 'flagged hubs'}) and compromised ATO accounts (${atoAlerts.map((a) => a.primary_account_id).join(', ') || 'flagged victims'}).`
      : 'Apply Enhanced Due Diligence (EDD) and temporary monitoring holds on Critical-risk accounts.',
    circAccs.length > 0
      ? `Request commercial tax invoices and waybills for circular transfer loops anchored on ${circAccs.join(', ')}.`
      : 'Verify commercial documentation on high-value B2B transfer loops.',
    `Block shared emulator device fingerprint ${sharedAlerts[0]?.device_id ?? SHARED_EMULATOR_DEVICE_ID} and remote proxy device ${atoAlerts[0]?.device_id ?? FOREIGN_PROXY_DEVICE_ID} across branch Internet & mobile banking channels.`,
    merchAlerts.length > 0
      ? `Open formal Enhanced Due Diligence (EDD) review on high-risk merchant(s) ${merchAlerts.map((m) => `${m.merchant_id} (${m.primary_account_id})`).join(', ')}.`
      : 'Audit high-ticket off-hour merchant settlement spikes and reversal clusters.',
  ];

  const citedAccountIds = Array.from(new Set(relevantAccounts.map((a) => a.account_id)));
  const citedTransactionIds = Array.from(
    new Set(relevantTransactions.map((t) => t.transaction_id))
  );
  const citedAlertIds = Array.from(new Set(relevantAlerts.map((a) => a.alert_id)));

  const apiKey = process.env.GEMINI_API_KEY;
  if (apiKey && apiKey !== 'MY_GEMINI_API_KEY') {
    try {
      const ai = new GoogleGenAI({
        apiKey,
        httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
      });

      const contextPayload = {
        branch: analysis.branch.branch_name,
        totalAccounts: analysis.accounts.length,
        totalTransactions: analysis.transactions.length,
        alerts: relevantAlerts.map((a) => ({
          alert_id: a.alert_id,
          category: a.alert_category,
          title: a.title,
          risk_score: a.risk_score,
          primary_account_id: a.primary_account_id,
          related_account_ids: a.related_account_ids,
          related_transaction_ids: a.related_transaction_ids.slice(0, 8),
          detection_reason: a.detection_reason,
          evidence_points: a.evidence_points,
        })),
        accounts: relevantAccounts.map((a) => ({
          account_id: a.account_id,
          customer_name: a.customer_name,
          account_type: a.account_type,
          current_balance: a.current_balance,
          risk_score: a.risk_score,
          risk_level: a.risk_level,
          registered_device_id: a.registered_device_id,
          city: a.city,
        })),
        merchants: relevantMerchants.map((m) => ({
          merchant_id: m.merchant_id,
          merchant_name: m.merchant_name,
          settlement_account_id: m.settlement_account_id,
          risk_score: m.risk_score,
          total_volume: m.total_volume,
          reversal_rate: m.reversal_rate,
        })),
        sampleTransactions: relevantTransactions.slice(0, 12).map((t) => ({
          transaction_id: t.transaction_id,
          sender: t.sender_account_id,
          receiver: t.receiver_account_id,
          amount: t.amount,
          channel: t.channel,
          timestamp: t.timestamp,
          device_id: t.device_id,
          risk_score: t.risk_score,
          flag_reasons: t.flag_reasons,
        })),
      };

      const prompt = `You are the EvidenceOS Financial Fraud Investigation Copilot for ${DEMO_BRANCH_NAME}.
STRICT RULES:
1. Base every statement strictly on the retrieved JSON evidence below.
2. Never invent transaction IDs, account IDs, merchant IDs, or balances.
3. Explicitly cite exact Account IDs (ACC-CBE-xxxx), Transaction IDs (TXN-CBE-xxxxx), Merchant IDs (MER-CBE-xxx), Device IDs (DEV-CBE-xxx), and Alert IDs (ALT-CBE-xxxx).
4. Clearly distinguish between: (a) Verified Transaction Facts, (b) Deterministic Risk Indicators, and (c) Investigative Hypotheses. Never declare legal guilt.

RETRIEVED EVIDENCE CONTEXT:
${JSON.stringify(contextPayload, null, 2)}

INVESTIGATOR QUESTION:
${q}`;

      const response = await ai.models.generateContent({
        model: OCR_LITE_MODEL,
        contents: prompt,
      });

      const text = response.text?.trim();
      if (text && text.length > 40) {
        return {
          answerMarkdown: text,
          citedAccountIds,
          citedTransactionIds,
          citedAlertIds,
          verifiedFacts,
          riskIndicators,
          investigativeHypotheses,
          recommendedActions,
          modelUsed: OCR_LITE_MODEL,
        };
      }
    } catch (err) {
      console.warn('[EvidenceOS Copilot] Gemini call fell back to deterministic synthesis:', err);
    }
  }

  const deterministicMarkdown = `### Evidence-Backed Investigation Summary (${DEMO_BRANCH_NAME})

**Query Analysed:** *"${q}"*

#### 1. Verified Transaction & Account Facts
${verifiedFacts.map((f) => `- ${f}`).join('\n')}

#### 2. Deterministic Risk Indicators & Graph Findings
${riskIndicators.map((r) => `- ${r}`).join('\n')}

#### 3. Key Cited Transactions
${relevantTransactions
  .slice(0, 8)
  .map(
    (t) =>
      `- **${t.transaction_id}**: \`${t.sender_account_id}\` → \`${t.receiver_account_id}\` | **₹${t.amount.toLocaleString('en-IN')}** via **${t.channel}** at \`${t.timestamp}\` (Device: \`${t.device_id}\`, Risk Score: **${t.risk_score}/100**)`
  )
  .join('\n')}

#### 4. Investigative Hypotheses & Recommended Next Actions
${recommendedActions.map((a) => `- ${a}`).join('\n')}

*Note: All findings are derived deterministically from the synthetic branch ledger and require human compliance verification prior to regulatory filing.*`;

  return {
    answerMarkdown: deterministicMarkdown,
    citedAccountIds,
    citedTransactionIds,
    citedAlertIds,
    verifiedFacts,
    riskIndicators,
    investigativeHypotheses,
    recommendedActions,
    modelUsed: 'EvidenceOS Deterministic Grounded Copilot',
  };
}
