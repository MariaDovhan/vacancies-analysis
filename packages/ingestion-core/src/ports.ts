export interface FeedFetcherPort<TRawItem = unknown> {
  fetchAndParseFeed(feedUrl: string): Promise<TRawItem[]>;
}

export interface IngestionRepositoryPort<TRawItem = unknown, TNormalized = unknown> {
  resolveSource(sourceName: string): Promise<{ id: number; name: string; feedUrl: string }>;
  normalizeAndPersist(
    sourceId: number,
    rawItems: TRawItem[],
  ): Promise<{
    totalParsed?: number;
    validCount: number;
    skippedInvalid: number;
    createdCount: number;
    updatedCount: number;
    importedAt?: Date;
    normalized?: TNormalized;
  }>;
}

export interface LoggerPort {
  info(component: string, message: string, meta?: Record<string, unknown>): void;
}
