import { Global, Module } from '@nestjs/common';
import { FieldEncryptionService } from './field-encryption.service';
import { HashingService } from './hashing.service';
import { RateLimitService } from './rate-limit.service';

@Global()
@Module({
  providers: [FieldEncryptionService, HashingService, RateLimitService],
  exports: [FieldEncryptionService, HashingService, RateLimitService],
})
export class SecurityModule {}
