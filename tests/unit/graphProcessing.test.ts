import { describe, expect, it } from 'vitest';
import {
  DEFAULT_DATASET_SEED,
  DEFAULT_TRANSACTION_COUNT,
  generateSyntheticBankDataset,
} from '../../shared/branchDatasetGenerator';
import {
  buildBranchGraphPayload,
  runFraudDetectionEngine,
} from '../../shared/fraudDetectionEngine';
import { GraphEdgeData, GraphNodeData } from '../../src/types/evidenceos';
import { detectDirectedCycles, formatINR as formatEngineINR } from '../../src/utils/financialEngines';
import {
  buildDeterministicGraphLayout,
  getCanonicalPositionForNode,
} from '../../src/utils/graphEngine';

function makeEdge(id: string, source: string, target: string): GraphEdgeData {
  return {
    id,
    source,
    target,
    relationship: 'TRANSFERS_TO',
    description: `Transfer ${id}`,
    sourceDocumentId: 'DOC-TEST',
    matchingMethod: 'exact_id',
    matchRationale: 'Synthetic graph unit test edge',
    verificationStatus: 'CORROBORATED',
  };
}

function makeNode(id: string, nodeType: GraphNodeData['nodeType'] = 'customer'): GraphNodeData {
  return {
    id,
    label: id,
    nodeType,
    identifier: id,
    verificationStatus: 'CORROBORATED',
  };
}

describe('Graph Processing & Cycle Detection Engine', () => {
  it('computes deterministic node coordinates, in/out degrees, and degree centrality', () => {
    const nodes: GraphNodeData[] = [
      makeNode('BUS-KAVERI', 'business'),
      makeNode('CUST-DYNAMIC-1', 'customer'),
      makeNode('SUP-DYNAMIC-1', 'supplier'),
    ];
    const edges: GraphEdgeData[] = [
      makeEdge('E1', 'CUST-DYNAMIC-1', 'BUS-KAVERI'),
      makeEdge('E2', 'BUS-KAVERI', 'SUP-DYNAMIC-1'),
    ];

    const positionedA = buildDeterministicGraphLayout(nodes, edges, 'transactions');
    const positionedB = buildDeterministicGraphLayout(nodes, edges, 'transactions');

    expect(positionedA).toEqual(positionedB);
    const center = positionedA.find((n) => n.id === 'BUS-KAVERI')!;
    expect(center.position).toEqual({ x: 0, y: 0 });
    expect(center.inDegree).toBe(1);
    expect(center.outDegree).toBe(1);
    expect(center.degreeCentrality).toBe(1);

    // Saved positions must override canonical defaults
    const withSaved = buildDeterministicGraphLayout(nodes, edges, 'transactions', {
      'BUS-KAVERI': { x: 123, y: 456 },
    });
    expect(withSaved.find((n) => n.id === 'BUS-KAVERI')?.position).toEqual({ x: 123, y: 456 });

    // Unknown node without type falls back to deterministic radial placement
    const fallbackPos = getCanonicalPositionForNode('CUSTOM-NODE-X', 3);
    expect(Number.isFinite(fallbackPos.x)).toBe(true);
    expect(Number.isFinite(fallbackPos.y)).toBe(true);
  });

  it('detects 2-hop, 3-hop, and 4-hop directed cycles without duplicates', () => {
    const edges: GraphEdgeData[] = [
      // 3-hop cycle: A -> B -> C -> A (with duplicate edge A -> B)
      makeEdge('E1', 'A', 'B'),
      makeEdge('E1-DUP', 'A', 'B'),
      makeEdge('E2', 'B', 'C'),
      makeEdge('E3', 'C', 'A'),
      // 2-hop cycle: X <-> Y
      makeEdge('E4', 'X', 'Y'),
      makeEdge('E5', 'Y', 'X'),
    ];

    const cycles = detectDirectedCycles(edges, 4);
    expect(cycles).toHaveLength(2);
    expect(cycles).toContainEqual(['A', 'B', 'C', 'A']);
    expect(cycles).toContainEqual(['X', 'Y', 'X']);
  });

  it('handles self-loops, disconnected components, and maxLength cutoffs safely', () => {
    const edges: GraphEdgeData[] = [
      // Self-loop (length 1, must NOT trigger a multi-node cycle)
      makeEdge('SELF', 'S1', 'S1'),
      // Disconnected acyclic chain
      makeEdge('C1', 'D1', 'D2'),
      makeEdge('C2', 'D2', 'D3'),
      // 5-hop cycle (exceeds maxLength = 4)
      makeEdge('L1', 'N1', 'N2'),
      makeEdge('L2', 'N2', 'N3'),
      makeEdge('L3', 'N3', 'N4'),
      makeEdge('L4', 'N4', 'N5'),
      makeEdge('L5', 'N5', 'N1'),
    ];

    expect(detectDirectedCycles(edges, 4)).toEqual([]);
    // With maxLength = 5, the 5-hop cycle IS detected
    const fiveHop = detectDirectedCycles(edges, 5);
    expect(fiveHop).toHaveLength(1);
    expect(fiveHop[0]).toEqual(['N1', 'N2', 'N3', 'N4', 'N5', 'N1']);
  });

  it('scales cleanly on large graph inputs (200 nodes, 400+ edges)', () => {
    const nodes: GraphNodeData[] = Array.from({ length: 200 }, (_, i) =>
      makeNode(`NODE-${i}`, i % 2 === 0 ? 'customer' : 'supplier')
    );
    const edges: GraphEdgeData[] = [];
    for (let i = 0; i < 199; i++) {
      edges.push(makeEdge(`CHAIN-${i}`, `NODE-${i}`, `NODE-${i + 1}`));
    }
    // Inject 2 clean 3-node cycles inside the large graph
    edges.push(
      makeEdge('CYC-A1', 'NODE-10', 'NODE-11'),
      makeEdge('CYC-A2', 'NODE-11', 'NODE-12'),
      makeEdge('CYC-A3', 'NODE-12', 'NODE-10'),
      makeEdge('CYC-B1', 'NODE-150', 'NODE-151'),
      makeEdge('CYC-B2', 'NODE-151', 'NODE-152'),
      makeEdge('CYC-B3', 'NODE-152', 'NODE-150')
    );

    const laidOut = buildDeterministicGraphLayout(nodes, edges, 'transactions');
    expect(laidOut).toHaveLength(200);
    const cycles = detectDirectedCycles(edges, 3);
    expect(cycles).toHaveLength(2);
  });

  it('builds valid BranchGraphPayload across all 4 investigation view modes and filters', () => {
    const dataset = generateSyntheticBankDataset(DEFAULT_DATASET_SEED, DEFAULT_TRANSACTION_COUNT);
    const analysis = runFraudDetectionEngine({
      branch: dataset.branch,
      accounts: dataset.accounts,
      merchants: dataset.merchants,
      devices: dataset.devices,
      beneficiaries: dataset.beneficiaries,
      transactions: dataset.transactions,
    });

    const overview = buildBranchGraphPayload(analysis, { viewMode: 'branch_overview' });
    expect(overview.nodes.length).toBeGreaterThanOrEqual(100);
    expect(overview.edges.length).toBeGreaterThanOrEqual(200);
    const overviewNodeIds = new Set(overview.nodes.map((n) => n.id));
    for (const edge of overview.edges) {
      expect(overviewNodeIds.has(edge.source)).toBe(true);
      expect(overviewNodeIds.has(edge.target)).toBe(true);
    }

    const suspicious = buildBranchGraphPayload(analysis, { viewMode: 'suspicious_network' });
    expect(suspicious.nodes.length).toBeGreaterThan(0);
    expect(suspicious.edges.length).toBeGreaterThan(0);

    const focalAcc = analysis.alerts[0].primary_account_id;
    const ego1 = buildBranchGraphPayload(analysis, {
      viewMode: 'account_investigation',
      accountId: focalAcc,
      hopDepth: 1,
    });
    const ego2 = buildBranchGraphPayload(analysis, {
      viewMode: 'account_investigation',
      accountId: focalAcc,
      hopDepth: 2,
    });
    expect(ego1.nodes.some((n) => n.id === focalAcc)).toBe(true);
    expect(ego2.nodes.length).toBeGreaterThanOrEqual(ego1.nodes.length);

    const targetAcc =
      analysis.alerts[0].related_account_ids.find((id) => id !== focalAcc) ?? focalAcc;
    const pathView = buildBranchGraphPayload(analysis, {
      viewMode: 'transaction_path',
      sourceAccountId: focalAcc,
      targetAccountId: targetAcc,
    });
    expect(pathView.viewMode).toBe('transaction_path');
    expect(pathView.nodes.length).toBeGreaterThan(0);

    // Filter by channel and cluster
    const clusterId = analysis.clusters[0].cluster_id;
    const filtered = buildBranchGraphPayload(analysis, {
      viewMode: 'suspicious_network',
      clusterId,
      minRiskLevel: 'High',
    });
    expect(filtered.nodes.length).toBeGreaterThan(0);

    // Utility check for financialEngines formatINR
    expect(formatEngineINR(-4500)).toBe('-₹4,500');
    expect(formatEngineINR(undefined)).toBe('—');
  });
});
