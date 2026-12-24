import { randomUUID } from 'node:crypto';
import { Injectable, Logger } from '@nestjs/common';
import type { DeliveryProvider, DeliveryStatus } from './delivery.provider';
import type { PaymentEvent, PaymentProvider, PaymentStatus } from './payment.provider';
import type { PushProvider } from './push.provider';
import type { SmsProvider } from './sms.provider';
import type { PutObjectInput, StorageProvider } from './storage.provider';

/*
 * Implémentations simulées pour le développement et les tests.
 * Elles ne journalisent jamais de numéro, de texte de message ni de donnée de santé.
 */

@Injectable()
export class MockSmsProvider implements SmsProvider {
  private readonly logger = new Logger('MockSmsProvider');
  readonly sent: Array<{ to: string; body: string }> = [];

  async send(input: { to: string; body: string }): Promise<{ providerMessageId: string }> {
    this.sent.push(input);
    const providerMessageId = `mock-sms-${randomUUID()}`;
    this.logger.log(`SMS simulé envoyé (${providerMessageId})`);
    return { providerMessageId };
  }
}

@Injectable()
export class MockPushProvider implements PushProvider {
  private readonly logger = new Logger('MockPushProvider');

  async send(): Promise<{ delivered: boolean }> {
    this.logger.log('Notification push simulée envoyée');
    return { delivered: true };
  }
}

@Injectable()
export class MockStorageProvider implements StorageProvider {
  private readonly objects = new Map<string, PutObjectInput>();

  async put(input: PutObjectInput): Promise<void> {
    this.objects.set(input.key, input);
  }

  async getSignedUrl(key: string, expiresInSeconds: number): Promise<string> {
    return `https://storage.invalid/${encodeURIComponent(key)}?expires=${expiresInSeconds}`;
  }

  async delete(key: string): Promise<void> {
    this.objects.delete(key);
  }
}

@Injectable()
export class MockPaymentProvider implements PaymentProvider {
  private readonly byIdempotencyKey = new Map<string, string>();
  private readonly statuses = new Map<string, PaymentStatus>();

  async createPayment(input: {
    idempotencyKey: string;
    amount: number;
  }): Promise<{ providerPaymentId: string; checkoutUrl: string }> {
    if (!Number.isInteger(input.amount) || input.amount <= 0) {
      throw new Error('Le montant doit être un entier strictement positif');
    }
    let id = this.byIdempotencyKey.get(input.idempotencyKey);
    if (!id) {
      id = `mock-pay-${randomUUID()}`;
      this.byIdempotencyKey.set(input.idempotencyKey, id);
      this.statuses.set(id, 'PENDING');
    }
    return { providerPaymentId: id, checkoutUrl: `https://payment.invalid/checkout/${id}` };
  }

  async getStatus(providerPaymentId: string): Promise<PaymentStatus> {
    return this.statuses.get(providerPaymentId) ?? 'FAILED';
  }

  parseWebhook(): PaymentEvent {
    throw new Error('Webhooks non pris en charge par le prestataire simulé');
  }

  async refund(providerPaymentId: string): Promise<void> {
    this.statuses.set(providerPaymentId, 'REFUNDED');
  }
}

@Injectable()
export class MockDeliveryProvider implements DeliveryProvider {
  private readonly statuses = new Map<string, DeliveryStatus>();

  async create(): Promise<{ providerDeliveryId: string }> {
    const providerDeliveryId = `mock-del-${randomUUID()}`;
    this.statuses.set(providerDeliveryId, 'ASSIGNED');
    return { providerDeliveryId };
  }

  async getStatus(providerDeliveryId: string): Promise<DeliveryStatus> {
    return this.statuses.get(providerDeliveryId) ?? 'FAILED';
  }
}
