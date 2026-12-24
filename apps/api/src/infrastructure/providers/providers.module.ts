import { Global, Module } from '@nestjs/common';
import { DELIVERY_PROVIDER } from './delivery.provider';
import {
  MockDeliveryProvider,
  MockPaymentProvider,
  MockPushProvider,
  MockSmsProvider,
  MockStorageProvider,
} from './mock.providers';
import { PAYMENT_PROVIDER } from './payment.provider';
import { PUSH_PROVIDER } from './push.provider';
import { SMS_PROVIDER } from './sms.provider';
import { STORAGE_PROVIDER } from './storage.provider';

/**
 * Seules les implémentations simulées existent pour l'instant. La configuration refuse
 * déjà de démarrer en production avec 'mock' (voir config/env.ts) ; ajouter un vrai
 * prestataire = ajouter une valeur à l'enum de config et une classe ici.
 */
@Global()
@Module({
  providers: [
    { provide: SMS_PROVIDER, useClass: MockSmsProvider },
    { provide: PUSH_PROVIDER, useClass: MockPushProvider },
    { provide: STORAGE_PROVIDER, useClass: MockStorageProvider },
    { provide: PAYMENT_PROVIDER, useClass: MockPaymentProvider },
    { provide: DELIVERY_PROVIDER, useClass: MockDeliveryProvider },
  ],
  exports: [SMS_PROVIDER, PUSH_PROVIDER, STORAGE_PROVIDER, PAYMENT_PROVIDER, DELIVERY_PROVIDER],
})
export class ProvidersModule {}
