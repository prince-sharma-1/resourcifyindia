import { getApp } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-app.js';
import { getAuth } from 'https://www.gstatic.com/firebasejs/13.4.0/firebase-auth.js';

const endpoint = '/.netlify/functions/resume-push?action=device';

async function manageDevice(method, subscription) {
  const token = await getAuth(getApp()).currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to Staff CRM first.');
  const response = await fetch(endpoint, {
    method,
    headers: { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' },
    body: subscription ? JSON.stringify(subscription.toJSON()) : undefined,
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Browser push could not be updated.');
  return result;
}

export async function setupResumePush() {
  if (!('Notification' in window) || !('PushManager' in window) || !('serviceWorker' in navigator)) return null;
  const registration = await navigator.serviceWorker.register('/resume-push-worker.js');
  await navigator.serviceWorker.ready;
  return { registration, subscription: await registration.pushManager.getSubscription() };
}

export function resumePushEnabled(device) {
  return Notification.permission === 'granted' && Boolean(device.subscription);
}

export async function enableResumePush(device) {
  if (await Notification.requestPermission() !== 'granted') {
    throw new Error('Allow notifications in your browser settings to enable résumé push.');
  }
  const { publicKey } = await manageDevice('GET');
  const bytes = Uint8Array.from(atob(publicKey.replace(/-/g, '+').replace(/_/g, '/')), char => char.charCodeAt(0));
  const subscription = await device.registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: bytes });
  try {
    await manageDevice('PUT', subscription);
    device.subscription = subscription;
  } catch (error) {
    await subscription.unsubscribe();
    throw error;
  }
}

export async function disableResumePush(device) {
  if (!device.subscription) return;
  await manageDevice('DELETE', device.subscription);
  await device.subscription.unsubscribe();
  device.subscription = null;
}

export async function testResumePush() {
  const token = await getAuth(getApp()).currentUser?.getIdToken();
  if (!token) throw new Error('Sign in to Staff CRM first.');
  const response = await fetch('/.netlify/functions/resume-push?action=test', {
    method: 'POST',
    headers: { Authorization: `Bearer ${token}` },
  });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error || 'Could not send a test notification.');
  if (result.accepted) {
    for (let attempt = 0; attempt < 8; attempt++) {
      const receipt = await lastResumePush();
      if (receipt?.id === result.id) return { ...result, displayed: true };
      await new Promise(resolve => setTimeout(resolve, 1000));
    }
  }
  return { ...result, displayed: false };
}

export async function lastResumePush() {
  const cache = await caches.open('resourcify-push-receipt');
  const response = await cache.match('/last-resume-notification');
  if (!response || !response.headers.get('Content-Type')?.includes('application/json')) return null;
  return response.json();
}
