import { PrismaPg } from '@prisma/adapter-pg';
import { PrismaClient } from '@prisma/client';
import { Pool } from 'pg';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AnalyticsService } from './analytics/analytics.service';
import { PrismaAnalyticsRepository } from './analytics/repositories/prisma-analytics.repository';
import { AppConfigService } from './common/config/app-config.service';
import { ProcessContextService } from './common/context/process-context.service';
import { AppLoggerService } from './common/logger/app-logger.service';
import { MarketService } from './market/market.service';
import { PrismaMarketRepository } from './market/repositories/prisma-market.repository';
import { PrismaService } from './prisma/prisma.service';
import { JobicoAdapter } from './ingestion/adapters/jobico.adapter';
import { PrismaIngestionRepository } from './ingestion/repositories/prisma-ingestion.repository';
import { DictionaryService } from './ingestion/services/dictionary.service';
import { IngestionService } from './ingestion/services/ingestion.service';
import { NormalizationService } from './ingestion/services/normalization.service';

describe('PostgreSQL Integration Tests', () => {
  let prisma: PrismaService;
  let config: AppConfigService;
  let logger: AppLoggerService;
  let processContext: ProcessContextService;
  let ingestionService: IngestionService;
  let ingestionRepo: PrismaIngestionRepository;
  let dictionaryService: DictionaryService;
  let marketService: MarketService;
  let analyticsService: AnalyticsService;

  const testPrefix = `int-test-${Date.now()}`;
  const createdExternalIds: string[] = [];
  const createdCompanyNames: string[] = [];
  const createdSnapshotIds: number[] = [];
  const createdProfileIds: number[] = [];

  beforeAll(async () => {
    config = new AppConfigService();
    processContext = new ProcessContextService();
    logger = new AppLoggerService(processContext);
    const schema = new URL(config.databaseUrl).searchParams.get('schema') ?? 'public';
    const pgPool = new Pool({
      connectionString: config.databaseUrl,
      options: `-c search_path=${schema},public`,
    });
    const adapter = new PrismaPg(pgPool, { schema });
    const prismaClient = new PrismaClient({ adapter });
    prisma = new PrismaService(prismaClient, pgPool, config, logger, processContext);
    await prisma.onModuleInit();

    const jobicoAdapter = new JobicoAdapter(logger);
    ingestionRepo = new PrismaIngestionRepository(prisma, logger);
    dictionaryService = new DictionaryService(ingestionRepo, logger);
    const normalizationService = new NormalizationService(logger);
    ingestionService = new IngestionService(
      jobicoAdapter,
      dictionaryService,
      normalizationService,
      ingestionRepo,
      config,
      processContext,
      logger,
    );

    const marketRepo = new PrismaMarketRepository(prisma, logger);
    marketService = new MarketService(marketRepo, logger);

    const analyticsRepo = new PrismaAnalyticsRepository(prisma, logger);
    analyticsService = new AnalyticsService(analyticsRepo, logger);
  });

  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterAll(async () => {
    if (createdExternalIds.length > 0) {
      const sourceRecords = await prisma.client.vacancySourceRecord.findMany({
        where: { externalId: { in: createdExternalIds } },
        select: { id: true, vacancyId: true },
      });
      const vacancyIds = sourceRecords.map((r) => r.vacancyId);

      if (vacancyIds.length > 0) {
        await prisma.client.vacancyRequirement.deleteMany({
          where: { vacancyId: { in: vacancyIds } },
        });
        await prisma.client.vacancySourceRecord.deleteMany({
          where: { vacancyId: { in: vacancyIds } },
        });
        await prisma.client.vacancy.deleteMany({
          where: { id: { in: vacancyIds } },
        });
      }
    }

    if (createdCompanyNames.length > 0) {
      await prisma.client.company.deleteMany({
        where: { name: { in: createdCompanyNames } },
      });
    }

    if (createdSnapshotIds.length > 0) {
      await prisma.client.analyticsMetric.deleteMany({
        where: { snapshotId: { in: createdSnapshotIds } },
      });
      await prisma.client.analyticsSnapshot.deleteMany({
        where: { id: { in: createdSnapshotIds } },
      });
    }

    if (createdProfileIds.length > 0) {
      await prisma.client.marketProfileRequirement.deleteMany({
        where: { marketProfileId: { in: createdProfileIds } },
      });
      await prisma.client.marketProfile.deleteMany({
        where: { id: { in: createdProfileIds } },
      });
    }

    await prisma.onModuleDestroy();
  });

  it('imports vacancies, source records, requirements and updates lastSeenAt without duplicates on re-import', async () => {
    const prof = await prisma.client.profession.findFirstOrThrow();
    const exp = await prisma.client.experience.findFirstOrThrow();
    const extId = `${testPrefix}-ext-1`;
    const companyName = `${testPrefix}-Company-1`;
    createdExternalIds.push(extId);
    createdCompanyNames.push(companyName);

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<source>
  <job>
    <id>${extId}</id>
    <link>https://jobico.example.com/jobs/${extId}</link>
    <title>Backend Node.js Developer</title>
    <description>Build scalable APIs with TypeScript, Node.js, and PostgreSQL. ${prof.name} ${exp.name}</description>
    <company>${companyName}</company>
    <employmenttype>full_time</employmenttype>
    <locationtype>remote</locationtype>
    <country>Ukraine</country>
    <city>Kyiv</city>
    <date>2026-06-10T10:00:00.000Z</date>
    <salary>2500 - 4000 USD</salary>
  </job>
</source>`;

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } }),
    );

    const firstResult = await ingestionService.importFromSource('jobico', {
      emitCompletionEvent: false,
    });
    expect(firstResult.createdCount).toBe(1);
    expect(firstResult.updatedCount).toBe(0);

    const source = await dictionaryService.resolveSource('jobico');
    const firstRecord = await prisma.client.vacancySourceRecord.findUnique({
      where: {
        sourceId_externalId: {
          sourceId: source.id,
          externalId: extId,
        },
      },
      include: {
        vacancy: {
          include: {
            requirements: true,
            company: true,
          },
        },
      },
    });

    expect(firstRecord).not.toBeNull();
    expect(firstRecord?.vacancy.company.name).toBe(companyName);
    expect(firstRecord?.vacancy.requirements.length).toBeGreaterThanOrEqual(2);

    const firstSeenAt = firstRecord!.lastSeenAt;

    // Wait a small amount so second import has a strictly newer timestamp
    await new Promise((r) => setTimeout(r, 25));

    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } }),
    );

    const secondResult = await ingestionService.importFromSource('jobico', {
      emitCompletionEvent: false,
    });
    expect(secondResult.createdCount).toBe(0);
    expect(secondResult.updatedCount).toBe(1);

    const recordsAfter = await prisma.client.vacancySourceRecord.findMany({
      where: {
        sourceId: source.id,
        externalId: extId,
      },
    });
    expect(recordsAfter).toHaveLength(1);
    expect(recordsAfter[0].lastSeenAt.getTime()).toBeGreaterThan(firstSeenAt.getTime());
  });

  it('rolls back source record, company, vacancy, and requirement links when an error occurs mid-transaction', async () => {
    const extId = `${testPrefix}-rollback-ext`;
    const companyName = `${testPrefix}-Rollback-Company`;
    createdExternalIds.push(extId);
    createdCompanyNames.push(companyName);

    const source = await dictionaryService.resolveSource('jobico');
    const prof = await prisma.client.profession.findFirstOrThrow();
    const exp = await prisma.client.experience.findFirstOrThrow();
    const req = await prisma.client.requirement.findFirstOrThrow();
    const firstProfId = prof.id;
    const firstExpId = exp.id;
    const firstReqId = req.id;

    await expect(
      ingestionRepo.persistImportBatch(source.id, [
        {
          externalId: extId,
          title: 'Valid Vacancy Before Failure',
          description: 'Should be rolled back',
          companyName,
          professionId: firstProfId,
          experienceId: firstExpId,
          employmentTypeId: null,
          locationFormatId: null,
          englishLevel: 'B2',
          country: 'Ukraine',
          city: 'Kyiv',
          minSalary: 1000,
          maxSalary: 2000,
          currencyId: null,
          sourceUrl: 'https://example.com/1',
          publishedAt: new Date(),
          requirementIds: [firstReqId],
        },
        {
          externalId: `${testPrefix}-rollback-bad`,
          title: 'Invalid FK Vacancy',
          description: 'Triggers FK error',
          companyName,
          professionId: 99999999,
          experienceId: firstExpId,
          employmentTypeId: null,
          locationFormatId: null,
          englishLevel: null,
          country: null,
          city: null,
          minSalary: null,
          maxSalary: null,
          currencyId: null,
          sourceUrl: null,
          publishedAt: new Date(),
          requirementIds: [firstReqId],
        },
      ]),
    ).rejects.toThrow();

    const leakedSourceRecord = await prisma.client.vacancySourceRecord.findFirst({
      where: { externalId: extId },
    });
    const leakedCompany = await prisma.client.company.findFirst({
      where: { name: companyName },
    });

    expect(leakedSourceRecord).toBeNull();
    expect(leakedCompany).toBeNull();
  });

  it('filters vacancies by 30-day lastSeenAt window including boundary in MarketService with PostgreSQL', async () => {
    const prof = await prisma.client.profession.findFirstOrThrow();
    const exp = await prisma.client.experience.findFirstOrThrow();
    const req = await prisma.client.requirement.findFirstOrThrow();
    const profId = prof.id;
    const expId = exp.id;
    const reqId = req.id;
    const source = await dictionaryService.resolveSource('jobico');

    const company = await prisma.client.company.create({
      data: { name: `${testPrefix}-Market-Company` },
    });
    createdCompanyNames.push(company.name);

    const now = Date.now();
    const withinBoundary = new Date(now - (30 * 24 * 60 * 60 * 1000 - 60_000)); // 29d 23h 59m ago
    const outsideBoundary = new Date(now - (30 * 24 * 60 * 60 * 1000 + 60_000)); // 30d 1m ago

    const vIn = await prisma.client.vacancy.create({
      data: {
        title: `${testPrefix}-InWindow`,
        description: 'In 30d window',
        companyId: company.id,
        professionId: profId,
        experienceId: expId,
        requirements: { create: [{ requirementId: reqId }] },
        sourceRecords: {
          create: {
            sourceId: source.id,
            externalId: `${testPrefix}-in-window`,
            sourceUrl: `https://example.com/${testPrefix}-in`,
            sourceTitle: `${testPrefix}-InWindow`,
            sourceDescription: 'In 30d window',
            publishedAt: withinBoundary,
            lastSeenAt: withinBoundary,
          },
        },
      },
    });
    createdExternalIds.push(`${testPrefix}-in-window`);

    const vOut = await prisma.client.vacancy.create({
      data: {
        title: `${testPrefix}-OutWindow`,
        description: 'Outside 30d window',
        companyId: company.id,
        professionId: profId,
        experienceId: expId,
        requirements: { create: [{ requirementId: reqId }] },
        sourceRecords: {
          create: {
            sourceId: source.id,
            externalId: `${testPrefix}-out-window`,
            sourceUrl: `https://example.com/${testPrefix}-out`,
            sourceTitle: `${testPrefix}-OutWindow`,
            sourceDescription: 'Outside 30d window',
            publishedAt: outsideBoundary,
            lastSeenAt: outsideBoundary,
          },
        },
      },
    });
    createdExternalIds.push(`${testPrefix}-out-window`);

    const recalc = await marketService.recalculateProfiles();
    expect(recalc.profilesCreated).toBeGreaterThanOrEqual(1);

    const profile = await marketService.getProfile(profId, expId);
    if (profile.profile) {
      createdProfileIds.push(profile.profile.id);
    }

    const returnedIds = profile.vacancies.map((v) => v.id);
    expect(returnedIds).toContain(vIn.id);
    expect(returnedIds).not.toContain(vOut.id);
  });

  it('saves analytics snapshot and metrics in PostgreSQL and returns latest snapshot', async () => {
    const snapshot = await analyticsService.recalculateAnalytics();
    createdSnapshotIds.push(snapshot.id);

    expect(snapshot.id).toBeGreaterThan(0);
    expect(snapshot.metrics.length).toBeGreaterThan(0);

    const latest = await analyticsService.getLatestAnalytics();
    expect(latest.snapshot).not.toBeNull();
    expect(latest.snapshot?.id).toBe(snapshot.id);
    expect(latest.metrics.length).toBe(snapshot.metrics.length);
  });
});
