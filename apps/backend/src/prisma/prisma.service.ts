import { Inject, Injectable, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { Prisma, PrismaClient } from '@prisma/client';
import { Pool, PoolClient } from 'pg';
import { AppConfigService } from '../common/config/app-config.service';
import { ProcessContextService } from '../common/context/process-context.service';
import { DatabaseUnavailableError } from '../common/errors/app.errors';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { PG_POOL, PRISMA_CLIENT } from './prisma.tokens';

/**
 * Manages the shared PostgreSQL connection pool and PrismaClient lifecycle.
 * Verifies connectivity on startup via SELECT now() when PostgreSQL mode is active,
 * and guarantees PrismaClient disconnect and pool closure on both init failure and shutdown.
 */
@Injectable()
export class PrismaService implements OnModuleInit, OnModuleDestroy {
  private resourcesClosed = false;

  constructor(
    @Inject(PRISMA_CLIENT) private readonly prismaClient: PrismaClient,
    @Inject(PG_POOL) private readonly pgPool: Pool,
    @Inject(AppConfigService) private readonly config: AppConfigService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
    @Inject(ProcessContextService) private readonly processContext: ProcessContextService,
  ) {}

  get client(): PrismaClient {
    return this.prismaClient;
  }

  get pool(): Pool {
    return this.pgPool;
  }

  async transaction<T>(fn: (tx: Prisma.TransactionClient) => Promise<T>): Promise<T> {
    return this.prismaClient.$transaction(fn);
  }

  async onModuleInit(): Promise<void> {
    await this.processContext.run({ initiator: 'system', processName: 'prisma-init' }, async () => {
      if (this.config.useInMemoryDb) {
        this.logger.info(
          'PrismaService',
          'USE_IN_MEMORY_DB=true: skipping live PostgreSQL startup probe',
        );
        return;
      }

      let client: PoolClient | null = null;
      try {
        this.logger.info('PrismaService', 'Initializing PostgreSQL pool and PrismaClient');
        client = await this.pgPool.connect();
        client.release();
        client = null;

        await this.prismaClient.$connect();
        const result = await this.prismaClient.$queryRaw<Array<{ now: Date }>>`SELECT now() AS now`;
        this.logger.info('PrismaService', 'PostgreSQL connection verified via SELECT now()', {
          serverTime: result[0]?.now?.toISOString?.() ?? String(result[0]?.now),
        });
      } catch (error) {
        if (client) {
          try {
            client.release(true);
          } catch {
            // ignore release errors during failed init cleanup
          }
        }
        const message = error instanceof Error ? error.message : String(error);
        this.logger.error(
          `PostgreSQL startup connection failed: ${message}`,
          error instanceof Error ? error.stack : undefined,
          'PrismaService',
        );
        await this.closeResources();
        throw new DatabaseUnavailableError(
          `Failed to initialize PostgreSQL connection: ${message}`,
        );
      }
    });
  }

  async onModuleDestroy(): Promise<void> {
    await this.processContext.run(
      { initiator: 'system', processName: 'prisma-shutdown' },
      async () => {
        await this.closeResources();
      },
    );
  }

  private async closeResources(): Promise<void> {
    if (this.resourcesClosed) {
      return;
    }
    this.resourcesClosed = true;

    this.logger.info('PrismaService', 'Disconnecting PrismaClient and closing PostgreSQL pool');

    try {
      await this.prismaClient.$disconnect();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to disconnect PrismaClient: ${message}`,
        error instanceof Error ? error.stack : undefined,
        'PrismaService',
      );
    }

    try {
      await this.pgPool.end();
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      this.logger.error(
        `Failed to close PostgreSQL pool: ${message}`,
        error instanceof Error ? error.stack : undefined,
        'PrismaService',
      );
    }

    this.logger.info('PrismaService', 'PrismaClient disconnect and PostgreSQL pool close finished');
  }
}
