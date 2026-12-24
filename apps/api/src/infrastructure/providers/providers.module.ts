import { Global, Module } from '@nestjs/common';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';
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
import { S3StorageProvider } from './s3.storage';
import { STORAGE_PROVIDER } from './storage.provider';
import { WebPushProvider } from './webpush.provider';

/**
 * Push : Web Push (VAPID) ou simulé. Stockage : S3 ou simulé. SMS, paiement, livraison : simulés seulement. La configuration refuse
 * déjà de démarrer en production avec 'mock' (voir config/env.ts) ; ajouter un vrai
 * prestataire = ajouter une valeur à l'enum de config et une classe ici.
 */
@Global()
@Module({
  providers: [
    { provide: SMS_PROVIDER, useClass: MockSmsProvider },
    {
      provide: PUSH_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.providers.push === 'webpush' && config.push.vapid
          ? new WebPushProvider(config.push.vapid)
          : new MockPushProvider(),
    },
    {
      provide: STORAGE_PROVIDER,
      inject: [APP_CONFIG],
      useFactory: (config: AppConfig) =>
        config.providers.storage === 's3' && config.s3
          ? new S3StorageProvider(config.s3, !config.isProduction)
          : new MockStorageProvider(),
    },
    { provide: PAYMENT_PROVIDER, useClass: MockPaymentProvider },
    { provide: DELIVERY_PROVIDER, useClass: MockDeliveryProvider },
  ],
  exports: [SMS_PROVIDER, PUSH_PROVIDER, STORAGE_PROVIDER, PAYMENT_PROVIDER, DELIVERY_PROVIDER],
})
export class ProvidersModule {}
