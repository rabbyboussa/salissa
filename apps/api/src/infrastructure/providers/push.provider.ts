export const PUSH_PROVIDER = Symbol('PUSH_PROVIDER');

export interface PushSubscriptionRef {
  endpoint: string;
  keys: { p256dh: string; auth: string };
}

export interface SendPushInput {
  subscription: PushSubscriptionRef;
  title: string;
  body: string;
}

export interface PushResult {
  delivered: boolean;
  /** Abonnement expiré ou révoqué côté navigateur : à supprimer. */
  gone?: boolean;
}

export interface PushProvider {
  send(input: SendPushInput): Promise<PushResult>;
}
