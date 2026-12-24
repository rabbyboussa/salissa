import { Injectable, Logger } from '@nestjs/common';
import { sendNotification, WebPushError } from 'web-push';
import type { AppConfig } from '../../config/env';
import type { PushProvider, PushResult, SendPushInput } from './push.provider';

type Vapid = NonNullable<AppConfig['push']['vapid']>;

/**
 * Web Push standard (RFC 8030 / VAPID) via la bibliothèque `web-push`. Le contenu est neutre par
 * construction (l'appelant fournit un texte sans donnée de santé) ; l'adresse de l'abonnement n'est
 * jamais journalisée.
 */
@Injectable()
export class WebPushProvider implements PushProvider {
  private readonly logger = new Logger('WebPushProvider');

  constructor(private readonly vapid: Vapid) {}

  async send(input: SendPushInput): Promise<PushResult> {
    try {
      await sendNotification(
        { endpoint: input.subscription.endpoint, keys: input.subscription.keys },
        JSON.stringify({ title: input.title, body: input.body }),
        {
          vapidDetails: {
            subject: this.vapid.subject,
            publicKey: this.vapid.publicKey,
            privateKey: this.vapid.privateKey,
          },
          TTL: 3600,
          urgency: 'high',
          timeout: 10_000,
        },
      );
      return { delivered: true };
    } catch (error) {
      if (error instanceof WebPushError) {
        const gone = error.statusCode === 404 || error.statusCode === 410;
        this.logger.warn(`Envoi push refusé (statut ${error.statusCode})`);
        return { delivered: false, gone };
      }
      this.logger.warn('Envoi push impossible');
      return { delivered: false };
    }
  }
}
