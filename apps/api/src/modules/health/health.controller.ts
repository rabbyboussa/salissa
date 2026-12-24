import {
  Controller,
  Get,
  Inject,
  ServiceUnavailableException,
  VERSION_NEUTRAL,
} from '@nestjs/common';
import { ApiExcludeController } from '@nestjs/swagger';
import { SkipThrottle } from '@nestjs/throttler';
import { Public } from '../auth/decorators';
import { PrismaService } from '../../infrastructure/prisma/prisma.service';
import { RedisService } from '../../infrastructure/redis/redis.service';

type CheckResult = 'up' | 'down';

/** Hors du préfixe /api/v1 : sondes pour Docker et le reverse proxy. */
@ApiExcludeController()
@Public()
@SkipThrottle()
@Controller({ path: 'health', version: VERSION_NEUTRAL })
export class HealthController {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(RedisService) private readonly redis: RedisService,
  ) {}

  @Get('live')
  live(): { status: 'ok' } {
    return { status: 'ok' };
  }

  @Get('ready')
  async ready(): Promise<{ status: 'ok'; checks: Record<string, CheckResult> }> {
    const [database, cache] = await Promise.all([
      this.check(() => this.prisma.ping()),
      this.check(() => this.redis.ping()),
    ]);
    const checks = { database, redis: cache };
    if (database === 'down' || cache === 'down') {
      throw new ServiceUnavailableException({
        message: 'Service non prêt',
        code: 'not_ready',
        checks,
      });
    }
    return { status: 'ok', checks };
  }

  private async check(probe: () => Promise<void>): Promise<CheckResult> {
    try {
      await Promise.race([
        probe(),
        new Promise<never>((_, reject) => setTimeout(() => reject(new Error('timeout')), 2_000)),
      ]);
      return 'up';
    } catch {
      return 'down';
    }
  }
}
