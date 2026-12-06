import { ArgumentsHost } from '@nestjs/common';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { AppConfigService } from '../common/config/app-config.service';
import { ProcessContextService } from '../common/context/process-context.service';
import { DatabaseUnavailableError } from '../common/errors/app.errors';
import { GlobalExceptionFilter } from '../common/filters/global-exception.filter';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { PrismaService } from './prisma.service';

describe('PrismaService lifecycle and DB error handling', () => {
  it('initializes pool, runs SELECT now() on startup, and closes pool on destroy in PostgreSQL mode', async () => {
    const context = new ProcessContextService();
    const logger = new AppLoggerService(context);
    const mockConfig = { useInMemoryDb: false } as AppConfigService;

    const release = vi.fn();
    const mockPool = {
      connect: vi.fn().mockResolvedValue({ release }),
      end: vi.fn().mockResolvedValue(undefined),
    } as unknown as Pool;

    const mockPrismaClient = {
      $connect: vi.fn().mockResolvedValue(undefined),
      $disconnect: vi.fn().mockResolvedValue(undefined),
      $queryRaw: vi.fn().mockResolvedValue([{ now: new Date('2026-12-06T12:00:00Z') }]),
    } as unknown as PrismaClient;

    const service = new PrismaService(mockPrismaClient, mockPool, mockConfig, logger, context);

    await service.onModuleInit();
    expect(mockPool.connect).toHaveBeenCalledTimes(1);
    expect(release).toHaveBeenCalledTimes(1);
    expect(mockPrismaClient.$connect).toHaveBeenCalledTimes(1);
    expect(mockPrismaClient.$queryRaw).toHaveBeenCalledTimes(1);

    await service.onModuleDestroy();
    expect(mockPrismaClient.$disconnect).toHaveBeenCalledTimes(1);
    expect(mockPool.end).toHaveBeenCalledTimes(1);
  });

  it('fails startup immediately when PostgreSQL connection fails', async () => {
    const context = new ProcessContextService();
    const logger = new AppLoggerService(context);
    const mockConfig = { useInMemoryDb: false } as AppConfigService;

    const mockPool = {
      connect: vi.fn().mockRejectedValue(new Error('ECONNREFUSED 127.0.0.1:5435')),
      end: vi.fn().mockResolvedValue(undefined),
    } as unknown as Pool;

    const mockPrismaClient = {
      $connect: vi.fn(),
      $disconnect: vi.fn(),
      $queryRaw: vi.fn(),
    } as unknown as PrismaClient;

    const service = new PrismaService(mockPrismaClient, mockPool, mockConfig, logger, context);

    await expect(service.onModuleInit()).rejects.toBeInstanceOf(DatabaseUnavailableError);
  });

  it('GlobalExceptionFilter maps PostgreSQL/pool errors to HTTP 503', () => {
    const context = new ProcessContextService();
    const logger = new AppLoggerService(context);
    const filter = new GlobalExceptionFilter(logger, context);

    const status = vi.fn().mockReturnThis();
    const json = vi.fn();
    const host = {
      switchToHttp: () => ({
        getResponse: () => ({ status, json }),
        getRequest: () => ({ originalUrl: '/api/analytics' }),
      }),
    } as unknown as ArgumentsHost;

    context.run({ initiator: 'user', processName: 'GET /api/analytics' }, () => {
      filter.catch(
        Object.assign(new Error("Can't reach database server"), { code: 'P1001' }),
        host,
      );
    });

    expect(status).toHaveBeenCalledWith(503);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 503,
        errorCode: 'DATABASE_UNAVAILABLE',
      }),
    );
  });
});
