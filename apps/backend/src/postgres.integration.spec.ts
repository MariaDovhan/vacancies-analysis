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
    const leakedVacancy = await prisma.client.vacancy.findFirst({
      where: { title: 'Valid Vacancy Before Failure' },
    });

    expect(leakedSourceRecord).toBeNull();
    expect(leakedCompany).toBeNull();
    expect(leakedVacancy).toBeNull();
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

    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    try {
      const now = Date.now();
      const exactBoundary = new Date(now - 30 * 24 * 60 * 60 * 1000); // exactly 30d ago (>=)
      const oneMsOlder = new Date(now - 30 * 24 * 60 * 60 * 1000 - 1); // 30d + 1ms ago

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
              publishedAt: exactBoundary,
              lastSeenAt: exactBoundary,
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
              publishedAt: oneMsOlder,
              lastSeenAt: oneMsOlder,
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
    } finally {
      vi.useRealTimers();
    }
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

  it('returns full vacancy fields and newest source record metadata in PrismaMarketRepository.getActiveVacanciesForProfile', async () => {
    const professions = await prisma.client.profession.findMany({ take: 2 });
    const experiences = await prisma.client.experience.findMany({ take: 2 });
    const currency = await prisma.client.currency.findFirstOrThrow();
    const empType = await prisma.client.employmentType.findFirstOrThrow();
    const locFormat = await prisma.client.locationFormat.findFirstOrThrow();
    const req = await prisma.client.requirement.findFirstOrThrow();
    const source = await dictionaryService.resolveSource('jobico');

    const targetProf = professions[0];
    const otherProf = professions[1] ?? professions[0];
    const targetExp = experiences[0];
    const otherExp = experiences[1] ?? experiences[0];

    const company = await prisma.client.company.create({
      data: { name: `${testPrefix}-MarketRepo-Co` },
    });
    createdCompanyNames.push(company.name);

    const olderDate = new Date('2026-06-01T10:00:00.000Z');
    const newerDate = new Date('2026-06-12T10:00:00.000Z');
    const sinceDate = new Date('2026-05-16T12:00:00.000Z');

    const matchingVacancy = await prisma.client.vacancy.create({
      data: {
        title: `${testPrefix}-FullFields`,
        description: 'Full fields vacancy',
        companyId: company.id,
        professionId: targetProf.id,
        experienceId: targetExp.id,
        employmentTypeId: empType.id,
        locationFormatId: locFormat.id,
        currencyId: currency.id,
        minSalary: 2500,
        maxSalary: 4500,
        englishLevel: 'B2',
        country: 'Ukraine',
        city: 'Kyiv',
        requirements: { create: [{ requirementId: req.id }] },
        sourceRecords: {
          create: [
            {
              sourceId: source.id,
              externalId: `${testPrefix}-multi-1`,
              sourceUrl: 'https://example.com/older',
              sourceTitle: `${testPrefix}-FullFields`,
              sourceDescription: 'Older record',
              publishedAt: olderDate,
              lastSeenAt: olderDate,
            },
            {
              sourceId: source.id,
              externalId: `${testPrefix}-multi-2`,
              sourceUrl: 'https://example.com/newer',
              sourceTitle: `${testPrefix}-FullFields`,
              sourceDescription: 'Newer record',
              publishedAt: newerDate,
              lastSeenAt: newerDate,
            },
          ],
        },
      },
    });
    createdExternalIds.push(`${testPrefix}-multi-1`, `${testPrefix}-multi-2`);

    if (otherProf.id !== targetProf.id || otherExp.id !== targetExp.id) {
      await prisma.client.vacancy.create({
        data: {
          title: `${testPrefix}-OtherProfile`,
          description: 'Different profession/experience',
          companyId: company.id,
          professionId: otherProf.id,
          experienceId: otherExp.id,
          sourceRecords: {
            create: {
              sourceId: source.id,
              externalId: `${testPrefix}-other-prof`,
              sourceUrl: 'https://example.com/other',
              sourceTitle: `${testPrefix}-OtherProfile`,
              sourceDescription: 'Other',
              publishedAt: newerDate,
              lastSeenAt: newerDate,
            },
          },
        },
      });
      createdExternalIds.push(`${testPrefix}-other-prof`);
    }

    const marketRepo = new PrismaMarketRepository(prisma, logger);
    const results = await marketRepo.getActiveVacanciesForProfile(
      targetProf.id,
      targetExp.id,
      sinceDate,
    );

    const found = results.find((v) => v.id === matchingVacancy.id);
    expect(found).toBeDefined();
    expect(found?.companyName).toBe(company.name);
    expect(found?.minSalary).toBe(2500);
    expect(found?.maxSalary).toBe(4500);
    expect(found?.currency).toBe(currency.code);
    expect(found?.employmentType).toBe(empType.code);
    expect(found?.locationFormat).toBe(locFormat.code);
    expect(found?.requirements.map((r) => r.id)).toContain(req.id);
    expect(found?.sourceUrl).toBe('https://example.com/newer');
    expect(found?.publishedAt?.toISOString()).toBe(newerDate.toISOString());
    expect(found?.lastSeenAt.toISOString()).toBe(newerDate.toISOString());
  });

  it('handles mixed batch of existing and new vacancy for same company in PrismaIngestionRepository', async () => {
    const source = await dictionaryService.resolveSource('jobico');
    const prof = await prisma.client.profession.findFirstOrThrow();
    const exp = await prisma.client.experience.findFirstOrThrow();
    const reqs = await prisma.client.requirement.findMany({ take: 2 });
    const req1 = reqs[0].id;
    const req2 = (reqs[1] ?? reqs[0]).id;

    const companyName = `${testPrefix}-MixedBatch-Co`;
    const extExisting = `${testPrefix}-mixed-existing`;
    const extNew = `${testPrefix}-mixed-new`;
    createdCompanyNames.push(companyName);
    createdExternalIds.push(extExisting, extNew);

    const first = await ingestionRepo.persistImportBatch(source.id, [
      {
        externalId: extExisting,
        title: 'Original Title',
        description: 'Original Desc',
        sourceTitle: 'Original Title',
        sourceDescription: 'Original Desc',
        companyName,
        professionId: prof.id,
        experienceId: exp.id,
        employmentTypeId: null,
        locationFormatId: null,
        englishLevel: 'B1',
        country: 'Ukraine',
        city: 'Lviv',
        minSalary: 1000,
        maxSalary: 2000,
        currencyId: null,
        sourceUrl: 'https://example.com/existing',
        publishedAt: new Date('2026-06-10T10:00:00.000Z'),
        requirementIds: [req1],
      },
    ]);
    expect(first.createdCount).toBe(1);
    expect(first.updatedCount).toBe(0);

    await new Promise((r) => setTimeout(r, 25));

    const mixed = await ingestionRepo.persistImportBatch(source.id, [
      {
        externalId: extExisting,
        title: 'Changed Title Should Not Overwrite',
        description: 'Changed Desc',
        sourceTitle: 'Changed Title Should Not Overwrite',
        sourceDescription: 'Changed Desc',
        companyName,
        professionId: prof.id,
        experienceId: exp.id,
        employmentTypeId: null,
        locationFormatId: null,
        englishLevel: 'C1',
        country: 'Ukraine',
        city: 'Kyiv',
        minSalary: 9999,
        maxSalary: 9999,
        currencyId: null,
        sourceUrl: 'https://example.com/existing',
        publishedAt: new Date('2026-06-10T10:00:00.000Z'),
        requirementIds: [req2],
      },
      {
        externalId: extNew,
        title: 'Brand New Vacancy',
        description: 'New Desc',
        sourceTitle: 'Brand New Vacancy',
        sourceDescription: 'New Desc',
        companyName,
        professionId: prof.id,
        experienceId: exp.id,
        employmentTypeId: null,
        locationFormatId: null,
        englishLevel: 'B2',
        country: 'Ukraine',
        city: 'Kyiv',
        minSalary: 3000,
        maxSalary: 4000,
        currencyId: null,
        sourceUrl: 'https://example.com/new',
        publishedAt: new Date('2026-06-12T10:00:00.000Z'),
        requirementIds: [req2],
      },
    ]);

    expect(mixed.createdCount).toBe(1);
    expect(mixed.updatedCount).toBe(1);

    const existingRecord = await prisma.client.vacancySourceRecord.findUniqueOrThrow({
      where: { sourceId_externalId: { sourceId: source.id, externalId: extExisting } },
      include: { vacancy: { include: { requirements: true } } },
    });
    expect(existingRecord.vacancy.title).toBe('Original Title');
    expect(existingRecord.vacancy.requirements.map((r) => r.requirementId)).toEqual([req1]);

    const newRecord = await prisma.client.vacancySourceRecord.findUniqueOrThrow({
      where: { sourceId_externalId: { sourceId: source.id, externalId: extNew } },
      include: { vacancy: { include: { requirements: true } } },
    });
    expect(newRecord.vacancy.title).toBe('Brand New Vacancy');
    expect(newRecord.vacancy.requirements.map((r) => r.requirementId)).toEqual([req2]);
  });
});
