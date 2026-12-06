import { Module } from '@nestjs/common';
import { AppConfigService } from '../common/config/app-config.service';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { InMemoryDatabaseService } from '../prisma/in-memory-database.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import {
  JOBICO_FETCH_FN,
  JOBICO_RETRY_DELAYS_MS,
  JOBICO_TIMEOUT_MS,
  JobicoAdapter,
} from './adapters/jobico.adapter';
import { IngestionController } from './ingestion.controller';
import { InMemoryIngestionRepository } from './repositories/in-memory-ingestion.repository';
import {
  INGESTION_REPOSITORY,
  IngestionRepository,
} from './repositories/ingestion.repository.interface';
import { PrismaIngestionRepository } from './repositories/prisma-ingestion.repository';
import { DictionaryService } from './services/dictionary.service';
import { IngestionService } from './services/ingestion.service';
import { NormalizationService } from './services/normalization.service';

@Module({
  imports: [PrismaModule],
  controllers: [IngestionController],
  providers: [
    {
      provide: JOBICO_RETRY_DELAYS_MS,
      useValue: [1000, 2000, 4000, 10000],
    },
    {
      provide: JOBICO_FETCH_FN,
      useValue: (url: string, init?: RequestInit) => fetch(url, init),
    },
    {
      provide: JOBICO_TIMEOUT_MS,
      inject: [AppConfigService],
      useFactory: (config: AppConfigService): number => config.jobicoFeedTimeoutMs,
    },
    JobicoAdapter,
    DictionaryService,
    NormalizationService,
    IngestionService,
    {
      provide: INGESTION_REPOSITORY,
      inject: [AppConfigService, PrismaService, InMemoryDatabaseService, AppLoggerService],
      useFactory: (
        config: AppConfigService,
        prisma: PrismaService,
        inMemoryDb: InMemoryDatabaseService,
        logger: AppLoggerService,
      ): IngestionRepository =>
        config.useInMemoryDb
          ? new InMemoryIngestionRepository(inMemoryDb, logger)
          : new PrismaIngestionRepository(prisma, logger),
    },
  ],
  exports: [IngestionService],
})
export class IngestionModule {}
