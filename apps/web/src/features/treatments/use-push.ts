import { ref } from 'vue';
import { settingsApi } from './treatments-api';

export type PushState = 'unsupported' | 'unavailable' | 'denied' | 'off' | 'on' | 'unknown';

function toKey(base64Url: string): Uint8Array<ArrayBuffer> {
  const padded = base64Url
    .replace(/-/g, '+')
    .replace(/_/g, '/')
    .padEnd(Math.ceil(base64Url.length / 4) * 4, '=');
  const raw = atob(padded);
  const bytes = new Uint8Array(new ArrayBuffer(raw.length));
  for (let i = 0; i < raw.length; i += 1) bytes[i] = raw.charCodeAt(i);
  return bytes;
}

const supported = () =>
  typeof navigator !== 'undefined' &&
  'serviceWorker' in navigator &&
  typeof window !== 'undefined' &&
  'PushManager' in window &&
  typeof Notification !== 'undefined';

/** Abonnement aux notifications du navigateur (Web Push). Le serveur ne reçoit que l'adresse d'envoi et les clés. */
export function usePush() {
  const state = ref<PushState>('unknown');

  async function refresh(): Promise<void> {
    if (!supported()) {
      state.value = 'unsupported';
      return;
    }
    if (Notification.permission === 'denied') {
      state.value = 'denied';
      return;
    }
    try {
      const { publicKey } = await settingsApi.pushKey();
      if (!publicKey) {
        state.value = 'unavailable';
        return;
      }
      const registration = await navigator.serviceWorker.ready;
      state.value = (await registration.pushManager.getSubscription()) ? 'on' : 'off';
    } catch {
      state.value = 'unavailable';
    }
  }

  async function enable(): Promise<void> {
    const { publicKey } = await settingsApi.pushKey();
    if (!publicKey) {
      state.value = 'unavailable';
      return;
    }
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      state.value = permission === 'denied' ? 'denied' : 'off';
      return;
    }
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: toKey(publicKey),
    });
    const json = subscription.toJSON();
    const keys = json.keys;
    if (!json.endpoint || !keys?.['p256dh'] || !keys['auth']) {
      await subscription.unsubscribe();
      state.value = 'unavailable';
      return;
    }
    await settingsApi.subscribe({
      endpoint: json.endpoint,
      keys: { p256dh: keys['p256dh'], auth: keys['auth'] },
    });
    state.value = 'on';
  }

  async function disable(): Promise<void> {
    const registration = await navigator.serviceWorker.ready;
    const subscription = await registration.pushManager.getSubscription();
    if (subscription) {
      await settingsApi.unsubscribe(subscription.endpoint);
      await subscription.unsubscribe();
    }
    state.value = 'off';
  }

  return { state, refresh, enable, disable };
}
