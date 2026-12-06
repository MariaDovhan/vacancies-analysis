import { Module } from '@nestjs/common';
import { AppConfigService } from '../common/config/app-config.service';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { InMemoryDatabaseService } from '../prisma/in-memory-database.service';
import { PrismaModule } from '../prisma/prisma.module';
import { PrismaService } from '../prisma/prisma.service';
import { MarketController } from './market.controller';
import { MARKET_RETRY_DELAYS_MS, MarketService } from './market.service';
import { InMemoryMarketRepository } from './repositories/in-memory-market.repository';
import { MARKET_REPOSITORY, MarketRepository } from './repositories/market.repository.interface';
import { PrismaMarketRepository } from './repositories/prisma-market.repository';

@Module({
  imports: [PrismaModule],
  controllers: [MarketController],
  providers: [
    {
      provide: MARKET_RETRY_DELAYS_MS,
      useValue: [500, 1000],
    },
    MarketService,
    {
      provide: MARKET_REPOSITORY,
      inject: [AppConfigService, PrismaService, InMemoryDatabaseService, AppLoggerService],
      useFactory: (
        config: AppConfigService,
        prisma: PrismaService,
        inMemoryDb: InMemoryDatabaseService,
        logger: AppLoggerService,
      ): MarketRepository =>
        config.useInMemoryDb
          ? new InMemoryMarketRepository(inMemoryDb, logger)
          : new PrismaMarketRepository(prisma, logger),
    },
  ],
  exports: [MarketService],
})
export class MarketModule {}
