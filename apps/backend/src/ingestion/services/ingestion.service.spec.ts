import { describe, expect, it, vi } from 'vitest';
import { AppConfigService } from '../../common/config/app-config.service';
import { ProcessContextService } from '../../common/context/process-context.service';
import { DomainEventBusService } from '../../common/events/domain-event-bus.service';
import { SourceUnavailableError, ValidationAppError } from '../../common/errors/app.errors';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { JobicoAdapter } from '../adapters/jobico.adapter';
import { IngestionRepository } from '../repositories/ingestion.repository.interface';
import { DictionaryService } from './dictionary.service';
import { IngestionService } from './ingestion.service';
import { NormalizationService } from './normalization.service';

function createMockLogger(): AppLoggerService {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as unknown as AppLoggerService;
}

describe('IngestionService', () => {
  function setup() {
    const jobicoAdapter = {
      fetchRawFeed: vi
        .fn()
        .mockResolvedValue(
          '<jobs><job><id>1</id><url>https://jobico.io/1</url><title>Node.js</title><company>Acme</company><pubDate>2026-06-15T12:00:00Z</pubDate></job><job><id></id><title>Bad1</title></job><job><id></id><title>Bad2</title></job></jobs>',
        ),
    } as unknown as JobicoAdapter;

    const dictionaryService = {
      resolveSource: vi.fn().mockResolvedValue({
        id: 1,
        name: 'jobico',
        feedUrl: 'https://source.example.com/feed.xml',
      }),
      getLookup: vi.fn().mockResolvedValue({
        professionsByName: new Map([['Other', 1]]),
        experiencesByName: new Map([['Middle', 1]]),
        currenciesByCode: new Map([['USD', 1]]),
        employmentTypesByCode: new Map(),
        locationFormatsByCode: new Map(),
        requirementsByAlias: new Map(),
      }),
    } as unknown as DictionaryService;

    const normalizationService = {
      normalizeBatch: vi.fn().mockReturnValue({
        validVacancies: [{ externalId: '1' }],
        skippedInvalid: 2,
        totalParsed: 3,
      }),
    } as unknown as NormalizationService;

    const importedAt = new Date('2026-06-15T12:00:00.000Z');
    const repository = {
      persistImportBatch: vi.fn().mockResolvedValue({
        createdCount: 1,
        updatedCount: 0,
        batchCreatedAt: importedAt,
      }),
    } as unknown as IngestionRepository;

    const config = {
      jobicoFeedUrl: 'https://config.example.com/jobico.xml',
    } as unknown as AppConfigService;

    const processContext = new ProcessContextService();
    const eventBus = {
      emitIngestionCompleted: vi.fn().mockResolvedValue(undefined),
    } as unknown as DomainEventBusService;

    const service = new IngestionService(
      jobicoAdapter,
      dictionaryService,
      normalizationService,
      repository,
      config,
      processContext,
      createMockLogger(),
      eventBus,
    );

    return {
      service,
      jobicoAdapter,
      dictionaryService,
      normalizationService,
      repository,
      config,
      processContext,
      eventBus,
      importedAt,
    };
  }

  it('creates a new process context when none exists, uses config.jobicoFeedUrl for jobico, returns summary, and emits event', async () => {
    const { service, jobicoAdapter, eventBus, importedAt } = setup();

    const summary = await service.importFromSource('jobico');

    expect(jobicoAdapter.fetchRawFeed).toHaveBeenCalledWith(
      'https://config.example.com/jobico.xml',
    );
    expect(summary).toEqual({
      businessProcessId: expect.any(String),
      source: 'jobico',
      totalFetched: 3,
      validCount: 1,
      createdCount: 1,
      updatedCount: 0,
      skippedInvalid: 2,
      importedAt,
    });
    expect(summary.businessProcessId).not.toBe('no-context');
    expect(eventBus.emitIngestionCompleted).toHaveBeenCalledWith({
      source: 'jobico',
      createdCount: 1,
      updatedCount: 0,
    });
  });

  it('fills missing source in existing process context and uses source.feedUrl for non-jobico sources', async () => {
    const { service, dictionaryService, jobicoAdapter, processContext } = setup();
    vi.mocked(dictionaryService.resolveSource).mockResolvedValue({
      id: 2,
      name: 'dou',
      feedUrl: 'https://dou.example.com/feed.xml',
    });

    const summary = await processContext.run(
      { businessProcessId: 'bp-123', initiator: 'scheduler', processName: 'scheduled-import' },
      () => service.importFromSource('dou'),
    );

    expect(summary.businessProcessId).toBe('bp-123');
    expect(summary.source).toBe('dou');
    expect(jobicoAdapter.fetchRawFeed).toHaveBeenCalledWith('https://dou.example.com/feed.xml');
  });

  it('reuses existing process context when source is already set and skips event when emitCompletionEvent is false', async () => {
    const { service, processContext, eventBus } = setup();
    const runSpy = vi.spyOn(processContext, 'run');

    const summary = await processContext.run(
      {
        businessProcessId: 'bp-existing',
        initiator: 'user',
        processName: 'manual-import',
        source: 'jobico',
      },
      () => service.importFromSource('jobico', { emitCompletionEvent: false }),
    );

    expect(runSpy).toHaveBeenCalledTimes(1); // Only the outer test wrapper, not inside importFromSource
    expect(summary.businessProcessId).toBe('bp-existing');
    expect(eventBus.emitIngestionCompleted).not.toHaveBeenCalled();
  });

  it('propagates errors from dependencies and does not emit completion event on failure', async () => {
    const { service, dictionaryService, jobicoAdapter, eventBus } = setup();

    vi.mocked(dictionaryService.resolveSource).mockRejectedValueOnce(
      new ValidationAppError('Unknown vacancy source "bad".'),
    );
    await expect(service.importFromSource('bad')).rejects.toThrow(ValidationAppError);
    expect(eventBus.emitIngestionCompleted).not.toHaveBeenCalled();

    vi.mocked(jobicoAdapter.fetchRawFeed).mockRejectedValueOnce(
      new SourceUnavailableError('Feed down'),
    );
    await expect(service.importFromSource('jobico')).rejects.toThrow(SourceUnavailableError);
    expect(eventBus.emitIngestionCompleted).not.toHaveBeenCalled();
  });
});
