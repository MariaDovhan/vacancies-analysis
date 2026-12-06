import { Module } from '@nestjs/common';
import { AppConfigService } from '../common/config/app-config.service';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { InMemoryDatabaseService } from '../prisma/in-memory-database.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { AnalyticsController } from './analytics.controller';
import { ANALYTICS_RETRY_DELAYS_MS, AnalyticsService } from './analytics.service';
import {
  ANALYTICS_REPOSITORY,
  AnalyticsRepository,
} from './repositories/analytics.repository.interface';
import { InMemoryAnalyticsRepository } from './repositories/in-memory-analytics.repository';
import { PrismaAnalyticsRepository } from './repositories/prisma-analytics.repository';

@Module({
  imports: [PrismaModule],
  controllers: [AnalyticsController],
  providers: [
    {
      provide: ANALYTICS_RETRY_DELAYS_MS,
      useValue: [500, 1000],
    },
    AnalyticsService,
    {
      provide: ANALYTICS_REPOSITORY,
      inject: [AppConfigService, PrismaService, InMemoryDatabaseService, AppLoggerService],
      useFactory: (
        config: AppConfigService,
        prisma: PrismaService,
        inMemoryDb: InMemoryDatabaseService,
        logger: AppLoggerService,
      ): AnalyticsRepository =>
        config.useInMemoryDb
          ? new InMemoryAnalyticsRepository(inMemoryDb, logger)
          : new PrismaAnalyticsRepository(prisma, logger),
    },
  ],
  exports: [AnalyticsService],
})
export class AnalyticsModule {}
