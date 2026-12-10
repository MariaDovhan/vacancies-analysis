import { Module } from '@nestjs/common';
import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { AppConfigService } from '../common/config/app-config.service';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { InMemoryDatabaseService } from './in-memory-database.service';
import { PrismaService } from './prisma.service';
import { PG_POOL, PRISMA_CLIENT } from './prisma.tokens';

@Module({
  providers: [
    InMemoryDatabaseService,
    {
      provide: PG_POOL,
      inject: [AppConfigService, AppLoggerService],
      useFactory: (config: AppConfigService, logger: AppLoggerService): Pool => {
        const schema = new URL(config.databaseUrl).searchParams.get('schema') ?? undefined;
        const safeSchema = schema && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema) ? schema : undefined;
        const pool = new Pool({
          connectionString: config.databaseUrl,
          ...(safeSchema ? { options: `-c search_path=${safeSchema},public` } : {}),
        });
        pool.on('error', (error: Error) => {
          logger.error(`PostgreSQL pool error: ${error.message}`, error.stack, 'PostgresPool');
        });
        return pool;
      },
    },
    {
      provide: PRISMA_CLIENT,
      inject: [PG_POOL, AppConfigService],
      useFactory: (pool: Pool, config: AppConfigService): PrismaClient => {
        const schema = new URL(config.databaseUrl).searchParams.get('schema') ?? undefined;
        const adapter = new PrismaPg(pool, { schema });
        return new PrismaClient({ adapter });
      },
    },
    {
      provide: PrismaClient,
      useExisting: PRISMA_CLIENT,
    },
    PrismaService,
  ],
  exports: [PG_POOL, PRISMA_CLIENT, PrismaClient, PrismaService, InMemoryDatabaseService],
})
export class PrismaModule {}
