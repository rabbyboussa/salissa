import { Inject, Injectable, type OnModuleDestroy } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '../../generated/prisma/client';
import { APP_CONFIG, type AppConfig } from '../../config/config.module';

@Injectable()
export class PrismaService extends PrismaClient implements OnModuleDestroy {
  constructor(@Inject(APP_CONFIG) config: AppConfig) {
    super({
      adapter: new PrismaPg({
        connectionString: config.databaseUrl,
        // Les connexions inactives sont recyclées vite : un proxy ou un pare-feu
        // peut les couper, et une connexion morte ferait échouer la requête suivante.
        idleTimeoutMillis: 5_000,
        keepAlive: true,
      }),
    });
  }

  /** Vérifie que la base répond. Utilisé par /health/ready. */
  async ping(): Promise<void> {
    await this.$queryRaw`SELECT 1`;
  }

  async onModuleDestroy(): Promise<void> {
    await this.$disconnect();
  }
}
