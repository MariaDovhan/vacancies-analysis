import { FeedFetcherPort, IngestionRepositoryPort, LoggerPort } from './ports';
import { IngestionImportSummary } from './types';

export interface IngestionOrchestratorDeps<TRawItem = unknown> {
  feedFetcher: FeedFetcherPort<TRawItem>;
  repository: IngestionRepositoryPort<TRawItem>;
  logger: LoggerPort;
}

export class IngestionOrchestrator<TRawItem = unknown> {
  constructor(private readonly deps: IngestionOrchestratorDeps<TRawItem>) {}

  async runImport(
    sourceName: string,
    businessProcessId: string,
    feedUrlOverride?: string,
  ): Promise<IngestionImportSummary> {
    this.deps.logger.info('IngestionOrchestrator', 'Starting vacancy import process', {
      source: sourceName,
      businessProcessId,
    });

    const source = await this.deps.repository.resolveSource(sourceName);
    const feedUrl = feedUrlOverride ?? source.feedUrl;

    const rawItems = await this.deps.feedFetcher.fetchAndParseFeed(feedUrl);
    const persisted = await this.deps.repository.normalizeAndPersist(source.id, rawItems);

    return {
      businessProcessId,
      source: source.name,
      totalFetched: persisted.totalParsed ?? rawItems.length,
      validCount: persisted.validCount,
      createdCount: persisted.createdCount,
      updatedCount: persisted.updatedCount,
      skippedInvalid: persisted.skippedInvalid,
      importedAt: persisted.importedAt ?? new Date(),
    };
  }
}
