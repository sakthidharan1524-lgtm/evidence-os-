/**
 * EvidenceOS — Isolated Fraud Simulation Lab Engine
 *
 * Injects synthetic fraud attack patterns onto an isolated copy of the active
 * branch dataset, executes the deterministic detection engine, and returns the
 * simulated alert & graph delta without mutating baseline records.
 */

import type {
  BankTransactionRecord,
  BranchGraphEdge,
  BranchGraphNode,
  SimulationRunResult,
  SimulationScenarioType,
  TransactionChannel,
} from '../branchIntelligenceTypes';
import type { FraudAnalysisOutput, OperationalDatasetInput } from './riskScoring';

export type DetectionEngineRunner = (input: OperationalDatasetInput) => FraudAnalysisOutput;

export function executeIsolatedFraudSimulation(
  baseline: FraudAnalysisOutput,
  scenarioType: SimulationScenarioType,
  runEngine: DetectionEngineRunner
): SimulationRunResult {
  const nowIso = new Date().toISOString();
  const baseMs = Date.UTC(2026, 10, 14, 10, 0, 0);
  const injectedTxs: BankTransactionRecord[] = [];
  let scenarioTitle = '';
  let scenarioDescription = '';
  let expectedAlerts: string[] = [];
  let involvedAccountIds: string[] = [];

  const defaultDeviceId = baseline.devices[0]?.device_id ?? 'DEV-CBE-001';
  const foreignProxyDeviceId =
    baseline.devices.find((d) => d.ip_subnet.startsWith('185.'))?.device_id ??
    baseline.devices[baseline.devices.length - 1]?.device_id ??
    'DEV-CBE-024';

  const pickAccountId = (preferredId: string, fallbackIndex: number): string => {
    const found = baseline.accounts.find((a) => a.account_id === preferredId);
    if (found) return found.account_id;
    const clamped = Math.min(baseline.accounts.length - 1, Math.max(0, fallbackIndex));
    return baseline.accounts[clamped]?.account_id ?? preferredId;
  };

  const makeSimTx = (
    idx: number,
    senderId: string,
    receiverId: string,
    amount: number,
    channel: TransactionChannel,
    offsetMinutes: number,
    opts?: {
      receiverType?: 'account' | 'merchant' | 'beneficiary';
      merchantId?: string;
      deviceId?: string;
      status?: 'COMPLETED' | 'REVERSED';
    }
  ): BankTransactionRecord => {
    const senderAcc = baseline.accounts.find((a) => a.account_id === senderId);
    return {
      transaction_id: `SIM-TXN-${String(idx).padStart(3, '0')}`,
      branch_id: baseline.branch.branch_id,
      sender_account_id: senderId,
      receiver_account_id: receiverId,
      receiver_type: opts?.receiverType ?? 'account',
      merchant_id: opts?.merchantId ?? '',
      beneficiary_id: '',
      amount,
      currency: 'INR',
      transaction_type: opts?.merchantId ? 'MERCHANT_PAYMENT' : 'TRANSFER',
      channel,
      timestamp: new Date(baseMs + offsetMinutes * 60 * 1000).toISOString(),
      device_id: opts?.deviceId ?? senderAcc?.registered_device_id ?? defaultDeviceId,
      location: 'Coimbatore - Simulated Sandbox',
      status: opts?.status ?? 'COMPLETED',
      balance_before: amount + 85000,
      balance_after: 85000,
      risk_score: 0,
      is_suspicious: false,
      flag_reasons: [],
      is_simulated: true,
    };
  };

  if (scenarioType === 'mule_network') {
    const feeders = [
      pickAccountId('ACC-CBE-0061', 60),
      pickAccountId('ACC-CBE-0062', 61),
      pickAccountId('ACC-CBE-0063', 62),
      pickAccountId('ACC-CBE-0064', 63),
      pickAccountId('ACC-CBE-0065', 64),
      pickAccountId('ACC-CBE-0066', 65),
    ];
    const muleHub = pickAccountId('ACC-CBE-0067', 66);
    const relayDst = pickAccountId('ACC-CBE-0068', 67);

    scenarioTitle = `Simulated 6-Feeder Mule Pass-Through Ring (${muleHub})`;
    scenarioDescription = `Injects 6 synchronized feeder transfers into ${muleHub} followed by a 98.5% immediate IMPS relay to ${relayDst}.`;
    expectedAlerts = [`MULE_ACCOUNT_NETWORK on ${muleHub} (Critical Risk >= 90)`];
    involvedAccountIds = [...feeders, muleHub, relayDst];
    let sum = 0;
    for (let i = 0; i < feeders.length; i++) {
      const amt = 42000 + i * 1500;
      sum += amt;
      injectedTxs.push(makeSimTx(i + 1, feeders[i], muleHub, amt, 'UPI', i * 6));
    }
    injectedTxs.push(
      makeSimTx(7, muleHub, relayDst, Math.round(sum * 0.985), 'IMPS', 45)
    );
  } else if (scenarioType === 'circular_transfer') {
    const a = pickAccountId('ACC-CBE-0096', 95);
    const b = pickAccountId('ACC-CBE-0097', 96);
    const c = pickAccountId('ACC-CBE-0100', 99);
    scenarioTitle = `Simulated 3-Hop Rapid Circular Loop (${a} → ${b} → ${c} → ${a})`;
    scenarioDescription = `Injects a ₹5.20L round-trip cycle across 3 business accounts completing within 4 hours.`;
    expectedAlerts = [`CIRCULAR_TRANSACTION on ${a} (Critical Risk >= 90)`];
    involvedAccountIds = [a, b, c];
    injectedTxs.push(
      makeSimTx(1, a, b, 520000, 'NEFT', 0),
      makeSimTx(2, b, c, 514000, 'IMPS', 90),
      makeSimTx(3, c, a, 509000, 'NEFT', 210)
    );
  } else if (scenarioType === 'transaction_structuring') {
    const src = pickAccountId('ACC-CBE-0032', 31);
    const dst = pickAccountId('ACC-CBE-0112', 111);
    scenarioTitle = `Simulated Sub-₹50,000 Smurfing Burst (${src} → ${dst})`;
    scenarioDescription = `Injects 6 consecutive transfers of ₹48,400–₹49,650 within 40 minutes to test threshold structuring detection.`;
    expectedAlerts = [`TRANSACTION_STRUCTURING on ${src} (Critical Risk >= 85)`];
    involvedAccountIds = [src, dst];
    for (let i = 0; i < 6; i++) {
      injectedTxs.push(makeSimTx(i + 1, src, dst, 48400 + i * 250, 'IMPS', i * 6));
    }
  } else if (scenarioType === 'suspicious_merchant') {
    const targetMer =
      baseline.merchants.find((m) => m.merchant_id === 'MER-CBE-020') ??
      baseline.merchants.find((m) => m.risk_score < 60) ??
      baseline.merchants[0];
    const payers = [
      pickAccountId('ACC-CBE-0033', 32),
      pickAccountId('ACC-CBE-0034', 33),
      pickAccountId('ACC-CBE-0035', 34),
    ];
    scenarioTitle = `Simulated High-Ticket Merchant Settlement Spike (${targetMer.merchant_id})`;
    scenarioDescription = `Injects 9 high-value midnight POS/UPI settlements (₹96k–₹1.25L) into ${targetMer.merchant_id} with 2 reversals.`;
    expectedAlerts = [`SUSPICIOUS_MERCHANT on ${targetMer.merchant_id} (Critical Risk >= 85)`];
    involvedAccountIds = [targetMer.settlement_account_id, ...payers];
    for (let i = 0; i < 11; i++) {
      const payer = payers[i % payers.length];
      injectedTxs.push(
        makeSimTx(
          i + 1,
          payer,
          targetMer.settlement_account_id,
          96000 + i * 2800,
          'POS',
          i * 8,
          {
            receiverType: 'merchant',
            merchantId: targetMer.merchant_id,
            status: i >= 9 ? 'REVERSED' : 'COMPLETED',
          }
        )
      );
    }
  } else if (scenarioType === 'velocity_spike') {
    const src = pickAccountId('ACC-CBE-0036', 35);
    const dst = pickAccountId('ACC-CBE-0112', 111);
    scenarioTitle = `Simulated High-Velocity Threshold Burst (${src})`;
    scenarioDescription = `Injects 7 rapid IMPS outflows in the ₹46,800–₹49,200 band within 35 minutes from ${src}.`;
    expectedAlerts = [`TRANSACTION_STRUCTURING / High-Velocity Burst on ${src}`];
    involvedAccountIds = [src, dst];
    for (let i = 0; i < 7; i++) {
      injectedTxs.push(makeSimTx(i + 1, src, dst, 46800 + i * 400, 'IMPS', i * 5));
    }
  } else {
    const victimId = pickAccountId('ACC-CBE-0008', 7);
    const dstId = pickAccountId('ACC-CBE-0112', 111);
    scenarioTitle = `Simulated Foreign-Device Account Takeover Drain (${victimId})`;
    scenarioDescription = `Simulates unrecognized proxy device ${foreignProxyDeviceId} taking over ${victimId} and executing 3 rapid balance-draining transfers.`;
    expectedAlerts = [`ACCOUNT_TAKEOVER on ${victimId} (Critical Risk >= 90)`];
    involvedAccountIds = [victimId, dstId];
    injectedTxs.push(
      makeSimTx(1, victimId, dstId, 165000, 'Internet banking', 0, {
        deviceId: foreignProxyDeviceId,
      }),
      makeSimTx(2, victimId, dstId, 158000, 'IMPS', 6, {
        deviceId: foreignProxyDeviceId,
      }),
      makeSimTx(3, victimId, dstId, 149000, 'Internet banking', 13, {
        deviceId: foreignProxyDeviceId,
      })
    );
  }

  const sandboxResult = runEngine({
    branch: baseline.branch,
    accounts: baseline.accounts,
    merchants: baseline.merchants,
    devices: baseline.devices,
    beneficiaries: baseline.beneficiaries,
    transactions: [...baseline.transactions, ...injectedTxs],
  });

  const simTxIds = new Set(injectedTxs.map((t) => t.transaction_id));
  const detectedSimAlerts = sandboxResult.alerts
    .filter((al) => al.related_transaction_ids.some((id) => simTxIds.has(id)))
    .map((al) => ({ ...al, is_simulated: true }));

  const scoredInjectedTxs = sandboxResult.transactions.filter((t) => simTxIds.has(t.transaction_id));

  const deltaNodes: BranchGraphNode[] = [];
  const deltaEdges: BranchGraphEdge[] = [];

  for (const accId of involvedAccountIds) {
    const acc = sandboxResult.accounts.find((a) => a.account_id === accId);
    if (acc) {
      deltaNodes.push({
        id: acc.account_id,
        label: `[SIM] ${acc.account_id}\n${acc.customer_name.slice(0, 16)}`,
        entityType: 'account',
        subType: acc.account_type,
        riskScore: acc.risk_score,
        riskLevel: acc.risk_level,
        totalVolume: (acc.total_inflow ?? 0) + (acc.total_outflow ?? 0),
        transactionCount: (acc.incoming_count ?? 0) + (acc.outgoing_count ?? 0),
        degree: acc.connected_account_count ?? 1,
        isSuspicious: acc.risk_score >= 60,
        isSimulated: true,
        metadata: {
          customer_name: acc.customer_name,
          account_type: acc.account_type,
          simulated: true,
        },
      });
    }
  }

  for (const sTx of scoredInjectedTxs) {
    deltaEdges.push({
      id: sTx.transaction_id,
      source: sTx.sender_account_id,
      target: sTx.receiver_account_id,
      label: `[SIM] ₹${sTx.amount.toLocaleString('en-IN')} (${sTx.channel})`,
      edgeType: 'TRANSACTION',
      amount: sTx.amount,
      transactionCount: 1,
      channel: sTx.channel,
      timestamp: sTx.timestamp,
      riskScore: sTx.risk_score,
      isSuspicious: sTx.is_suspicious,
      isSimulated: true,
      transactionIds: [sTx.transaction_id],
      flagReasons: sTx.flag_reasons,
    });
  }

  const maxRiskScore =
    detectedSimAlerts.length > 0
      ? Math.max(...detectedSimAlerts.map((a) => a.risk_score))
      : Math.max(0, ...scoredInjectedTxs.map((t) => t.risk_score));

  return {
    run_id: `SIM-RUN-${Date.now()}`,
    branch_id: baseline.branch.branch_id,
    scenario_type: scenarioType,
    scenario_title: scenarioTitle,
    scenario_description: scenarioDescription,
    is_isolated_simulation: true,
    injected_transactions: scoredInjectedTxs,
    involved_account_ids: involvedAccountIds,
    expected_alerts: expectedAlerts,
    detected_alerts: detectedSimAlerts,
    graph_delta: {
      nodes: deltaNodes,
      edges: deltaEdges,
    },
    max_risk_score: maxRiskScore,
    executed_at: nowIso,
  };
}
