import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, doc, getDocFromServer, runTransaction } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyCMgsIcJchKVMffupZsfaylZmxELJwC3MI',
  authDomain: 'resourcifyindia-42e8a.firebaseapp.com',
  projectId: 'resourcifyindia-42e8a',
  appId: '1:191195250976:web:c6f19ef5ea36bbcc3f5745',
});
const auth = getAuth(app);
const workspace = doc(getFirestore(app), 'crm', 'workspace');
const recordTypes = ['employees', 'firms', 'jobs', 'enquiries'];

function readWorkspace(snapshot) {
  if (!snapshot.exists()) {
    return { revision: 0, records: Object.fromEntries(recordTypes.map(type => [type, []])) };
  }
  const { revision, records } = snapshot.data();
  if (!Number.isSafeInteger(revision) || !recordTypes.every(type => Array.isArray(records?.[type]))) {
    throw new Error('The stored CRM workspace is invalid.');
  }
  return { revision, records };
}

export function signIn() {
  return signInWithPopup(auth, new GoogleAuthProvider());
}

export function signOutStaff() {
  return signOut(auth);
}

export async function loadWorkspace() {
  return readWorkspace(await getDocFromServer(workspace));
}

export function saveWorkspace(records, expectedRevision) {
  return runTransaction(getFirestore(app), async transaction => {
    const current = readWorkspace(await transaction.get(workspace));
    if (current.revision !== expectedRevision) {
      throw new Error('Another session changed the CRM. Close and reopen the workspace to load the latest records.');
    }
    const revision = current.revision + 1;
    transaction.set(workspace, { revision, records });
    return revision;
  });
}
