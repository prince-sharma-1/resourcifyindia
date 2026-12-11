import { initializeApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth, GoogleAuthProvider, signInWithPopup, signOut } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';
import { getFirestore, collection, doc, getDocFromServer, getDocsFromServer, runTransaction, serverTimestamp, query, orderBy, where, onSnapshot, writeBatch, Bytes } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-firestore.js';

const app = initializeApp({
  apiKey: 'AIzaSyCMgsIcJchKVMffupZsfaylZmxELJwC3MI',
  authDomain: 'resourcifyindia-42e8a.firebaseapp.com',
  projectId: 'resourcifyindia-42e8a',
  appId: '1:191195250976:web:c6f19ef5ea36bbcc3f5745',
});
const auth = getAuth(app);
const workspace = doc(getFirestore(app), 'crm', 'workspace');
const publicJobs = collection(getFirestore(app), 'publicJobs');
const applications = collection(getFirestore(app), 'jobApplications');
const resumes = collection(getFirestore(app), 'jobResumes');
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

export async function loadPublicJobs() {
  const snapshot = await getDocsFromServer(publicJobs);
  return snapshot.docs.map(entry => ({ ...entry.data(), id: entry.id }));
}

export function submitApplication(job, details, resume) {
  const batch = writeBatch(getFirestore(app));
  const application = doc(applications);
  batch.set(application, {
    jobId: job.id,
    jobTitle: job.title,
    company: job.company,
    ...details,
    ...(resume ? { hasResume: true } : {}),
    createdAt: serverTimestamp(),
  });
  if (resume) batch.set(doc(resumes, application.id), { content: Bytes.fromUint8Array(resume) });
  return batch.commit();
}

export async function loadApplications() {
  const snapshot = await getDocsFromServer(query(applications, orderBy('createdAt', 'desc')));
  return snapshot.docs.map(entry => ({ ...entry.data(), id: entry.id }));
}

export function watchResumeApplications(onChange, onError) {
  return onSnapshot(query(applications, where('hasResume', '==', true)), snapshot => {
    onChange(snapshot.docs.map(entry => entry.data().createdAt.toMillis()));
  }, onError);
}

export async function loadResume(applicationId) {
  const snapshot = await getDocFromServer(doc(resumes, applicationId));
  if (!snapshot.exists()) throw new Error('Résumé unavailable.');
  return snapshot.data().content.toUint8Array();
}

function publishedJobs(records) {
  const firms = new Map(records.firms.map(firm => [firm.id, firm.name]));
  return new Map(records.jobs.filter(job => job.status === 'Published').map(job => [
    job.id,
    {
      title: job.title,
      company: firms.get(job.firm),
      sector: job.sector,
      location: job.location,
      salary: job.salary,
      vacancies: job.vacancies,
    },
  ]));
}

export function saveWorkspace(records, expectedRevision) {
  return runTransaction(getFirestore(app), async transaction => {
    const current = readWorkspace(await transaction.get(workspace));
    if (current.revision !== expectedRevision) {
      throw new Error('Another session changed the CRM. Close and reopen the workspace to load the latest records.');
    }
    const revision = current.revision + 1;
    const previous = publishedJobs(current.records);
    const next = publishedJobs(records);
    for (const [id, job] of next) {
      if (JSON.stringify(previous.get(id)) !== JSON.stringify(job)) {
        transaction.set(doc(publicJobs, id), job);
      }
    }
    for (const id of previous.keys()) {
      if (!next.has(id)) transaction.delete(doc(publicJobs, id));
    }
    transaction.set(workspace, { revision, records });
    return revision;
  });
}
