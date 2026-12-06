import { NestFactory } from '@nestjs/core';
import { AppModule } from './app.module';
import { AppConfigService } from './common/config/app-config.service';
import { AppLoggerService } from './common/logger/app-logger.service';

async function bootstrap(): Promise<void> {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  const logger = app.get(AppLoggerService);
  const config = app.get(AppConfigService);

  app.useLogger(logger);
  app.enableCors();
  app.enableShutdownHooks();

  await app.listen(config.port);
  logger.info('Bootstrap', 'Backend application started', {
    port: config.port,
    mode: config.useInMemoryDb ? 'in-memory' : 'postgresql',
  });
}

void bootstrap();
