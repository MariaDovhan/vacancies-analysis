import { Inject, Injectable } from '@nestjs/common';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { InMemoryDatabaseService } from '../../prisma/in-memory-database.service';
import {
  ActiveVacancyAnalyticsRow,
  AnalyticsMetricRecord,
  AnalyticsRepository,
  AnalyticsSnapshotWithMetrics,
  CreateAnalyticsSnapshotInput,
} from './analytics.repository.interface';

@Injectable()
export class InMemoryAnalyticsRepository implements AnalyticsRepository {
  constructor(
    @Inject(InMemoryDatabaseService) private readonly db: InMemoryDatabaseService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  async getActiveVacanciesForAnalytics(sinceDate: Date): Promise<ActiveVacancyAnalyticsRow[]> {
    const activeVacancyIds = new Set<number>();
    for (const sr of this.db.vacancySourceRecords) {
      if (sr.vacancyId !== null && sr.lastSeenAt >= sinceDate) {
        activeVacancyIds.add(sr.vacancyId);
      }
    }

    const profMap = new Map(this.db.professions.map((p) => [p.id, p.name]));
    const expMap = new Map(this.db.experiences.map((e) => [e.id, e.name]));
    const locMap = new Map(this.db.locationFormats.map((l) => [l.id, l.code]));
    const curMap = new Map(this.db.currencies.map((c) => [c.id, c.code]));

    const rows: ActiveVacancyAnalyticsRow[] = [];
    for (const v of this.db.vacancies) {
      if (!activeVacancyIds.has(v.id)) {
        continue;
      }
      rows.push({
        id: v.id,
        professionName: profMap.get(v.professionId) ?? 'Unknown',
        experienceName: expMap.get(v.experienceId) ?? 'Unknown',
        locationFormatCode: v.locationFormatId ? (locMap.get(v.locationFormatId) ?? null) : null,
        englishLevel: v.englishLevel,
        minSalary: v.minSalary,
        maxSalary: v.maxSalary,
        currencyCode: v.currencyId ? (curMap.get(v.currencyId) ?? null) : null,
      });
    }

    return rows;
  }

  async saveSnapshot(input: CreateAnalyticsSnapshotInput): Promise<AnalyticsSnapshotWithMetrics> {
    const snapshotId = this.db.nextId('analyticsSnapshot');
    const snapshot = {
      id: snapshotId,
      calculatedAt: input.calculatedAt,
      periodStart: input.periodStart,
      periodEnd: input.periodEnd,
    };
    this.db.analyticsSnapshots.push(snapshot);

    const metrics: AnalyticsMetricRecord[] = [];
    for (const m of input.metrics) {
      const record: AnalyticsMetricRecord = {
        id: this.db.nextId('analyticsMetric'),
        snapshotId,
        metricType: m.metricType,
        featureType: m.featureType,
        featureName: m.featureName,
        featureValue: m.featureValue,
      };
      this.db.analyticsMetrics.push(record);
      metrics.push(record);
    }

    this.logger.info('InMemoryAnalyticsRepository', 'Saved analytics snapshot in memory', {
      snapshotId,
      metricCount: metrics.length,
    });

    return { ...snapshot, metrics };
  }

  async getLatestSnapshot(): Promise<AnalyticsSnapshotWithMetrics | null> {
    const sorted = [...this.db.analyticsSnapshots].sort(
      (a, b) => b.calculatedAt.getTime() - a.calculatedAt.getTime() || b.id - a.id,
    );
    const latest = sorted[0];
    if (!latest) {
      return null;
    }

    const metrics = this.db.analyticsMetrics.filter((m) => m.snapshotId === latest.id);
    return { ...latest, metrics };
  }
}
