import 'reflect-metadata';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { AppModule } from './app.module';
import { PrismaService } from './prisma/prisma.service';

describe('Backend E2E Tests (PostgreSQL + HTTP)', () => {
  let app: INestApplication;
  let baseUrl: string;
  let prisma: PrismaService;

  const testPrefix = `e2e-test-${Date.now()}`;
  const createdExternalIds: string[] = [];
  const createdCompanyNames: string[] = [];
  const originalFetch = globalThis.fetch;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.listen(0, '127.0.0.1');
    const address = app.getHttpServer().address();
    const port = typeof address === 'string' ? 3000 : address.port;
    baseUrl = `http://127.0.0.1:${port}`;
    prisma = app.get(PrismaService);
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

    await app.close();
  });

  it('responds with 200 ok on readiness endpoint GET /', async () => {
    const res = await originalFetch(`${baseUrl}/`);
    expect(res.status).toBe(200);
    expect(await res.text()).toBe('ok');
  });

  it('imports feed via POST /api/ingestion/import and updates lastSeenAt without duplicates on repeat', async () => {
    const prof = await prisma.client.profession.findFirstOrThrow();
    const exp = await prisma.client.experience.findFirstOrThrow();
    const extId = `${testPrefix}-e2e-1`;
    const companyName = `${testPrefix}-E2E-Company`;
    createdExternalIds.push(extId);
    createdCompanyNames.push(companyName);

    const xml = `<?xml version="1.0" encoding="UTF-8"?>
<source>
  <job>
    <id>${extId}</id>
    <link>https://jobico.example.com/jobs/${extId}</link>
    <title>E2E Backend Engineer</title>
    <description>TypeScript Node.js PostgreSQL ${prof.name} ${exp.name}</description>
    <company>${companyName}</company>
    <employmenttype>full_time</employmenttype>
    <locationtype>remote</locationtype>
    <country>Ukraine</country>
    <city>Kyiv</city>
    <date>2026-06-10T10:00:00.000Z</date>
    <salary>3000 - 4500 USD</salary>
  </job>
</source>`;

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      return new Response(xml, { status: 200, headers: { 'Content-Type': 'application/xml' } });
    });

    const firstRes = await originalFetch(`${baseUrl}/api/ingestion/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'jobico' }),
    });
    expect(firstRes.status).toBe(200);
    const firstBody = (await firstRes.json()) as { createdCount: number; updatedCount: number };
    expect(firstBody.createdCount).toBe(1);
    expect(firstBody.updatedCount).toBe(0);

    const recordAfterFirst = await prisma.client.vacancySourceRecord.findFirstOrThrow({
      where: { externalId: extId },
    });

    await new Promise((r) => setTimeout(r, 25));

    const secondRes = await originalFetch(`${baseUrl}/api/ingestion/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'jobico' }),
    });
    expect(secondRes.status).toBe(200);
    const secondBody = (await secondRes.json()) as { createdCount: number; updatedCount: number };
    expect(secondBody.createdCount).toBe(0);
    expect(secondBody.updatedCount).toBe(1);

    const recordsAfterSecond = await prisma.client.vacancySourceRecord.findMany({
      where: { externalId: extId },
    });
    expect(recordsAfterSecond).toHaveLength(1);
    expect(recordsAfterSecond[0].lastSeenAt.getTime()).toBeGreaterThan(
      recordAfterFirst.lastSeenAt.getTime(),
    );
  });

  it('returns HTTP error status when feed fetch/parse fails and leaves DB records unchanged', async () => {
    const countBefore = await prisma.client.vacancySourceRecord.count();

    vi.spyOn(globalThis, 'fetch').mockImplementation(async (input, init) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      if (url.startsWith(baseUrl)) {
        return originalFetch(input, init);
      }
      return new Response('<invalid-xml-without-source>', {
        status: 200,
        headers: { 'Content-Type': 'application/xml' },
      });
    });

    const res = await originalFetch(`${baseUrl}/api/ingestion/import`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ source: 'jobico' }),
    });
    expect(res.status).toBeGreaterThanOrEqual(400);

    const countAfter = await prisma.client.vacancySourceRecord.count();
    expect(countAfter).toBe(countBefore);
  });
});
