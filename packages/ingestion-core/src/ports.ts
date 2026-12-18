export interface DictionaryLookup {
  professionsByName: Map<string, number>;
  experiencesByName: Map<string, number>;
  currenciesByCode: Map<string, number>;
  employmentTypesByCode: Map<string, number>;
  locationFormatsByCode: Map<string, number>;
  requirementsByAlias?: Map<string, number>;
}

export interface NormalizedVacancyRecord {
  externalId: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceDescription: string;
  companyName: string;
  title: string;
  description: string;
  professionId: number;
  experienceId: number;
  employmentTypeId: number | null;
  locationFormatId: number | null;
  englishLevel: string | null;
  country: string | null;
  city: string | null;
  minSalary: number | null;
  maxSalary: number | null;
  currencyId: number | null;
  requirementIds: number[];
  publishedAt: Date;
}

export interface SourceDescriptor {
  id: number;
  name: string;
  feedUrl: string;
}

export interface PersistBatchResult {
  createdCount: number;
  updatedCount: number;
  importedAt?: Date;
}

export interface FeedFetcherPort {
  fetchRawFeed(feedUrl: string): Promise<string>;
}

export interface IngestionRepositoryPort {
  resolveSource(sourceName: string): Promise<SourceDescriptor>;
  getDictionaryLookup(): Promise<DictionaryLookup>;
  persistBatch(sourceId: number, items: NormalizedVacancyRecord[]): Promise<PersistBatchResult>;
}

export interface LoggerPort {
  info(component: string, message: string, meta?: Record<string, unknown>): void;
}
