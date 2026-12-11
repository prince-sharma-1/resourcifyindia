import { createHash, randomUUID } from 'node:crypto';
import { getStore } from '@netlify/blobs';
import webPush from 'web-push';

const project = 'resourcifyindia-42e8a';
const apiKey = 'AIzaSyCMgsIcJchKVMffupZsfaylZmxELJwC3MI';
const adminEmail = 'sharmaprince768@gmail.com';
const site = 'https://www.resourcifyindia.com';
const database = `projects/${project}/databases/(default)`;
const pushHosts = new Set(['fcm.googleapis.com', 'jmt17.google.com', 'updates.push.services.mozilla.com', 'web.push.apple.com']);
const json = (value, status = 200) => Response.json(value, { status, headers: { 'Cache-Control': 'no-store' } });

async function isAdmin(request) {
  const token = request.headers.get('Authorization')?.match(/^Bearer (\S+)$/)?.[1];
  if (!token || token.length > 4096) return false;
  const response = await fetch(`https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ idToken: token }),
    signal: AbortSignal.timeout(5000),
  });
  if (!response.ok) return false;
  const account = (await response.json()).users?.[0];
  return account?.email === adminEmail && account.emailVerified === true;
}

async function pushKeys(store) {
  const existing = await store.get('vapid', { type: 'json' });
  if (existing) return existing;
  const candidate = webPush.generateVAPIDKeys();
  const result = await store.setJSON('vapid', candidate, { onlyIfNew: true });
  return result.modified ? candidate : store.get('vapid', { type: 'json' });
}

function deviceKey(subscription) {
  const endpoint = new URL(subscription.endpoint);
  if (endpoint.protocol !== 'https:' || endpoint.port || endpoint.username || endpoint.password
    || !pushHosts.has(endpoint.hostname) || subscription.endpoint.length > 2048
    || (endpoint.hostname === 'jmt17.google.com' && !endpoint.pathname.startsWith('/fcm/send/'))) {
    throw new Error('Unsupported push endpoint');
  }
  return 'device/' + createHash('sha256').update(subscription.endpoint).digest('hex');
}

async function manageDevice(request, store) {
  if (!await isAdmin(request)) return json({ error: 'Admin sign-in required.' }, 403);
  if (request.method === 'GET') return json({ publicKey: (await pushKeys(store)).publicKey });
  if (Number(request.headers.get('Content-Length')) > 4096) return json({ error: 'Request too large.' }, 413);
  const subscription = await request.json();
  let key;
  try {
    key = deviceKey(subscription);
  } catch {
    let host = 'unknown';
    try { host = new URL(subscription.endpoint).hostname; } catch {}
    return json({ error: `Unsupported browser push endpoint (${host}).` }, 400);
  }
  if (request.method === 'DELETE') {
    await store.delete(key);
  } else {
    const { auth, p256dh } = subscription.keys ?? {};
    if (!/^[\w-]{22}$/.test(auth ?? '') || !/^[\w-]{87}$/.test(p256dh ?? '')) {
      return json({ error: 'Invalid browser subscription.' }, 400);
    }
    await store.setJSON(key, { endpoint: subscription.endpoint, keys: { auth, p256dh } });
  }
  return json({ ok: true });
}

async function notifyDevices(store, id) {
  const { blobs } = await store.list({ prefix: 'device/' });
  if (blobs.length === 0) return { accepted: 0, failed: 0, statuses: [] };
  const credentials = await pushKeys(store);
  const message = JSON.stringify({ id, title: 'New résumé received', body: 'Open Resourcify Staff CRM to review the application.' });
  const deliveries = await Promise.allSettled(blobs.map(async ({ key }) => {
    const device = await store.get(key, { type: 'json' });
    if (!device) return;
    try {
      await webPush.sendNotification(device, message, {
        TTL: 3600,
        timeout: 4000,
        vapidDetails: { subject: `mailto:${adminEmail}`, ...credentials },
      });
      return 'accepted';
    } catch (error) {
      if (error.statusCode === 404 || error.statusCode === 410) await store.delete(key);
      else console.error('Résumé push delivery failed', error.statusCode ?? error.code);
      return String(error.statusCode ?? error.code ?? 'unknown');
    }
  }));
  const results = deliveries.map(result => result.status === 'fulfilled' ? result.value : 'unavailable');
  const failures = results.filter(result => result && result !== 'accepted');
  return { accepted: results.filter(result => result === 'accepted').length, failed: failures.length, statuses: [...new Set(failures)] };
}

async function saveResume(request, store) {
  if (Number(request.headers.get('Content-Length')) > 530000) return json({ error: 'PDF is too large.' }, 413);
  const form = await request.formData();
  const resume = form.get('resume');
  if (!(resume instanceof Blob) || resume.size < 5 || resume.size > 512000
    || await resume.slice(0, 5).text() !== '%PDF-') return json({ error: 'Invalid PDF.' }, 400);

  const fields = Object.fromEntries(['jobId', 'jobTitle', 'company', 'name', 'email', 'phone'].map(key => {
    const value = form.get(key);
    return [key, { stringValue: typeof value === 'string' ? value.trim() : '' }];
  }));
  const id = randomUUID();
  const response = await fetch(`https://firestore.googleapis.com/v1/${database}/documents:commit?key=${apiKey}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ writes: [
      {
        update: { name: `${database}/documents/jobApplications/${id}`, fields: { ...fields, hasResume: { booleanValue: true } } },
        updateTransforms: [{ fieldPath: 'createdAt', setToServerValue: 'REQUEST_TIME' }],
        currentDocument: { exists: false },
      },
      {
        update: { name: `${database}/documents/jobResumes/${id}`, fields: { content: { bytesValue: Buffer.from(await resume.arrayBuffer()).toString('base64') } } },
        currentDocument: { exists: false },
      },
    ] }),
    signal: AbortSignal.timeout(10000),
  });
  if (!response.ok) {
    console.error('Résumé submission rejected by Firestore', response.status);
    return json({ error: 'Could not save the application.' }, response.status === 403 ? 403 : 502);
  }
  try { await notifyDevices(store, id); }
  catch (error) { console.error('Résumé saved, but dispatch failed', error.code ?? error.name); }
  return json({ ok: true }, 201);
}

export default async function handler(request) {
  const action = new URL(request.url).searchParams.get('action');
  if (request.method !== 'GET' && request.headers.get('Origin') !== site) {
    return json({ error: 'Invalid origin.' }, 403);
  }
  try {
    const store = getStore({ name: 'resume-push', consistency: 'strong' });
    if (action === 'device' && ['GET', 'PUT', 'DELETE'].includes(request.method)) return await manageDevice(request, store);
    if (action === 'test' && request.method === 'POST') {
      if (!await isAdmin(request)) return json({ error: 'Admin sign-in required.' }, 403);
      const id = randomUUID();
      return json({ id, ...await notifyDevices(store, id) });
    }
    if (action === 'apply' && request.method === 'POST') return await saveResume(request, store);
    return json({ error: 'Not found.' }, 404);
  } catch (error) {
    console.error('Résumé endpoint failed', error.code ?? error.name);
    return json({ error: 'Service temporarily unavailable.' }, 503);
  }
}
