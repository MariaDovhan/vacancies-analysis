import { describe, expect, it, vi } from 'vitest';
import { FeedParseDomainError, ValidationDomainError } from './errors';
import { IngestionOrchestrator } from './ingestion-orchestrator';

describe('IngestionOrchestrator', () => {
  it('fetches raw XML, parses, normalizes inside core, and persists via DI ports', async () => {
    const rawXml = `
      <jobs>
        <job>
          <id>101</id>
          <url>https://jobico.io/job/101</url>
          <title>Node.js Developer</title>
          <description>TypeScript</description>
          <company>Acme</company>
          <pubDate>2026-12-15T10:00:00Z</pubDate>
        </job>
        <job>
          <id></id>
          <url>https://jobico.io/job/102</url>
          <title>Invalid</title>
          <company>Acme</company>
        </job>
      </jobs>
    `;

    const feedFetcher = {
      fetchRawFeed: vi.fn().mockResolvedValue(rawXml),
    };
    const repository = {
      resolveSource: vi.fn().mockResolvedValue({
        id: 1,
        name: 'jobico',
        feedUrl: 'https://jobico.io/api/feeds/jobs.xml',
      }),
      getDictionaryLookup: vi.fn().mockResolvedValue({
        professionsByName: new Map([['Other', 1]]),
        experiencesByName: new Map([['Middle', 1]]),
        currenciesByCode: new Map([['USD', 1]]),
        employmentTypesByCode: new Map(),
        locationFormatsByCode: new Map(),
        requirementsByAlias: new Map([['typescript', 1]]),
      }),
      persistBatch: vi.fn().mockResolvedValue({
        createdCount: 1,
        updatedCount: 0,
      }),
    };
    const logger = { info: vi.fn() };

    const orchestrator = new IngestionOrchestrator({ feedFetcher, repository, logger });
    const summary = await orchestrator.runImport('jobico', 'bp-123');

    expect(repository.resolveSource).toHaveBeenCalledWith('jobico');
    expect(feedFetcher.fetchRawFeed).toHaveBeenCalledWith('https://jobico.io/api/feeds/jobs.xml');
    expect(repository.persistBatch).toHaveBeenCalledTimes(1);
    expect(summary.totalFetched).toBe(2);
    expect(summary.validCount).toBe(1);
    expect(summary.createdCount).toBe(1);
    expect(summary.skippedInvalid).toBe(1);
  });

  it('throws FeedParseDomainError when raw XML is empty', async () => {
    const orchestrator = new IngestionOrchestrator({
      feedFetcher: { fetchRawFeed: vi.fn().mockResolvedValue('   ') },
      repository: {
        resolveSource: vi.fn().mockResolvedValue({
          id: 1,
          name: 'jobico',
          feedUrl: 'https://jobico.io/api/feeds/jobs.xml',
        }),
        getDictionaryLookup: vi.fn(),
        persistBatch: vi.fn(),
      },
      logger: { info: vi.fn() },
    });

    await expect(orchestrator.runImport('jobico', 'bp-err-1')).rejects.toThrow(
      FeedParseDomainError,
    );
  });

  it('propagates validation errors from IngestionRepositoryPort', async () => {
    const orchestrator = new IngestionOrchestrator({
      feedFetcher: { fetchRawFeed: vi.fn() },
      repository: {
        resolveSource: vi
          .fn()
          .mockRejectedValue(new ValidationDomainError('Unknown source: invalid')),
        getDictionaryLookup: vi.fn(),
        persistBatch: vi.fn(),
      },
      logger: { info: vi.fn() },
    });

    await expect(orchestrator.runImport('invalid', 'bp-err-2')).rejects.toThrow(
      ValidationDomainError,
    );
  });
});
