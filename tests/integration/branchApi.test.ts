import request from 'supertest';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { seedOrResetBranchDataset } from '../../server/services/branchIntelligenceStore';
import { createTestApp } from '../helpers/testAppFactory';

// Mock Gemini SDK boundary so no real API key or external network call is ever required
vi.mock('@google/genai', () => ({
  GoogleGenAI: class MockGoogleGenAI {
    models = {
      generateContent: vi.fn(async () => ({
        text: 'Mocked Gemini analytical narrative grounded in deterministic branch findings.',
      })),
    };
  },
  Type: { OBJECT: 'OBJECT', STRING: 'STRING', ARRAY: 'ARRAY', NUMBER: 'NUMBER' },
}));

describe('Branch Intelligence Express API — Integration Tests', () => {
  const app = createTestApp();

  beforeAll(() => {
    // Ensure a clean deterministic baseline before running API integration tests
    seedOrResetBranchDataset({ forceReset: true, transactionCount: 425 });
  });

  afterAll(() => {
    // Clean up any mutations made during tests so store returns to pristine deterministic baseline
    seedOrResetBranchDataset({ forceReset: true, transactionCount: 425 });
  });

  it('loads branch overview metrics and supports channel filtering', async () => {
    const res = await request(app).get('/api/v1/branch/overview');
    expect(res.status).toBe(200);
    expect(res.body.metrics.totalAccounts).toBe(120);
    expect(res.body.metrics.totalTransactionsAnalysed).toBe(425);
    expect(Array.isArray(res.body.alerts)).toBe(true);
    expect(res.body.alerts.length).toBeGreaterThan(0);
    expect(Array.isArray(res.body.clusters)).toBe(true);
    expect(Array.isArray(res.body.cases)).toBe(true);
    expect(res.body.cases.length).toBeGreaterThanOrEqual(5);

    const filtered = await request(app).get('/api/v1/branch/overview?channel=UPI');
    expect(filtered.status).toBe(200);
    expect(filtered.body.metrics.totalTransactionsAnalysed).toBeLessThan(425);
    expect(filtered.body.metrics.totalTransactionsAnalysed).toBeGreaterThan(0);
  });

  it('serves complete Firestore sync payload with all 425 transactions and investigation notes', async () => {
    const res = await request(app).get('/api/v1/branch/firestore-payload');
    expect(res.status).toBe(200);
    expect(res.body.accounts).toHaveLength(120);
    expect(res.body.transactions).toHaveLength(425);
    expect(res.body.merchants).toHaveLength(20);
    expect(res.body.devices).toHaveLength(24);
    expect(res.body.beneficiaries).toHaveLength(20);
    expect(Array.isArray(res.body.alerts)).toBe(true);
    expect(Array.isArray(res.body.cases)).toBe(true);
    expect(Array.isArray(res.body.investigation_notes)).toBe(true);
  });

  it('re-runs deterministic fraud detection cleanly via POST /api/v1/branch/rerun-detection', async () => {
    const res = await request(app).post('/api/v1/branch/rerun-detection');
    expect(res.status).toBe(200);
    expect(res.body.message).toContain('Re-evaluated 120 accounts');
    expect(res.body.metrics.totalTransactionsAnalysed).toBe(425);
  });

  it('returns valid full-fledged branch graph payloads for branch_overview and suspicious_network views', async () => {
    const overviewGraph = await request(app).get('/api/v1/branch/graph?viewMode=branch_overview');
    expect(overviewGraph.status).toBe(200);
    expect(overviewGraph.body.graph.viewMode).toBe('branch_overview');
    expect(overviewGraph.body.graph.nodes.length).toBeGreaterThanOrEqual(100);
    expect(overviewGraph.body.graph.edges.length).toBeGreaterThanOrEqual(200);

    const suspGraph = await request(app).get('/api/v1/branch/graph?viewMode=suspicious_network');
    expect(suspGraph.status).toBe(200);
    expect(suspGraph.body.graph.nodes.length).toBeGreaterThan(0);
  });

  it('supports accounts directory search, single account deep view, and 404 on unknown account', async () => {
    const listRes = await request(app).get('/api/v1/branch/accounts?limit=25&risk=Critical');
    expect(listRes.status).toBe(200);
    expect(listRes.body.accounts.length).toBeGreaterThan(0);
    expect(listRes.body.accounts.length).toBeLessThanOrEqual(25);

    const sampleAccId = listRes.body.accounts[0].account_id;
    const detailRes = await request(app).get(`/api/v1/branch/accounts/${sampleAccId}`);
    expect(detailRes.status).toBe(200);
    expect(detailRes.body.account.account_id).toBe(sampleAccId);
    expect(Array.isArray(detailRes.body.incomingTransactions)).toBe(true);
    expect(Array.isArray(detailRes.body.outgoingTransactions)).toBe(true);
    expect(detailRes.body.egoGraph).toBeDefined();

    const notFound = await request(app).get('/api/v1/branch/accounts/ACC-DOES-NOT-EXIST');
    expect(notFound.status).toBe(404);
    expect(notFound.body.error).toBeDefined();
  });

  it('supports single transaction inspection and returns 404 for unknown transactions', async () => {
    const payload = await request(app).get('/api/v1/branch/firestore-payload');
    const txId = payload.body.transactions[0].transaction_id;

    const txRes = await request(app).get(`/api/v1/branch/transactions/${txId}`);
    expect(txRes.status).toBe(200);
    expect(txRes.body.transaction.transaction_id).toBe(txId);
    expect(txRes.body.sender).toBeDefined();

    const missingTx = await request(app).get('/api/v1/branch/transactions/TX-NONEXISTENT-99999');
    expect(missingTx.status).toBe(404);
  });

  it('supports merchant directory listing and risk filtering', async () => {
    const res = await request(app).get('/api/v1/branch/merchants?risk=Critical');
    expect(res.status).toBe(200);
    expect(res.body.totalMerchants).toBeGreaterThan(0);
    expect(res.body.merchants.every((m: { risk_level: string }) => m.risk_level === 'Critical')).toBe(
      true
    );
  });

  it('validates alert status transitions and rejects invalid alert statuses or unknown IDs', async () => {
    const alertsRes = await request(app).get('/api/v1/branch/alerts');
    expect(alertsRes.status).toBe(200);
    const firstAlertId = alertsRes.body.alerts[0].alert_id;

    const invalidStatus = await request(app)
      .patch(`/api/v1/branch/alerts/${firstAlertId}/status`)
      .send({ status: 'INVALID_STATE' });
    expect(invalidStatus.status).toBe(400);

    const missingAlert = await request(app)
      .patch('/api/v1/branch/alerts/ALT-MISSING-999/status')
      .send({ status: 'UNDER_REVIEW' });
    expect(missingAlert.status).toBe(404);

    const validUpdate = await request(app)
      .patch(`/api/v1/branch/alerts/${firstAlertId}/status`)
      .send({ status: 'UNDER_REVIEW' });
    expect(validUpdate.status).toBe(200);
    expect(validUpdate.body.alert.status).toBe('UNDER_REVIEW');
  });

  it('validates investigation case creation, status updates, and analyst notes', async () => {
    // Missing required field -> 400
    const missingField = await request(app).post('/api/v1/branch/cases').send({ title: 'No Acc' });
    expect(missingField.status).toBe(400);

    // Valid creation -> 200
    const created = await request(app).post('/api/v1/branch/cases').send({
      title: 'Integration Test Case',
      primary_account_id: 'ACC-CBE-0001',
      priority: 'High',
      summary: 'Created by automated Supertest integration suite.',
    });
    expect(created.status).toBe(200);
    const caseId = created.body.caseRecord.case_id;
    expect(caseId).toBeDefined();

    // Invalid case status -> 400
    const badStatus = await request(app)
      .patch(`/api/v1/branch/cases/${caseId}/status`)
      .send({ status: 'NOT_A_STATUS' });
    expect(badStatus.status).toBe(400);

    // Valid status transition -> 200
    const goodStatus = await request(app)
      .patch(`/api/v1/branch/cases/${caseId}/status`)
      .send({ status: 'Under Review' });
    expect(goodStatus.status).toBe(200);
    expect(goodStatus.body.caseRecord.status).toBe('Under Review');

    // Empty note -> 400
    const emptyNote = await request(app)
      .post(`/api/v1/branch/cases/${caseId}/notes`)
      .send({ note_text: '   ' });
    expect(emptyNote.status).toBe(400);

    // Valid note -> 200
    const validNote = await request(app)
      .post(`/api/v1/branch/cases/${caseId}/notes`)
      .send({ author: 'QA Automated Analyst', note_text: 'Verified transaction trail.' });
    expect(validNote.status).toBe(200);
    expect(validNote.body.caseRecord.notes.length).toBeGreaterThan(0);
  });

  it('executes isolated fraud simulations and resets cleanly', async () => {
    const simRes = await request(app)
      .post('/api/v1/branch/simulate')
      .send({ scenarioType: 'circular_transfer' });
    expect(simRes.status).toBe(200);
    expect(simRes.body.simulation.is_isolated_simulation).toBe(true);
    expect(simRes.body.simulation.detected_alerts.length).toBeGreaterThan(0);

    const resetRes = await request(app).post('/api/v1/branch/simulate/reset');
    expect(resetRes.status).toBe(200);
    expect(resetRes.body.activeSimulation).toBeNull();
  });

  it('returns consistent evaluation metrics and validates copilot inputs', async () => {
    const evalRes = await request(app).get('/api/v1/branch/evaluation');
    expect(evalRes.status).toBe(200);
    expect(evalRes.body.report.transactionsAnalysed).toBe(425);
    expect(evalRes.body.report.negativeControlCheck.passed).toBe(true);

    const badCopilot = await request(app).post('/api/v1/branch/copilot').send({ question: '   ' });
    expect(badCopilot.status).toBe(400);

    const okCopilot = await request(app)
      .post('/api/v1/branch/copilot')
      .send({ question: 'Summarize the highest-risk fraud clusters in this branch.' });
    expect(okCopilot.status).toBe(200);
    expect(typeof okCopilot.body.answerMarkdown).toBe('string');
    expect(okCopilot.body.answerMarkdown.length).toBeGreaterThan(10);
    expect(Array.isArray(okCopilot.body.verifiedFacts)).toBe(true);
  });

  it('rejects invalid dataset correction payloads cleanly', async () => {
    const badEntity = await request(app)
      .post('/api/v1/branch/dataset/correct')
      .send({ entityType: 'unknown_table', entityId: 'ID-1', updates: {} });
    expect(badEntity.status).toBe(400);

    const missingEntity = await request(app)
      .post('/api/v1/branch/dataset/correct')
      .send({ entityType: 'account', entityId: 'ACC-DOES-NOT-EXIST', updates: { status: 'ACTIVE' } });
    expect(missingEntity.status).toBe(404);
  });
});
