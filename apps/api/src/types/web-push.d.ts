/** `web-push` 4 est en ESM pur et ne fournit pas de types : seule la partie utilisée est déclarée. */
declare module 'web-push' {
  export class WebPushError extends Error {
    statusCode: number;
  }
  export interface PushSubscriptionLike {
    endpoint: string;
    keys: { p256dh: string; auth: string };
  }
  export interface SendOptions {
    vapidDetails?: { subject: string; publicKey: string; privateKey: string };
    TTL?: number;
    urgency?: 'very-low' | 'low' | 'normal' | 'high';
    timeout?: number;
  }
  export function sendNotification(
    subscription: PushSubscriptionLike,
    payload?: string,
    options?: SendOptions,
  ): Promise<{ statusCode: number }>;
  export function generateVAPIDKeys(): { publicKey: string; privateKey: string };
}
