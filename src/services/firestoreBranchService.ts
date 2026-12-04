/**
 * EvidenceOS — Client-Side Cloud Firestore Sync, Dataset Explorer & Verification Audit Service
 *
 * Public facade re-exporting cohesive Firestore submodules (`types`, `queries`, `sync`, `audit`)
 * so existing callers keep stable imports without coupling to internal file organization.
 */

export {
  FIRESTORE_BRANCH_COLLECTIONS,
  getFirebaseConnectionSummary,
  serializeFirestoreDocument,
  serializeFirestoreValue,
} from './firestore/types';

export type {
  AuditSectionName,
  BranchFirestorePayload,
  BranchSeedOverviewResponse,
  CollectionParitySummary,
  FirebaseVerificationReport,
  FirestoreBranchCollectionName,
  FirestoreCollectionMeta,
  FirestoreDocRecord,
  FirestoreJsonRecord,
  SeedingProgressStep,
  VerificationCheckItem,
} from './firestore/types';

export {
  fetchFirestoreCollectionCounts,
  fetchFirestoreCollectionDocuments,
} from './firestore/queries';

export {
  executeBranchDatasetSeed,
  syncAlertStatusToFirestore,
  syncCaseToFirestore,
  syncFullBranchDatasetToFirestore,
  syncSimulationRunToFirestore,
} from './firestore/sync';

export { runDashboardVsFirestoreAudit } from './firestore/audit';
