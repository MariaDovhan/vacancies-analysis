import { describe, expect, it, vi } from 'vitest';
import { ProcessContextService } from '../common/context/process-context.service';
import { InvalidFeedXmlError, SourceUnavailableError } from '../common/errors/app.errors';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { InMemoryDatabaseService } from '../prisma/in-memory-database.service';
import { JobicoAdapter } from './adapters/jobico.adapter';
import { InMemoryIngestionRepository } from './repositories/in-memory-ingestion.repository';
import { DictionaryService } from './services/dictionary.service';
import { NormalizationService } from './services/normalization.service';

describe('JobicoAdapter and NormalizationService', () => {
  const contextService = new ProcessContextService();
  const logger = new AppLoggerService(contextService);

  it('retries transient HTTP failures and succeeds when source recovers', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce(
        new Response('unavailable', { status: 503, statusText: 'Unavailable' }),
      )
      .mockRejectedValueOnce(new Error('ECONNRESET'))
      .mockResolvedValueOnce(
        new Response(
          `<?xml version="1.0" encoding="UTF-8"?>
           <source><job><id>1</id><link>https://jobico.io/jobs/1</link><title>Middle Node.js Backend Developer</title><company>Acme</company><date>2026-12-05T10:00:00Z</date></job></source>`,
          { status: 200 },
        ),
      );

    const adapter = new JobicoAdapter(logger, [1, 1, 1, 1], fetchMock);
    const items = await adapter.fetchAndParseFeed('https://jobico.io/api/feeds/jobs.xml');

    expect(fetchMock).toHaveBeenCalledTimes(3);
    expect(items).toHaveLength(1);
    expect(items[0].externalId).toBe('1');
  });

  it('throws SourceUnavailableError after exhausting retries', async () => {
    const fetchMock = vi.fn().mockRejectedValue(new Error('Network down'));
    const adapter = new JobicoAdapter(logger, [1, 1], fetchMock);

    await expect(
      adapter.fetchAndParseFeed('https://jobico.io/api/feeds/jobs.xml'),
    ).rejects.toBeInstanceOf(SourceUnavailableError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('aborts timed-out feed requests, retries, and succeeds on recovery', async () => {
    const fetchMock = vi
      .fn()
      .mockImplementationOnce(
        (_url: string, init?: RequestInit) =>
          new Promise<Response>((_resolve, reject) => {
            init?.signal?.addEventListener('abort', () => {
              reject(new DOMException('The operation was aborted', 'AbortError'));
            });
          }),
      )
      .mockResolvedValueOnce(
        new Response(
          `<?xml version="1.0" encoding="UTF-8"?>
           <source><job><id>timeout-ok</id><link>https://jobico.io/jobs/1</link><title>Senior Backend Developer</title><company>Acme</company><date>2026-12-05T10:00:00Z</date></job></source>`,
          { status: 200 },
        ),
      );

    const adapter = new JobicoAdapter(logger, [1, 1], fetchMock, 20);
    const items = await adapter.fetchAndParseFeed('https://jobico.io/api/feeds/jobs.xml');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(items).toHaveLength(1);
    expect(items[0].externalId).toBe('timeout-ok');
  });

  it('throws SourceUnavailableError when all retry attempts time out', async () => {
    const fetchMock = vi.fn().mockImplementation(
      (_url: string, init?: RequestInit) =>
        new Promise<Response>((_resolve, reject) => {
          init?.signal?.addEventListener('abort', () => {
            reject(new DOMException('The operation was aborted', 'AbortError'));
          });
        }),
    );

    const adapter = new JobicoAdapter(logger, [1, 1], fetchMock, 15);
    await expect(
      adapter.fetchAndParseFeed('https://jobico.io/api/feeds/jobs.xml'),
    ).rejects.toBeInstanceOf(SourceUnavailableError);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it('aborts and retries when response body reading hangs past timeout', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValueOnce({
        ok: true,
        status: 200,
        statusText: 'OK',
        text: () => new Promise<string>(() => {}),
      } as unknown as Response)
      .mockResolvedValueOnce(
        new Response(
          `<?xml version="1.0" encoding="UTF-8"?>
           <source><job><id>body-timeout-ok</id><link>https://jobico.io/jobs/1</link><title>Senior Backend Developer</title><company>Acme</company><date>2026-12-05T10:00:00Z</date></job></source>`,
          { status: 200 },
        ),
      );

    const adapter = new JobicoAdapter(logger, [1, 1], fetchMock, 20);
    const items = await adapter.fetchAndParseFeed('https://jobico.io/api/feeds/jobs.xml');

    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(items).toHaveLength(1);
    expect(items[0].externalId).toBe('body-timeout-ok');
  });

  it('throws InvalidFeedXmlError on malformed or non-source XML', () => {
    const adapter = new JobicoAdapter(logger, []);
    expect(() => adapter.parseXml('<broken><xml')).toThrow(InvalidFeedXmlError);
    expect(() => adapter.parseXml('<rss><channel></channel></rss>')).toThrow(InvalidFeedXmlError);
  });

  it('validates fields, salary ranges, unknown currencies/employment types, and aliases', async () => {
    const db = new InMemoryDatabaseService();
    const repo = new InMemoryIngestionRepository(db, logger);
    const dictService = new DictionaryService(repo, logger);
    const normalization = new NormalizationService(logger);
    const lookup = await dictService.getLookup();

    const result = normalization.normalizeBatch(
      [
        {
          externalId: 'valid-1',
          sourceUrl: 'https://jobico.io/jobs/valid-1',
          title: 'Senior Backend Developer (Node.js)',
          company: 'TechCorp',
          employmentType: 'contract',
          locationFormat: 'remote',
          publishedAt: '2026-12-05T10:00:00.000Z',
          salary: '3000-4500 usd',
          description: '<p>Require TS, Postgres, Docker, Upper-Intermediate English.</p>',
        },
        {
          externalId: 'unknown-curr',
          sourceUrl: 'https://jobico.io/jobs/unknown-curr',
          title: 'Middle Frontend Developer',
          company: 'WebCo',
          employmentType: 'full-time',
          locationFormat: 'hybrid',
          publishedAt: '2026-12-05T10:00:00.000Z',
          salary: '10000-15000 PLN',
          description: '<p>React and TypeScript</p>',
        },
        {
          externalId: 'bad-salary',
          sourceUrl: 'https://jobico.io/jobs/bad-salary',
          title: 'Junior QA Engineer',
          company: 'QACorp',
          publishedAt: '2026-12-05T10:00:00.000Z',
          salary: '5000-2000 USD',
          description: '<p>Testing</p>',
        },
        {
          externalId: 'bad-url',
          sourceUrl: 'not-a-url',
          title: 'Middle Backend Developer',
          company: 'BadUrlCo',
          publishedAt: '2026-12-05T10:00:00.000Z',
        },
        {
          externalId: 'non-it',
          sourceUrl: 'https://jobico.io/jobs/non-it',
          title: 'Fleet Manager',
          company: 'Logistics',
          publishedAt: '2026-12-05T10:00:00.000Z',
          description: '<p>Manage trucks</p>',
        },
      ],
      lookup,
    );

    expect(result.totalParsed).toBe(5);
    expect(result.validVacancies).toHaveLength(2);
    expect(result.skippedInvalid).toBe(3);

    const first = result.validVacancies[0];
    expect(first.employmentTypeId).toBeNull();
    expect(first.englishLevel).toBe('B2');
    expect(first.minSalary).toBe(3000);
    expect(first.maxSalary).toBe(4500);
    expect(first.currencyId).toBe(lookup.currenciesByCode.get('USD'));
    expect(first.requirementIds.length).toBeGreaterThanOrEqual(3);

    const second = result.validVacancies[1];
    expect(second.minSalary).toBeNull();
    expect(second.maxSalary).toBeNull();
    expect(second.currencyId).toBeNull();
  });
});
