export const ANALYTICS_REPOSITORY = Symbol('ANALYTICS_REPOSITORY');

export interface ActiveVacancyAnalyticsRow {
  id: number;
  professionName: string;
  experienceName: string;
  locationFormatCode: string | null;
  englishLevel: string | null;
  minSalary: number | null;
  maxSalary: number | null;
  currencyCode: string | null;
}

export interface CreateAnalyticsMetricInput {
  metricType: string;
  featureType: string;
  featureName: string;
  featureValue: number;
}

export interface CreateAnalyticsSnapshotInput {
  calculatedAt: Date;
  periodStart: Date;
  periodEnd: Date;
  metrics: CreateAnalyticsMetricInput[];
}

export interface AnalyticsMetricRecord {
  id: number;
  snapshotId: number;
  metricType: string;
  featureType: string;
  featureName: string;
  featureValue: number;
}

export interface AnalyticsSnapshotWithMetrics {
  id: number;
  calculatedAt: Date;
  periodStart: Date;
  periodEnd: Date;
  metrics: AnalyticsMetricRecord[];
}

export interface AnalyticsRepository {
  getActiveVacanciesForAnalytics(sinceDate: Date): Promise<ActiveVacancyAnalyticsRow[]>;
  saveSnapshot(input: CreateAnalyticsSnapshotInput): Promise<AnalyticsSnapshotWithMetrics>;
  getLatestSnapshot(): Promise<AnalyticsSnapshotWithMetrics | null>;
}
