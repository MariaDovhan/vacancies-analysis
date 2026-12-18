import { parseJobicoXml } from './jobico-xml-parser';
import { FeedFetcherPort, IngestionRepositoryPort, LoggerPort } from './ports';
import { IngestionImportSummary } from './types';
import { normalizeVacancyBatch } from './vacancy-normalizer';

export interface IngestionOrchestratorDeps {
  feedFetcher: FeedFetcherPort;
  repository: IngestionRepositoryPort;
  logger: LoggerPort;
}

export class IngestionOrchestrator {
  constructor(private readonly deps: IngestionOrchestratorDeps) {}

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

    const rawXml = await this.deps.feedFetcher.fetchRawFeed(feedUrl);
    const rawItems = parseJobicoXml(rawXml);
    const lookup = await this.deps.repository.getDictionaryLookup();
    const normalized = normalizeVacancyBatch(rawItems, lookup);

    const persisted = await this.deps.repository.persistBatch(source.id, normalized.validVacancies);

    return {
      businessProcessId,
      source: source.name,
      totalFetched: normalized.totalParsed,
      validCount: normalized.validVacancies.length,
      createdCount: persisted.createdCount,
      updatedCount: persisted.updatedCount,
      skippedInvalid: normalized.skippedInvalid,
      importedAt: persisted.importedAt ?? new Date(),
    };
  }
}
