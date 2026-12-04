import { GraphEdgeData } from '../types/evidenceos';

/**
 * Simple directed cycle detector mirroring Python NetworkX simple_cycles(max_len=4)
 * for instant interactive highlighting on the Transaction Network.
 */
export function detectDirectedCycles(edges: GraphEdgeData[], maxLength = 4): string[][] {
  const adj = new Map<string, string[]>();
  for (const e of edges) {
    const list = adj.get(e.source) ?? [];
    if (!list.includes(e.target)) list.push(e.target);
    adj.set(e.source, list);
  }

  const cycles: string[][] = [];
  const seenSignatures = new Set<string>();

  const dfs = (start: string, current: string, path: string[]) => {
    if (path.length > maxLength) return;
    const neighbors = adj.get(current) ?? [];
    for (const next of neighbors) {
      if (next === start && path.length >= 2) {
        const minNode = [...path].sort()[0];
        const minIdx = path.indexOf(minNode);
        const normalized = [...path.slice(minIdx), ...path.slice(0, minIdx)];
        const sig = normalized.join('->');
        if (!seenSignatures.has(sig)) {
          seenSignatures.add(sig);
          cycles.push([...normalized, normalized[0]]);
        }
      } else if (!path.includes(next)) {
        dfs(start, next, [...path, next]);
      }
    }
  };

  for (const node of adj.keys()) {
    dfs(node, node, [node]);
  }
  return cycles;
}

export function formatINR(amount: number | null | undefined): string {
  if (amount === null || amount === undefined || Number.isNaN(amount)) return '—';
  const sign = amount < 0 ? '-' : '';
  const abs = Math.abs(Math.round(amount));
  return `${sign}₹${abs.toLocaleString('en-IN')}`;
}
