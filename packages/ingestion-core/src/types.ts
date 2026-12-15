export interface IngestionImportSummary {
  businessProcessId: string;
  source: string;
  totalFetched: number;
  validCount: number;
  createdCount: number;
  updatedCount: number;
  skippedInvalid: number;
  importedAt: Date;
}

export interface IngestionBatchStats {
  totalParsed: number;
  validCount: number;
  skippedInvalid: number;
  createdCount: number;
  updatedCount: number;
}
