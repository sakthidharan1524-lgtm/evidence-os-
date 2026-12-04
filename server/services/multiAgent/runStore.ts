import { MultiAgentRunResult } from '../../../src/types/multiAgent';

const MAX_STORED_RUNS = 40;
const persistedRuns: MultiAgentRunResult[] = [];

/**
 * Bounded in-process run store for Multi-Agent execution history on the Node BFF.
 * Authenticated browser sessions also persist run summaries to Firestore (/multiAgentRuns/{runId}).
 */
export function saveMultiAgentRun(run: MultiAgentRunResult): void {
  const existingIdx = persistedRuns.findIndex((r) => r.runId === run.runId);
  if (existingIdx >= 0) {
    persistedRuns[existingIdx] = run;
  } else {
    persistedRuns.unshift(run);
    if (persistedRuns.length > MAX_STORED_RUNS) {
      persistedRuns.length = MAX_STORED_RUNS;
    }
  }
}

export function listMultiAgentRuns(businessId?: string): MultiAgentRunResult[] {
  if (!businessId) return [...persistedRuns];
  return persistedRuns.filter((r) => r.businessId === businessId);
}

export function getMultiAgentRunById(runId: string): MultiAgentRunResult | null {
  return persistedRuns.find((r) => r.runId === runId) || null;
}
