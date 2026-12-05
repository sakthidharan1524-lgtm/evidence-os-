import { describe, expect, it } from 'vitest';
import type { BranchGraphEdge, BranchGraphNode } from '../../shared/branchIntelligenceTypes';
import {
  buildCytoscapeElements,
  buildCytoscapeLayoutConfig,
  buildCytoscapeStylesheet,
  computeStructuredClusterPositions,
  getEdgeColor,
  getNodeColor,
  getRiskBadgeStyle,
} from '../../src/components/branch/graph/cytoscapeLayout';

function makeNode(overrides: Partial<BranchGraphNode> & { id: string }): BranchGraphNode {
  return {
    label: overrides.id,
    entityType: 'account',
    subType: 'savings',
    riskScore: 15,
    riskLevel: 'Low',
    totalVolume: 50000,
    transactionCount: 2,
    degree: 2,
    isSuspicious: false,
    metadata: {},
    ...overrides,
  };
}

function makeEdge(
  overrides: Partial<BranchGraphEdge> & { id: string; source: string; target: string }
): BranchGraphEdge {
  return {
    label: '₹10.0k',
    edgeType: 'AGGREGATED_FLOW',
    amount: 10000,
    transactionCount: 1,
    channel: 'UPI',
    timestamp: '2026-11-10T10:00:00.000Z',
    riskScore: 10,
    isSuspicious: false,
    transactionIds: [overrides.id],
    flagReasons: [],
    ...overrides,
  };
}

describe('Cytoscape Graph Layout & Styling Utilities', () => {
  it('assigns distinct risk- and entity-based node colors', () => {
    expect(getNodeColor(makeNode({ id: 'A1', riskLevel: 'Critical', riskScore: 92 })).bg).toBe(
      '#dc2626'
    );
    expect(getNodeColor(makeNode({ id: 'A2', riskLevel: 'High', riskScore: 70 })).bg).toBe(
      '#ea580c'
    );
    expect(getNodeColor(makeNode({ id: 'A3', riskLevel: 'Medium', riskScore: 45 })).bg).toBe(
      '#d97706'
    );
    expect(getNodeColor(makeNode({ id: 'A4', riskLevel: 'Low', riskScore: 10 })).bg).toBe(
      '#14532d'
    );
    expect(
      getNodeColor(makeNode({ id: 'M1', entityType: 'merchant', riskScore: 85 })).bg
    ).toBe('#b91c1c');
    expect(
      getNodeColor(makeNode({ id: 'M2', entityType: 'merchant', riskScore: 20 })).bg
    ).toBe('#1e3a8a');
    expect(
      getNodeColor(makeNode({ id: 'D1', entityType: 'device', riskScore: 88 })).bg
    ).toBe('#9333ea');
    expect(
      getNodeColor(makeNode({ id: 'B1', entityType: 'beneficiary', riskScore: 10 })).bg
    ).toBe('#0369a1');
  });

  it('maps edge types, statuses, and risk tiers to deterministic colors', () => {
    expect(getEdgeColor(makeEdge({ id: 'E1', source: 'D1', target: 'A1', edgeType: 'USES_DEVICE' }))).toBe('#9333ea');
    expect(getEdgeColor(makeEdge({ id: 'E2', source: 'M1', target: 'A1', edgeType: 'SETTLEMENT_LINK' }))).toBe('#1d4ed8');
    expect(getEdgeColor(makeEdge({ id: 'E3', source: 'A1', target: 'A2', status: 'REVERSED' }))).toBe('#15803d');
    expect(getEdgeColor(makeEdge({ id: 'E4', source: 'A1', target: 'A2', isSuspicious: true, riskScore: 90 }))).toBe('#dc2626');
    expect(getEdgeColor(makeEdge({ id: 'E5', source: 'A1', target: 'A2', riskScore: 65 }))).toBe('#ea580c');
    expect(getEdgeColor(makeEdge({ id: 'E6', source: 'A1', target: 'A2', riskScore: 40 }))).toBe('#d97706');
    expect(getEdgeColor(makeEdge({ id: 'E7', source: 'A1', target: 'A2', riskScore: 10 }))).toBe('#94a3b8');
  });

  it('places focal node at center for small ego graphs (<= 16 nodes)', () => {
    const nodes = [
      makeNode({ id: 'ACC-CBE-0094', riskScore: 95, riskLevel: 'Critical', isSuspicious: true }),
      makeNode({ id: 'ACC-CBE-0095' }),
      makeNode({ id: 'ACC-CBE-0096' }),
    ];
    const edges = [
      makeEdge({ id: 'E1', source: 'ACC-CBE-0094', target: 'ACC-CBE-0095' }),
      makeEdge({ id: 'E2', source: 'ACC-CBE-0094', target: 'ACC-CBE-0096' }),
    ];

    const positions = computeStructuredClusterPositions(nodes, edges);
    expect(positions['ACC-CBE-0094']).toEqual({ x: 480, y: 320 });
    expect(positions['ACC-CBE-0095']).toBeDefined();
    expect(positions['ACC-CBE-0096']).toBeDefined();
    expect(positions['ACC-CBE-0095']).not.toEqual(positions['ACC-CBE-0096']);
  });

  it('organizes large multi-cluster graphs deterministically without missing coordinates', () => {
    const nodes: BranchGraphNode[] = [
      // Suspicious circular cluster (3 accounts)
      makeNode({ id: 'ACC-CBE-0001', clusterId: 'CLU-CIRC-1', isSuspicious: true, riskScore: 92, riskLevel: 'Critical' }),
      makeNode({ id: 'ACC-CBE-0002', clusterId: 'CLU-CIRC-1', isSuspicious: true, riskScore: 90, riskLevel: 'Critical' }),
      makeNode({ id: 'ACC-CBE-0003', clusterId: 'CLU-CIRC-1', isSuspicious: true, riskScore: 88, riskLevel: 'Critical' }),
      // Legitimate negative control cycle
      makeNode({ id: 'ACC-CBE-0109', subType: 'current' }),
      makeNode({ id: 'ACC-CBE-0110', subType: 'current' }),
      makeNode({ id: 'ACC-CBE-0111', subType: 'current' }),
      // Device hub + satellites
      makeNode({ id: 'DEV-CBE-023', entityType: 'device', clusterId: 'CLU-DEV-1', isSuspicious: true, riskScore: 89 }),
      ...Array.from({ length: 14 }, (_, idx) =>
        makeNode({
          id: `ACC-CBE-${String(idx + 20).padStart(4, '0')}`,
          subType: idx % 3 === 0 ? 'salary' : idx % 3 === 1 ? 'current' : 'savings',
        })
      ),
      makeNode({ id: 'MER-CBE-001', entityType: 'merchant', subType: 'Retail' }),
    ];

    const edges: BranchGraphEdge[] = [
      makeEdge({ id: 'E-C1', source: 'ACC-CBE-0001', target: 'ACC-CBE-0002', isSuspicious: true }),
      makeEdge({ id: 'E-DEV', source: 'DEV-CBE-023', target: 'ACC-CBE-0020', isSuspicious: true, edgeType: 'USES_DEVICE' }),
    ];

    const posA = computeStructuredClusterPositions(nodes, edges);
    const posB = computeStructuredClusterPositions(nodes, edges);

    expect(posA).toEqual(posB);
    expect(Object.keys(posA)).toHaveLength(nodes.length);

    const elements = buildCytoscapeElements(nodes, edges);
    expect(elements).toHaveLength(nodes.length + edges.length);
  });

  it('builds valid stylesheet, layout configs, and risk badge classes', () => {
    expect(buildCytoscapeStylesheet().length).toBeGreaterThan(5);
    expect(buildCytoscapeLayoutConfig('structured_clusters').name).toBe('preset');
    expect(buildCytoscapeLayoutConfig('cose_force').name).toBe('cose');
    expect(getRiskBadgeStyle('Critical')).toContain('red');
    expect(getRiskBadgeStyle('Low')).toContain('emerald');
  });
});
