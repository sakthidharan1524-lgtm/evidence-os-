# EvidenceOS Financial Fraud Intelligence Network — Firestore Security Specification

## 1. Data Invariants
1. **Strict Ownership Isolation (PII, Bank Branch & Fraud Investigation Records):** Every document across `/users`, `/branches`, `/accounts`, `/transactions`, `/merchants`, `/beneficiaries`, `/devices`, `/fraud_alerts`, `/investigations`, `/investigation_notes`, `/simulation_runs`, `/dataset_metadata`, `/documents`, `/manualCorrections`, `/findingReviews`, `/auditEvents`, `/multiAgentRuns`, and `/privacyPolicies` is strictly owned by `ownerId == request.auth.uid` (or `userId == request.auth.uid` for `/users`). Cross-user read, list, update, or delete is categorically denied.
2. **Ground-Truth Evaluation Isolation:** `/evaluation_ground_truth/{truthId}` is strictly denied (`allow read, write: if false;`) to all client connections so neither client SDKs nor client-accessible queries can leak planted scenario labels.
3. **Verified Identity Gate:** All writes require `request.auth != null && request.auth.token.email_verified == true`.
4. **No Self-Assigned Privileges:** `/users/{userId}` only permits `role == 'analyst'` on create and forbids mutating `role`, `uid`, `email`, or `createdAt` on update.
5. **Fraud Simulation Isolation:** Every document in `/simulation_runs/{runId}` MUST satisfy `is_isolated_simulation == true`, preventing hypothetical simulation scenarios from contaminating baseline branch records.
6. **Audit, Note & Correction Immutability:** `/manualCorrections/{correctionId}`, `/investigation_notes/{noteId}`, and `/auditEvents/{eventId}` are append-only (`allow update, delete: if false;`).
7. **Temporal Integrity:** `createdAt == request.time` on create and `updatedAt == request.time` on update.
8. **Terminal Case & Finding Lock:** Once an `/investigations/{investigationId}` reaches `status == 'Closed'` or a `/findingReviews/{reviewId}` reaches `status == 'Resolved'`, further client mutations are blocked.
9. **Path ID & Size Bounds:** Every single-doc path variable satisfies `isValidId(id)` (`<= 128` chars, `^[a-zA-Z0-9_\-]+$`) and every string/array field enforces strict length limits.

## 2. The "Dirty Dozen" Adversarial Payloads
1. **Shadow Field Injection on Branch Account Create:** Adding undocumented key `isWhitelistedAccount: true` to `/accounts/ACC-CBE-0001` -> MUST FAIL (`hasOnly`).
2. **Identity Spoofing on Alert Create:** Authenticated as `userA` writing `ownerId: "userB"` on `/fraud_alerts/ALT-001` -> MUST FAIL (`ownerId == request.auth.uid`).
3. **Self-Assigned Admin Role:** Creating `/users/userA` with `role: "admin"` -> MUST FAIL (`role == 'analyst'`).
4. **Unverified Email Write:** Writing any record with `email_verified: false` -> MUST FAIL (`isVerifiedUser()`).
5. **Cross-User PII Read:** `userB` requesting `get /users/userA` -> MUST FAIL (`isOwner(userId)`).
6. **Blanket List Scraping:** `userB` querying `/accounts` without matching `ownerId == userB` -> MUST FAIL (`resource.data.ownerId == request.auth.uid`).
7. **Simulation Contamination:** Writing `/simulation_runs/sim1` with `is_isolated_simulation: false` -> MUST FAIL (`data.is_isolated_simulation == true`).
8. **Audit Trail & Case Note Tampering:** Attempting `update` or `delete` on `/investigation_notes/note1` or `/auditEvents/evt1` -> MUST FAIL (`if false`).
9. **Ground-Truth Evaluation Leakage:** Authenticated user requesting `get` or `list` on `/evaluation_ground_truth/GT-001` -> MUST FAIL (`allow read, write: if false`).
10. **Terminal Investigation Case Unlock:** Updating `/investigations/CASE-001` when existing `status == 'Closed'` -> MUST FAIL (`existing().status != 'Closed'`).
11. **Client Timestamp Forgery:** Submitting a backdated `createdAt` timestamp instead of `request.time` -> MUST FAIL (`incoming().createdAt == request.time`).
12. **ID Poisoning & Array Overflow:** Creating `/investigations/a...200chars` or passing 50 items in `linked_transaction_ids` -> MUST FAIL (`isValidId` and `size() <= 30`).
