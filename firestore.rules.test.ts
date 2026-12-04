/**
 * EvidenceOS Financial Fraud Intelligence Network — Firestore Security Rules Verification Suite (Phase 0 TDD)
 * Verifies all 12 "Dirty Dozen" adversarial payloads are rejected with PERMISSION_DENIED.
 */

export interface SecurityTestCase {
  id: string;
  name: string;
  collection: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  auth: { uid: string; email_verified: boolean } | null;
  docId?: string;
  payload?: Record<string, unknown>;
  expected: 'PERMISSION_DENIED';
  enforcedBy: string;
}

export const dirtyDozenTestCases: SecurityTestCase[] = [
  {
    id: 'DD-01',
    name: 'Shadow Field Injection on BankAccount Create',
    collection: 'accounts',
    operation: 'create',
    docId: 'ACC-CBE-0001',
    auth: { uid: 'analyst_1', email_verified: true },
    payload: {
      ownerId: 'analyst_1',
      account_id: 'ACC-CBE-0001',
      customer_name: 'Karthik Subramanian',
      account_type: 'savings',
      branch_id: 'BR-CBE-RURAL-01',
      isWhitelistedAccount: true, // Ghost field
    },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidAccount() data.keys().hasOnly(...)',
  },
  {
    id: 'DD-02',
    name: 'Identity Spoofing on FraudAlert Create',
    collection: 'fraud_alerts',
    operation: 'create',
    docId: 'ALT-CBE-001',
    auth: { uid: 'analyst_1', email_verified: true },
    payload: { ownerId: 'analyst_2', alert_id: 'ALT-CBE-001', branch_id: 'BR-CBE-RURAL-01' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'data.ownerId == request.auth.uid',
  },
  {
    id: 'DD-03',
    name: 'Self-Assigned Admin Role on User Profile Create',
    collection: 'users',
    operation: 'create',
    docId: 'analyst_1',
    auth: { uid: 'analyst_1', email_verified: true },
    payload: { uid: 'analyst_1', role: 'admin', email: 'a@b.com', displayName: 'A', businessName: 'Coimbatore Rural Bank' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "isValidUser() data.role == 'analyst'",
  },
  {
    id: 'DD-04',
    name: 'Unverified Email Write Attempt',
    collection: 'simulation_runs',
    operation: 'create',
    docId: 'sim_unverified',
    auth: { uid: 'analyst_1', email_verified: false },
    payload: { ownerId: 'analyst_1', is_isolated_simulation: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isVerifiedUser() request.auth.token.email_verified == true',
  },
  {
    id: 'DD-05',
    name: 'Cross-User PII Read Attempt',
    collection: 'users',
    operation: 'get',
    docId: 'analyst_2',
    auth: { uid: 'analyst_1', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isOwner(userId)',
  },
  {
    id: 'DD-06',
    name: 'Blanket List Query Scraping on Bank Accounts',
    collection: 'accounts',
    operation: 'list',
    auth: { uid: 'analyst_1', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow list: if isSignedIn() && resource.data.ownerId == request.auth.uid',
  },
  {
    id: 'DD-07',
    name: 'Simulation Contamination (is_isolated_simulation: false)',
    collection: 'simulation_runs',
    operation: 'create',
    docId: 'sim_fake_live',
    auth: { uid: 'analyst_1', email_verified: true },
    payload: { ownerId: 'analyst_1', is_isolated_simulation: false },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidSimulationRun() data.is_isolated_simulation == true',
  },
  {
    id: 'DD-08',
    name: 'Investigation Note & Audit Trail Tampering',
    collection: 'investigation_notes',
    operation: 'update',
    docId: 'NOTE-001',
    auth: { uid: 'analyst_1', email_verified: true },
    payload: { note_text: 'tampered' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'allow update, delete: if false;',
  },
  {
    id: 'DD-09',
    name: 'Ground-Truth Evaluation Label Leakage Attempt',
    collection: 'evaluation_ground_truth',
    operation: 'get',
    docId: 'GT-MULE-01',
    auth: { uid: 'analyst_1', email_verified: true },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'match /evaluation_ground_truth/{truthId} { allow read, write: if false; }',
  },
  {
    id: 'DD-10',
    name: 'Terminal Closed Investigation Case Unlock',
    collection: 'investigations',
    operation: 'update',
    docId: 'CASE-001',
    auth: { uid: 'analyst_1', email_verified: true },
    payload: { status: 'Open', summary: 'Reopening closed case' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: "existing().status != 'Closed'",
  },
  {
    id: 'DD-11',
    name: 'Client Timestamp Forgery',
    collection: 'auditEvents',
    operation: 'create',
    docId: 'evt_backdated',
    auth: { uid: 'analyst_1', email_verified: true },
    payload: { createdAt: '2020-01-01T00:00:00Z' },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'incoming().createdAt == request.time',
  },
  {
    id: 'DD-12',
    name: 'Document ID Poisoning & Unbounded Array Injection',
    collection: 'investigations',
    operation: 'create',
    docId: 'x'.repeat(200),
    auth: { uid: 'analyst_1', email_verified: true },
    payload: { linked_transaction_ids: Array.from({ length: 50 }, (_, i) => `TXN-CBE-${i}`) },
    expected: 'PERMISSION_DENIED',
    enforcedBy: 'isValidId(investigationId) && data.linked_transaction_ids.size() <= 30',
  },
];
