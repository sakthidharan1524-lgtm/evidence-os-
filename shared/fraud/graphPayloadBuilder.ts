/**
 * EvidenceOS — Branch Transaction Network Graph Payload Builder
 *
 * Constructs scalable, high-clarity Cytoscape graph payloads for all 4 views:
 * 1. branch_overview (full branch topology / optional cluster focus)
 * 2. account_investigation (1–3 hop ego-network around focal account)
 * 3. suspicious_network (all flagged clusters, mule rings, circular loops, ATOs)
 * 4. transaction_path (directed money flow trace between source and destination)
 */

import type {
  BankTransactionRecord,
  BranchGraphEdge,
  BranchGraphNode,
  BranchGraphPayload,
  GraphViewMode,
} from '../branchIntelligenceTypes';
import { type FraudAnalysisOutput, scoreToRiskLevel } from './riskScoring';

export interface BranchGraphBuildOptions {
  viewMode: GraphViewMode;
  accountId?: string;
  hopDepth?: number;
  sourceAccountId?: string;
  targetAccountId?: string;
  clusterId?: string;
  channelFilter?: string;
  minRiskLevel?: string;
  searchQuery?: string;
}

const FULL_RENDER_TRANSACTION_LIMIT = 650;
const STRESS_SCALE_NORMAL_EDGE_CAP = 240;
const LEGIT_COMMERCIAL_CYCLE_ACCOUNTS = new Set([
  'ACC-CBE-0109',
  'ACC-CBE-0110',
  'ACC-CBE-0111',
]);

function resolveMinRiskScore(minRiskLevel: string): number {
  if (minRiskLevel === 'Critical') return 80;
  if (minRiskLevel === 'High') return 60;
  if (minRiskLevel === 'Medium') return 35;
  return 0;
}

function findDirectedTransactionPath(
  transactions: BankTransactionRecord[],
  srcId: string,
  dstId: string
): { accounts: string[]; transactions: BankTransactionRecord[] } {
  const adj = new Map<string, BankTransactionRecord[]>();
  for (const tx of transactions) {
    if (tx.sender_account_id === tx.receiver_account_id) continue;
    const list = adj.get(tx.sender_account_id) ?? [];
    list.push(tx);
    adj.set(tx.sender_account_id, list);
  }

  const queue: Array<{ accId: string; pathAccs: string[]; pathTxs: BankTransactionRecord[] }> = [
    { accId: srcId, pathAccs: [srcId], pathTxs: [] },
  ];
  const seen = new Set<string>([srcId]);

  while (queue.length > 0) {
    const curr = queue.shift()!;
    if (curr.accId === dstId && curr.pathTxs.length > 0) {
      return { accounts: curr.pathAccs, transactions: curr.pathTxs };
    }
    if (curr.pathAccs.length >= 6) continue;

    const outList = (adj.get(curr.accId) ?? []).sort((a, b) => b.risk_score - a.risk_score);
    for (const tx of outList) {
      const nextAcc = tx.receiver_account_id;
      if (!seen.has(nextAcc) || nextAcc === dstId) {
        seen.add(nextAcc);
        queue.push({
          accId: nextAcc,
          pathAccs: [...curr.pathAccs, nextAcc],
          pathTxs: [...curr.pathTxs, tx],
        });
      }
    }
  }

  return { accounts: [], transactions: [] };
}

export function buildBranchGraphPayload(
  analysis: FraudAnalysisOutput,
  options: BranchGraphBuildOptions
): BranchGraphPayload {
  const { viewMode } = options;
  const accountMap = new Map(analysis.accounts.map((a) => [a.account_id, a]));
  const merchantMap = new Map(analysis.merchants.map((m) => [m.merchant_id, m]));
  const deviceMap = new Map(analysis.devices.map((d) => [d.device_id, d]));

  const entityClusterMap = new Map<string, string>();
  for (const cl of analysis.clusters) {
    for (const aId of cl.account_ids) entityClusterMap.set(aId, cl.cluster_id);
    for (const mId of cl.merchant_ids) entityClusterMap.set(mId, cl.cluster_id);
    for (const dId of cl.device_ids) entityClusterMap.set(dId, cl.cluster_id);
  }

  const nodesMap = new Map<string, BranchGraphNode>();
  const edgesMap = new Map<string, BranchGraphEdge>();

  const ensureAccountNode = (accId: string) => {
    if (nodesMap.has(accId)) return;
    const acc = accountMap.get(accId);
    if (!acc) return;
    nodesMap.set(accId, {
      id: acc.account_id,
      label: `${acc.account_id}\n${acc.customer_name.slice(0, 18)}`,
      entityType: 'account',
      subType: acc.account_type,
      riskScore: acc.risk_score,
      riskLevel: acc.risk_level,
      totalVolume: (acc.total_inflow ?? 0) + (acc.total_outflow ?? 0),
      transactionCount: (acc.incoming_count ?? 0) + (acc.outgoing_count ?? 0),
      degree: acc.connected_account_count ?? 1,
      isSuspicious: acc.risk_score >= 60,
      isBridgeNode: (acc.betweenness_score ?? 0) >= 0.75,
      clusterId: acc.cluster_id || entityClusterMap.get(accId),
      metadata: {
        customer_name: acc.customer_name,
        account_type: acc.account_type,
        current_balance: acc.current_balance,
        kyc_status: acc.kyc_status,
        city: acc.city,
        registered_device_id: acc.registered_device_id,
        status: acc.status,
      },
    });
  };

  const ensureMerchantNode = (merId: string) => {
    if (!merId || nodesMap.has(merId)) return;
    const mer = merchantMap.get(merId);
    if (!mer) return;
    nodesMap.set(merId, {
      id: mer.merchant_id,
      label: `${mer.merchant_id}\n${mer.merchant_name.slice(0, 18)}`,
      entityType: 'merchant',
      subType: mer.category,
      riskScore: mer.risk_score,
      riskLevel: mer.risk_level,
      totalVolume: mer.total_volume,
      transactionCount: mer.transaction_count,
      degree: mer.high_risk_payer_count ?? 2,
      isSuspicious: mer.risk_score >= 60,
      clusterId: entityClusterMap.get(merId) || entityClusterMap.get(mer.settlement_account_id),
      metadata: {
        merchant_name: mer.merchant_name,
        category: mer.category,
        settlement_account_id: mer.settlement_account_id,
        city: mer.city,
        reversal_rate: mer.reversal_rate ?? 0,
      },
    });
  };

  const ensureDeviceNode = (devId: string) => {
    if (!devId || nodesMap.has(devId)) return;
    const dev = deviceMap.get(devId);
    if (!dev) return;
    nodesMap.set(devId, {
      id: dev.device_id,
      label: `${dev.device_id}\n${dev.device_type}`,
      entityType: 'device',
      subType: dev.device_type,
      riskScore: dev.risk_score,
      riskLevel: scoreToRiskLevel(dev.risk_score),
      totalVolume: 0,
      transactionCount: dev.linked_account_count,
      degree: dev.linked_account_count,
      isSuspicious: dev.risk_score >= 60,
      clusterId: entityClusterMap.get(devId),
      metadata: {
        device_fingerprint: dev.device_fingerprint,
        os_version: dev.os_version,
        ip_subnet: dev.ip_subnet,
        primary_location: dev.primary_location,
        linked_account_count: dev.linked_account_count,
      },
    });
  };

  const addDeviceLinkForTx = (tx: BankTransactionRecord) => {
    const dev = deviceMap.get(tx.device_id);
    const senderAcc = accountMap.get(tx.sender_account_id);
    const isForeignDevice = senderAcc && tx.device_id !== senderAcc.registered_device_id;
    if (!dev) return;
    if (dev.risk_score >= 60 || (tx.is_suspicious && isForeignDevice)) {
      ensureDeviceNode(dev.device_id);
      ensureAccountNode(tx.sender_account_id);
      const devEdgeId = `DEVLINK-${dev.device_id}->${tx.sender_account_id}`;
      const existingDevEdge = edgesMap.get(devEdgeId);
      if (existingDevEdge) {
        if (!existingDevEdge.transactionIds.includes(tx.transaction_id)) {
          existingDevEdge.transactionIds.push(tx.transaction_id);
          existingDevEdge.transactionCount += 1;
        }
        existingDevEdge.amount += tx.amount;
      } else {
        edgesMap.set(devEdgeId, {
          id: devEdgeId,
          source: dev.device_id,
          target: tx.sender_account_id,
          label: isForeignDevice
            ? `FOREIGN DEVICE (${dev.device_id})`
            : `SHARED DEVICE (${dev.device_id})`,
          edgeType: 'USES_DEVICE',
          amount: tx.amount,
          transactionCount: 1,
          channel: dev.device_type,
          timestamp: tx.timestamp,
          riskScore: Math.max(dev.risk_score, tx.risk_score),
          isSuspicious: true,
          transactionIds: [tx.transaction_id],
          flagReasons: isForeignDevice
            ? [`Unregistered Foreign Device (${dev.ip_subnet}) replacing ${senderAcc?.registered_device_id}`]
            : [`Shared Device Fingerprint (${dev.device_fingerprint}) across multiple accounts`],
        });
      }
    }
  };

  const addAggregatedOrDirectEdge = (
    tx: BankTransactionRecord,
    forceIndividual: boolean = false
  ) => {
    if (
      options.channelFilter &&
      options.channelFilter !== 'ALL' &&
      tx.channel !== options.channelFilter
    ) {
      return;
    }
    const sourceId = tx.sender_account_id;
    const targetId = tx.merchant_id ? tx.merchant_id : tx.receiver_account_id;
    if (!sourceId || !targetId || sourceId === targetId) return;

    ensureAccountNode(sourceId);
    if (tx.merchant_id) {
      ensureMerchantNode(tx.merchant_id);
      if (tx.receiver_account_id) {
        ensureAccountNode(tx.receiver_account_id);
        const settleEdgeKey = `SETTLE-${tx.merchant_id}->${tx.receiver_account_id}`;
        const existingSettle = edgesMap.get(settleEdgeKey);
        if (existingSettle) {
          existingSettle.amount += tx.amount;
          existingSettle.transactionCount += 1;
          existingSettle.riskScore = Math.max(existingSettle.riskScore, tx.risk_score);
          existingSettle.isSuspicious = existingSettle.isSuspicious || tx.is_suspicious;
          if (!existingSettle.transactionIds.includes(tx.transaction_id)) {
            existingSettle.transactionIds.push(tx.transaction_id);
          }
          existingSettle.label = `SETTLES ₹${(existingSettle.amount / 1000).toFixed(1)}k (${existingSettle.transactionCount} tx)`;
        } else {
          edgesMap.set(settleEdgeKey, {
            id: settleEdgeKey,
            source: tx.merchant_id,
            target: tx.receiver_account_id,
            label: `SETTLES ₹${(tx.amount / 1000).toFixed(1)}k`,
            edgeType: 'SETTLEMENT_LINK',
            amount: tx.amount,
            transactionCount: 1,
            channel: 'Merchant Settlement',
            timestamp: tx.timestamp,
            riskScore: tx.risk_score,
            isSuspicious: tx.is_suspicious,
            transactionIds: [tx.transaction_id],
            flagReasons: [...tx.flag_reasons],
          });
        }
      }
    } else {
      ensureAccountNode(targetId);
    }

    const edgeKey = forceIndividual ? tx.transaction_id : `${sourceId}->${targetId}`;
    const existingEdge = edgesMap.get(edgeKey);
    if (existingEdge) {
      existingEdge.amount += tx.amount;
      existingEdge.transactionCount += 1;
      existingEdge.riskScore = Math.max(existingEdge.riskScore, tx.risk_score);
      existingEdge.isSuspicious = existingEdge.isSuspicious || tx.is_suspicious;
      if (tx.status !== 'REVERSED') {
        existingEdge.status = tx.status;
      }
      if (!existingEdge.transactionIds.includes(tx.transaction_id)) {
        existingEdge.transactionIds.push(tx.transaction_id);
      }
      for (const r of tx.flag_reasons) {
        if (!existingEdge.flagReasons.includes(r)) existingEdge.flagReasons.push(r);
      }
      existingEdge.label = `₹${(existingEdge.amount / 1000).toFixed(1)}k (${existingEdge.transactionCount} tx)`;
    } else {
      edgesMap.set(edgeKey, {
        id: edgeKey,
        source: sourceId,
        target: targetId,
        label: forceIndividual
          ? `₹${tx.amount.toLocaleString('en-IN')} (${tx.channel})`
          : `₹${(tx.amount / 1000).toFixed(1)}k`,
        edgeType: forceIndividual ? 'TRANSACTION' : 'AGGREGATED_FLOW',
        amount: tx.amount,
        transactionCount: 1,
        channel: tx.channel,
        timestamp: tx.timestamp,
        riskScore: tx.risk_score,
        isSuspicious: tx.is_suspicious,
        status: tx.status,
        isSimulated: tx.is_simulated,
        transactionIds: [tx.transaction_id],
        flagReasons: [...tx.flag_reasons],
      });
    }
  };

  let highlightedPath: string[] | undefined;

  if (viewMode === 'suspicious_network') {
    const alertTxIds = new Set(analysis.alerts.flatMap((a) => a.related_transaction_ids));
    const suspiciousTxs = analysis.transactions.filter((t) => {
      if (options.clusterId && options.clusterId !== 'ALL') {
        const cl = analysis.clusters.find((c) => c.cluster_id === options.clusterId);
        return cl ? cl.transaction_ids.includes(t.transaction_id) : t.is_suspicious;
      }
      return t.is_suspicious || alertTxIds.has(t.transaction_id);
    });

    for (const tx of suspiciousTxs) {
      addAggregatedOrDirectEdge(tx, false);
      addDeviceLinkForTx(tx);
    }
  } else if (viewMode === 'account_investigation') {
    const focalId =
      options.accountId ||
      analysis.alerts[0]?.primary_account_id ||
      analysis.accounts[0]?.account_id ||
      'ACC-CBE-0020';
    const maxHops = Math.min(3, Math.max(1, options.hopDepth ?? 1));
    const frontier = new Set<string>([focalId]);
    const visited = new Set<string>([focalId]);

    ensureAccountNode(focalId);

    for (let hop = 1; hop <= maxHops; hop++) {
      const nextFrontier = new Set<string>();
      for (const tx of analysis.transactions) {
        const touchesFrontier =
          frontier.has(tx.sender_account_id) || frontier.has(tx.receiver_account_id);
        if (!touchesFrontier) continue;

        addAggregatedOrDirectEdge(tx, hop === 1 && maxHops === 1);
        addDeviceLinkForTx(tx);
        if (!visited.has(tx.sender_account_id)) {
          visited.add(tx.sender_account_id);
          nextFrontier.add(tx.sender_account_id);
        }
        if (!visited.has(tx.receiver_account_id)) {
          visited.add(tx.receiver_account_id);
          nextFrontier.add(tx.receiver_account_id);
        }
      }
      frontier.clear();
      for (const nxt of nextFrontier) frontier.add(nxt);
    }

    const focalAcc = accountMap.get(focalId);
    if (focalAcc) {
      ensureDeviceNode(focalAcc.registered_device_id);
      const regEdgeId = `REGDEV-${focalId}`;
      if (!edgesMap.has(regEdgeId)) {
        edgesMap.set(regEdgeId, {
          id: regEdgeId,
          source: focalAcc.registered_device_id,
          target: focalId,
          label: 'REGISTERED_DEVICE',
          edgeType: 'USES_DEVICE',
          amount: 0,
          transactionCount: 1,
          channel: 'Device Telemetry',
          timestamp: focalAcc.opening_date,
          riskScore: 10,
          isSuspicious: false,
          transactionIds: [],
          flagReasons: [],
        });
      }
    }
  } else if (viewMode === 'transaction_path') {
    const srcId = options.sourceAccountId || 'ACC-CBE-0011';
    const dstId = options.targetAccountId || 'ACC-CBE-0098';
    const { accounts: foundAccs, transactions: foundTxs } = findDirectedTransactionPath(
      analysis.transactions,
      srcId,
      dstId
    );

    if (foundTxs.length > 0) {
      highlightedPath = foundAccs;
      for (const tx of foundTxs) {
        addAggregatedOrDirectEdge(tx, true);
        addDeviceLinkForTx(tx);
      }
      for (const tx of analysis.transactions) {
        if (
          tx.is_suspicious &&
          (foundAccs.includes(tx.sender_account_id) || foundAccs.includes(tx.receiver_account_id))
        ) {
          addAggregatedOrDirectEdge(tx, false);
        }
      }
    } else {
      ensureAccountNode(srcId);
      ensureAccountNode(dstId);
      for (const tx of analysis.transactions) {
        if (
          tx.sender_account_id === srcId ||
          tx.receiver_account_id === srcId ||
          tx.sender_account_id === dstId ||
          tx.receiver_account_id === dstId
        ) {
          addAggregatedOrDirectEdge(tx, true);
        }
      }
    }
  } else {
    // View A: branch_overview — Full-Fledged Branch Network Graph (supports optional clusterId focus)
    if (options.clusterId && options.clusterId !== 'ALL') {
      const targetCluster = analysis.clusters.find((c) => c.cluster_id === options.clusterId);
      if (targetCluster) {
        const clusterAccSet = new Set(targetCluster.account_ids);
        const clusterTxSet = new Set(targetCluster.transaction_ids);
        for (const tx of analysis.transactions) {
          if (
            clusterTxSet.has(tx.transaction_id) ||
            clusterAccSet.has(tx.sender_account_id) ||
            clusterAccSet.has(tx.receiver_account_id)
          ) {
            addAggregatedOrDirectEdge(tx, false);
            addDeviceLinkForTx(tx);
          }
        }
      }
    } else {
      const alertTxIds = new Set(analysis.alerts.flatMap((a) => a.related_transaction_ids));
      const suspiciousTxs = analysis.transactions.filter(
        (t) => t.is_suspicious || alertTxIds.has(t.transaction_id)
      );
      for (const tx of suspiciousTxs) {
        addAggregatedOrDirectEdge(tx, false);
        addDeviceLinkForTx(tx);
      }

      for (const tx of analysis.transactions) {
        if (
          LEGIT_COMMERCIAL_CYCLE_ACCOUNTS.has(tx.sender_account_id) &&
          LEGIT_COMMERCIAL_CYCLE_ACCOUNTS.has(tx.receiver_account_id)
        ) {
          addAggregatedOrDirectEdge(tx, false);
        }
      }

      if (analysis.transactions.length <= FULL_RENDER_TRANSACTION_LIMIT) {
        for (const tx of analysis.transactions) {
          if (tx.is_suspicious || alertTxIds.has(tx.transaction_id)) continue;
          addAggregatedOrDirectEdge(tx, false);
        }
      } else {
        const activeNodeIds = new Set(nodesMap.keys());
        const connectedNormalTxs = [...analysis.transactions]
          .filter(
            (t) =>
              !t.is_suspicious &&
              (activeNodeIds.has(t.sender_account_id) || activeNodeIds.has(t.receiver_account_id))
          )
          .sort((a, b) => b.amount - a.amount)
          .slice(0, STRESS_SCALE_NORMAL_EDGE_CAP);

        for (const tx of connectedNormalTxs) {
          addAggregatedOrDirectEdge(tx, false);
        }
      }
    }
  }

  let finalNodes = Array.from(nodesMap.values());
  let finalEdges = Array.from(edgesMap.values());

  if (options.minRiskLevel && options.minRiskLevel !== 'ALL') {
    const minScore = resolveMinRiskScore(options.minRiskLevel);
    const allowedNodeIds = new Set(
      finalNodes.filter((n) => n.riskScore >= minScore).map((n) => n.id)
    );
    finalEdges = finalEdges.filter(
      (e) => allowedNodeIds.has(e.source) || allowedNodeIds.has(e.target) || e.riskScore >= minScore
    );
    const edgeEndpoints = new Set<string>();
    for (const e of finalEdges) {
      edgeEndpoints.add(e.source);
      edgeEndpoints.add(e.target);
    }
    finalNodes = finalNodes.filter((n) => allowedNodeIds.has(n.id) || edgeEndpoints.has(n.id));
  }

  if (options.searchQuery && options.searchQuery.trim().length > 0) {
    const q = options.searchQuery.trim().toLowerCase();
    const matchedIds = new Set(
      finalNodes
        .filter(
          (n) =>
            n.id.toLowerCase().includes(q) ||
            n.label.toLowerCase().includes(q) ||
            String(n.metadata.customer_name ?? '')
              .toLowerCase()
              .includes(q) ||
            String(n.metadata.merchant_name ?? '')
              .toLowerCase()
              .includes(q)
        )
        .map((n) => n.id)
    );
    if (matchedIds.size > 0) {
      finalEdges = finalEdges.filter((e) => matchedIds.has(e.source) || matchedIds.has(e.target));
      const connectedIds = new Set<string>(matchedIds);
      for (const e of finalEdges) {
        connectedIds.add(e.source);
        connectedIds.add(e.target);
      }
      finalNodes = finalNodes.filter((n) => connectedIds.has(n.id));
    } else {
      finalNodes = [];
      finalEdges = [];
    }
  }

  return {
    viewMode,
    nodes: finalNodes,
    edges: finalEdges,
    totalUnderlyingNodes:
      analysis.accounts.length + analysis.merchants.length + analysis.devices.length,
    totalUnderlyingEdges: analysis.transactions.length,
    summary: `Displaying ${finalNodes.length} entities and ${finalEdges.length} flow corridors from ${analysis.accounts.length.toLocaleString()} branch accounts and ${analysis.transactions.length.toLocaleString()} transactions.`,
    highlightedPath,
  };
}
