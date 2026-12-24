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

export interface PushProvider {
  send(input: SendPushInput): Promise<{ delivered: boolean }>;
}
