import 'reflect-metadata';
import { NestFactory } from '@nestjs/core';
import type { NestExpressApplication } from '@nestjs/platform-express';
import { AppModule } from './app.module';
import { APP_CONFIG, type AppConfig } from './config/config.module';
import { configureApp, setupOpenApi } from './configure-app';
import { ConfigError } from './config/env';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create<NestExpressApplication>(AppModule, { bufferLogs: true });
  configureApp(app);
  const config = app.get<AppConfig>(APP_CONFIG);
  setupOpenApi(app, config);
  await app.listen(config.port, '0.0.0.0');
}

bootstrap().catch((error: unknown) => {
  // Le logger n'est pas forcément prêt : message sur stderr, sans valeur de secret.
  const message = error instanceof ConfigError ? error.message : String(error);
  process.stderr.write(`Échec du démarrage de l'API : ${message}\n`);
  process.exit(1);
});
