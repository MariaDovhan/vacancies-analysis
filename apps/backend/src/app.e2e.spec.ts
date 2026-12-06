import 'reflect-metadata';
import { IncomingMessage, ServerResponse } from 'node:http';
import { Socket } from 'node:net';
import { PassThrough } from 'node:stream';
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import { AppModule } from './app.module';
import { JOBICO_FETCH_FN, JOBICO_RETRY_DELAYS_MS } from './ingestion/adapters/jobico.adapter';
import { InMemoryDatabaseService } from './prisma/in-memory-database.service';
import { ScheduledJobsService } from './scheduled-jobs/scheduled-jobs.service';

const SAMPLE_XML = `<?xml version="1.0" encoding="UTF-8"?>
<source>
  <publisher>Jobico</publisher>
  <job>
    <id>job-1</id>
    <link>https://jobico.io/jobs/senior-node-1</link>
    <title>Senior Backend Developer (Node.js)</title>
    <company>AlphaTech</company>
    <employmenttype>full-time</employmenttype>
    <locationtype>remote</locationtype>
    <country>Ukraine</country>
    <city>Kyiv</city>
    <date>2026-12-05T10:00:00.000Z</date>
    <salary>3500-4500 USD</salary>
    <description><![CDATA[<p>Requirements: TypeScript, Node.js, PostgreSQL, Docker, B2 English.</p>]]></description>
  </job>
  <job>
    <id>job-2</id>
    <link>https://jobico.io/jobs/senior-node-2</link>
    <title>Senior Backend Developer (TypeScript)</title>
    <company>BetaSoft</company>
    <employmenttype>contract</employmenttype>
    <locationtype>hybrid</locationtype>
    <country>Ukraine</country>
    <city>Lviv</city>
    <date>2026-12-04T10:00:00.000Z</date>
    <salary>4500-5500 USD</salary>
    <description><![CDATA[<p>Requirements: TypeScript, Node.js, PostgreSQL, Kubernetes, C1 English.</p>]]></description>
  </job>
  <job>
    <id>job-3</id>
    <link>https://jobico.io/jobs/senior-node-3</link>
    <title>Senior Backend Developer (Python)</title>
    <company>GammaLabs</company>
    <employmenttype>part-time</employmenttype>
    <locationtype>office</locationtype>
    <country>Ukraine</country>
    <city>Kyiv</city>
    <date>2026-12-03T10:00:00.000Z</date>
    <salary>4000-4000 USD</salary>
    <description><![CDATA[<p>Requirements: Python, Django, PostgreSQL, Git.</p>]]></description>
  </job>
  <job>
    <id>job-4</id>
    <link>https://jobico.io/jobs/senior-node-4</link>
    <title>Senior Backend Developer (TypeScript)</title>
    <company>DeltaCore</company>
    <employmenttype>full-time</employmenttype>
    <locationtype>remote</locationtype>
    <country>Ukraine</country>
    <city>Kharkiv</city>
    <date>2026-12-02T10:00:00.000Z</date>
    <salary>3000-4000 USD</salary>
    <description><![CDATA[<p>Requirements: TypeScript, Node.js.</p>]]></description>
  </job>
  <job>
    <id>job-invalid</id>
    <link>invalid-url</link>
    <title>Senior Backend Developer</title>
    <company>BrokenCo</company>
    <date>2026-12-01T10:00:00.000Z</date>
  </job>
  <job>
    <id>job-non-it</id>
    <link>https://jobico.io/jobs/accountant</link>
    <title>Головний бухгалтер</title>
    <company>FinanceCo</company>
    <date>2026-12-01T10:00:00.000Z</date>
    <description><![CDATA[<p>Облік та податки</p>]]></description>
  </job>
</source>`;

interface HttpCallResult {
  status: number;
  headers: Record<string, string | string[] | undefined>;
  json: <T>() => T;
}

async function dispatchHttp(
  app: INestApplication,
  method: string,
  url: string,
  body?: unknown,
): Promise<HttpCallResult> {
  const expressHandler = app.getHttpAdapter().getInstance() as (
    req: IncomingMessage,
    res: ServerResponse,
  ) => void;

  const payload = body !== undefined ? Buffer.from(JSON.stringify(body), 'utf8') : null;
  const socket = new PassThrough() as unknown as Socket;
  const req = new IncomingMessage(socket);
  req.method = method;
  req.url = url;
  req.headers = {
    host: 'localhost',
    ...(payload
      ? {
          'content-type': 'application/json',
          'content-length': String(payload.length),
        }
      : {}),
  };

  if (payload) {
    req.push(payload);
  }
  req.push(null);

  const res = new ServerResponse(req);
  const chunks: Buffer[] = [];
  const originalWrite = res.write.bind(res);
  const originalEnd = res.end.bind(res);

  res.write = ((chunk: unknown, ...rest: unknown[]) => {
    if (chunk) {
      chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
    }
    return (originalWrite as (...args: unknown[]) => boolean)(chunk, ...rest);
  }) as typeof res.write;

  return new Promise<HttpCallResult>((resolve) => {
    res.end = ((chunk?: unknown, ...rest: unknown[]) => {
      if (chunk && typeof chunk !== 'function') {
        chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(String(chunk)));
      }
      const result = (originalEnd as (...args: unknown[]) => ServerResponse)(chunk, ...rest);
      const rawBody = Buffer.concat(chunks).toString('utf8');
      resolve({
        status: res.statusCode,
        headers: res.getHeaders() as Record<string, string | string[] | undefined>,
        json: <T>() => JSON.parse(rawBody) as T,
      });
      return result;
    }) as typeof res.end;

    expressHandler(req, res);
  });
}

describe('Backend HTTP API E2E (In-Memory Prototype)', () => {
  let app: INestApplication;
  let inMemoryDb: InMemoryDatabaseService;
  let fetchMock: ReturnType<typeof vi.fn>;

  beforeAll(async () => {
    process.env.USE_IN_MEMORY_DB = 'true';
    process.env.DATABASE_URL =
      process.env.DATABASE_URL ||
      'postgresql://postgres:postgres@127.0.0.1:5435/vacancies_local?schema=local';
    process.env.NODE_ENV = 'test';

    fetchMock = vi.fn().mockImplementation(async () => new Response(SAMPLE_XML, { status: 200 }));

    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    })
      .overrideProvider(JOBICO_RETRY_DELAYS_MS)
      .useValue([1, 1])
      .overrideProvider(JOBICO_FETCH_FN)
      .useValue(fetchMock)
      .compile();

    app = moduleRef.createNestApplication();
    await app.init();
    inMemoryDb = app.get(InMemoryDatabaseService);
  });

  beforeEach(() => {
    inMemoryDb.reset();
    fetchMock.mockImplementation(async () => new Response(SAMPLE_XML, { status: 200 }));
  });

  afterAll(async () => {
    await app?.close();
  });

  it('runs full import -> market profile -> analytics flow and keeps re-import idempotent', async () => {
    const dictRes = await dispatchHttp(app, 'GET', '/api/market/dictionaries');
    expect(dictRes.status).toBe(200);
    const dictionaries = dictRes.json<{
      professions: Array<{ id: number; name: string }>;
      experiences: Array<{ id: number; name: string }>;
    }>();
    const backendProf = dictionaries.professions.find((p) => p.name === 'Backend Developer')!;
    const seniorExp = dictionaries.experiences.find((e) => e.name === 'Senior')!;
    expect(backendProf).toBeDefined();
    expect(seniorExp).toBeDefined();

    const emptyAnalyticsRes = await dispatchHttp(app, 'GET', '/api/analytics');
    expect(emptyAnalyticsRes.status).toBe(200);
    const emptyAnalytics = emptyAnalyticsRes.json<{ snapshot: null; message: string }>();
    expect(emptyAnalytics.snapshot).toBeNull();
    expect(emptyAnalytics.message).toBeTruthy();

    const emptyProfileRes = await dispatchHttp(
      app,
      'GET',
      `/api/market/profiles/${backendProf.id}/${seniorExp.id}`,
    );
    expect(emptyProfileRes.status).toBe(200);
    const emptyProfile = emptyProfileRes.json<{ profile: null; message: string }>();
    expect(emptyProfile.profile).toBeNull();
    expect(emptyProfile.message).toBeTruthy();

    const importRes = await dispatchHttp(app, 'POST', '/api/ingestion/import', {
      source: 'jobico',
    });
    expect(importRes.status).toBe(200);
    expect(importRes.headers['x-business-process-id']).toBeTruthy();
    const importBody = importRes.json<{
      businessProcessId: string;
      totalFetched: number;
      validCount: number;
      createdCount: number;
      updatedCount: number;
      skippedInvalid: number;
    }>();
    expect(importBody.totalFetched).toBe(6);
    expect(importBody.validCount).toBe(4);
    expect(importBody.createdCount).toBe(4);
    expect(importBody.updatedCount).toBe(0);
    expect(importBody.skippedInvalid).toBe(2);

    const secondImportRes = await dispatchHttp(app, 'POST', '/api/ingestion/import');
    expect(secondImportRes.status).toBe(200);
    const secondImport = secondImportRes.json<typeof importBody>();
    expect(secondImport.createdCount).toBe(0);
    expect(secondImport.updatedCount).toBe(4);
    expect(inMemoryDb.vacancies).toHaveLength(4);

    const profileRes = await dispatchHttp(
      app,
      'GET',
      `/api/market/profiles/${backendProf.id}/${seniorExp.id}`,
    );
    expect(profileRes.status).toBe(200);
    const profileBody = profileRes.json<{
      profile: { vacancyCount: number };
      coreRequirements: Array<{ name: string; frequency: number }>;
      additionalRequirements: Array<{ name: string; frequency: number }>;
      vacancies: Array<{ title: string; coreMatchRatio: number }>;
    }>();
    expect(profileBody.profile.vacancyCount).toBe(4);
    expect(profileBody.coreRequirements.every((r) => r.frequency > 0.3)).toBe(true);
    expect(profileBody.additionalRequirements.every((r) => r.frequency <= 0.3)).toBe(true);
    expect(profileBody.vacancies).toHaveLength(4);
    for (let i = 1; i < profileBody.vacancies.length; i += 1) {
      expect(profileBody.vacancies[i - 1].coreMatchRatio).toBeGreaterThanOrEqual(
        profileBody.vacancies[i].coreMatchRatio,
      );
    }
    expect(profileBody.vacancies[0].coreMatchRatio).toBe(1);
    expect(profileBody.vacancies[3].title).toContain('Python');

    const analyticsRes = await dispatchHttp(app, 'GET', '/api/analytics');
    expect(analyticsRes.status).toBe(200);
    const analyticsBody = analyticsRes.json<{
      snapshot: { id: number };
      totalVacancies: number;
      salaryByProfession: Array<{
        group: string;
        averageSalary: number;
        medianSalary: number;
        salaryVacancyCount: number;
        totalVacancyCount: number;
      }>;
      locationFormatDistribution: Array<{ locationFormat: string; count: number }>;
      englishLevelDistribution: Array<{ englishLevel: string; count: number }>;
    }>();
    expect(analyticsBody.snapshot.id).toBeGreaterThan(0);
    expect(analyticsBody.totalVacancies).toBe(4);
    expect(analyticsBody.salaryByProfession[0]).toMatchObject({
      group: 'Backend Developer (USD)',
      averageSalary: 4125,
      medianSalary: 4000,
      salaryVacancyCount: 4,
      totalVacancyCount: 4,
    });
    expect(analyticsBody.locationFormatDistribution.length).toBeGreaterThan(0);
    expect(analyticsBody.englishLevelDistribution.length).toBeGreaterThan(0);
  });

  it('validates DTOs, numeric IDs, 404 not found, and maps upstream/XML failures', async () => {
    const badIdRes = await dispatchHttp(app, 'GET', '/api/market/profiles/0/1');
    expect(badIdRes.status).toBe(400);
    const badIdBody = badIdRes.json<{
      errorCode: string;
      businessProcessId: string;
    }>();
    expect(badIdBody.errorCode).toBe('VALIDATION_ERROR');
    expect(badIdBody.businessProcessId).toBeTruthy();

    const nonNumericRes = await dispatchHttp(app, 'GET', '/api/market/profiles/abc/1');
    expect(nonNumericRes.status).toBe(400);

    const unknownQueryRes = await dispatchHttp(app, 'GET', '/api/analytics?foo=bar');
    expect(unknownQueryRes.status).toBe(400);

    const notFoundRes = await dispatchHttp(app, 'GET', '/api/market/profiles/999999/1');
    expect(notFoundRes.status).toBe(404);
    const notFoundBody = notFoundRes.json<{ errorCode: string }>();
    expect(notFoundBody.errorCode).toBe('NOT_FOUND');

    const badSourceRes = await dispatchHttp(app, 'POST', '/api/ingestion/import', {
      source: 'unknown-source',
    });
    expect(badSourceRes.status).toBe(400);

    const shortSourceRes = await dispatchHttp(app, 'POST', '/api/ingestion/import', {
      source: 'a',
    });
    expect(shortSourceRes.status).toBe(400);

    fetchMock.mockImplementationOnce(async () => new Response('<not-valid-xml', { status: 200 }));
    const invalidXmlRes = await dispatchHttp(app, 'POST', '/api/ingestion/import');
    expect(invalidXmlRes.status).toBe(502);

    fetchMock.mockImplementation(async () => new Response('down', { status: 503 }));
    const downRes = await dispatchHttp(app, 'POST', '/api/ingestion/import');
    expect(downRes.status).toBe(503);
    const downBody = downRes.json<{ errorCode: string }>();
    expect(downBody.errorCode).toBe('SOURCE_UNAVAILABLE');
  });

  it('executes scheduled daily job inside its own businessProcessId context', async () => {
    const scheduledJobs = app.get(ScheduledJobsService);
    const result = await scheduledJobs.runDailyJob();

    expect(result.businessProcessId).toBeTruthy();
    expect(result.importSummary.createdCount).toBe(4);
    expect(result.profilesResult.profilesCreated).toBe(1);
    expect(result.analyticsSnapshotId).toBeGreaterThan(0);
  });
});
