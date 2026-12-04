/**
 * Read-only Cloud Firestore query helpers for inspecting live user-owned
 * branch collection counts and paginated document snapshots.
 */

import { collection, getCountFromServer, getDocs, limit, query, where } from 'firebase/firestore';
import { auth, db, handleFirestoreError, OperationType } from '../../lib/firebase';
import {
  FIRESTORE_BRANCH_COLLECTIONS,
  FirestoreBranchCollectionName,
  FirestoreDocRecord,
  serializeFirestoreDocument,
} from './types';

/**
 * Fetches live document counts for every branch collection owned by the signed-in user.
 */
export async function fetchFirestoreCollectionCounts(): Promise<
  Record<FirestoreBranchCollectionName, number>
> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google to inspect Cloud Firestore collections.');
  }

  const counts = {} as Record<FirestoreBranchCollectionName, number>;
  await Promise.all(
    FIRESTORE_BRANCH_COLLECTIONS.map(async ({ name }) => {
      try {
        const q = query(collection(db, name), where('ownerId', '==', user.uid));
        const snap = await getCountFromServer(q);
        counts[name] = snap.data().count;
      } catch (err) {
        handleFirestoreError(err, OperationType.LIST, name);
      }
    })
  );
  return counts;
}

/**
 * Fetches live documents from a single Cloud Firestore collection for the signed-in user.
 */
export async function fetchFirestoreCollectionDocuments(
  collectionName: FirestoreBranchCollectionName,
  maxDocs = 500
): Promise<FirestoreDocRecord[]> {
  const user = auth.currentUser;
  if (!user) {
    throw new Error('Sign in with Google to browse Cloud Firestore documents.');
  }
  try {
    const q = query(
      collection(db, collectionName),
      where('ownerId', '==', user.uid),
      limit(maxDocs)
    );
    const snap = await getDocs(q);
    return snap.docs.map((d) => ({
      id: d.id,
      collection: collectionName,
      data: serializeFirestoreDocument(d.data() as Record<string, unknown>),
    }));
  } catch (err) {
    handleFirestoreError(err, OperationType.LIST, collectionName);
  }
}
