export const INGESTION_REPOSITORY = Symbol('INGESTION_REPOSITORY');

export interface SourceRecord {
  id: number;
  name: string;
  feedUrl: string;
  format: string;
}

export interface IngestionDictionaries {
  sources: SourceRecord[];
  professions: Array<{ id: number; name: string }>;
  experiences: Array<{ id: number; name: string }>;
  currencies: Array<{ id: number; code: string }>;
  employmentTypes: Array<{ id: number; code: string }>;
  locationFormats: Array<{ id: number; code: string }>;
  requirements: Array<{ id: number; name: string; category: string }>;
  requirementAliases: Array<{ id: number; requirementId: number; alias: string }>;
}

export interface NormalizedVacancyRecord {
  externalId: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceDescription: string;
  publishedAt: Date;
  companyName: string;
  professionId: number;
  experienceId: number;
  title: string;
  description: string;
  employmentTypeId: number | null;
  locationFormatId: number | null;
  englishLevel: string | null;
  country: string | null;
  city: string | null;
  minSalary: number | null;
  maxSalary: number | null;
  currencyId: number | null;
  requirementIds: number[];
}

export interface PersistImportBatchResult {
  createdCount: number;
  updatedCount: number;
  batchCreatedAt: Date;
}

export interface IngestionRepository {
  getDictionaries(): Promise<IngestionDictionaries>;
  findSourceByName(name: string): Promise<SourceRecord | null>;
  persistImportBatch(
    sourceId: number,
    items: NormalizedVacancyRecord[],
  ): Promise<PersistImportBatchResult>;
}
