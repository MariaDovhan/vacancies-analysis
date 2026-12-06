import { Inject, Injectable, Optional } from '@nestjs/common';
import { AppLoggerService } from '../common/logger/app-logger.service';
import {
  ActiveVacancyAnalyticsRow,
  ANALYTICS_REPOSITORY,
  AnalyticsMetricRecord,
  AnalyticsRepository,
  AnalyticsSnapshotWithMetrics,
  CreateAnalyticsMetricInput,
} from './repositories/analytics.repository.interface';

export const ANALYTICS_RETRY_DELAYS_MS = Symbol('ANALYTICS_RETRY_DELAYS_MS');

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const DEFAULT_RETRY_DELAYS_MS = [500, 1000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function round2(value: number): number {
  return Number(value.toFixed(2));
}

function calculateAverage(values: number[]): number {
  if (values.length === 0) return 0;
  const sum = values.reduce((acc, v) => acc + v, 0);
  return round2(sum / values.length);
}

function calculateMedian(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  if (sorted.length % 2 === 1) {
    return round2(sorted[mid]);
  }
  return round2((sorted[mid - 1] + sorted[mid]) / 2);
}

function extractSalaryMidpoint(row: ActiveVacancyAnalyticsRow): number | null {
  if (!row.currencyCode) {
    return null;
  }
  if (row.minSalary !== null && row.maxSalary !== null) {
    return (row.minSalary + row.maxSalary) / 2;
  }
  if (row.minSalary !== null) {
    return row.minSalary;
  }
  if (row.maxSalary !== null) {
    return row.maxSalary;
  }
  return null;
}

export interface AnalyticsSummaryResponse {
  snapshot: {
    id: number;
    calculatedAt: Date;
    periodStart: Date;
    periodEnd: Date;
  } | null;
  message?: string;
  totalVacancies: number;
  byProfession: Array<{ profession: string; count: number }>;
  byProfessionExperience: Array<{ group: string; count: number }>;
  salaryByProfession: Array<{
    group: string;
    averageSalary: number;
    medianSalary: number;
    salaryVacancyCount: number;
    totalVacancyCount: number;
  }>;
  salaryByProfessionExperience: Array<{
    group: string;
    averageSalary: number;
    medianSalary: number;
    salaryVacancyCount: number;
    totalVacancyCount: number;
  }>;
  locationFormatDistribution: Array<{ locationFormat: string; count: number }>;
  englishLevelDistribution: Array<{ englishLevel: string; count: number }>;
  metrics: AnalyticsMetricRecord[];
}

@Injectable()
export class AnalyticsService {
  private readonly retryDelaysMs: number[];

  constructor(
    @Inject(ANALYTICS_REPOSITORY) private readonly repository: AnalyticsRepository,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
    @Optional() @Inject(ANALYTICS_RETRY_DELAYS_MS) retryDelaysMs?: number[],
  ) {
    this.retryDelaysMs = retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  }

  async recalculateAnalytics(): Promise<AnalyticsSnapshotWithMetrics> {
    return this.withRetry(async () => {
      const calculatedAt = new Date();
      const periodStart = new Date(calculatedAt.getTime() - THIRTY_DAYS_MS);
      const periodEnd = calculatedAt;

      this.logger.info('AnalyticsService', 'Starting general market analytics recalculation', {
        periodStart: periodStart.toISOString(),
        periodEnd: periodEnd.toISOString(),
      });

      const rows = await this.repository.getActiveVacanciesForAnalytics(periodStart);
      const metrics: CreateAnalyticsMetricInput[] = [];

      metrics.push({
        metricType: 'summary',
        featureType: 'total',
        featureName: 'vacancies',
        featureValue: rows.length,
      });

      const profCounts = new Map<string, number>();
      const profExpCounts = new Map<string, number>();
      const locationCounts = new Map<string, number>();
      const englishCounts = new Map<string, number>();

      const profSalaryByCurrency = new Map<string, { profession: string; values: number[] }>();
      const profExpSalaryByCurrency = new Map<string, { groupKey: string; values: number[] }>();

      for (const row of rows) {
        profCounts.set(row.professionName, (profCounts.get(row.professionName) ?? 0) + 1);

        const profExpKey = `${row.professionName} | ${row.experienceName}`;
        profExpCounts.set(profExpKey, (profExpCounts.get(profExpKey) ?? 0) + 1);

        const locKey = row.locationFormatCode ?? 'unknown';
        locationCounts.set(locKey, (locationCounts.get(locKey) ?? 0) + 1);

        const engKey = row.englishLevel ?? 'unknown';
        englishCounts.set(engKey, (englishCounts.get(engKey) ?? 0) + 1);

        const salaryMid = extractSalaryMidpoint(row);
        if (salaryMid !== null && row.currencyCode) {
          const profCurrKey = `${row.professionName} (${row.currencyCode})`;
          const profEntry = profSalaryByCurrency.get(profCurrKey) ?? {
            profession: row.professionName,
            values: [],
          };
          profEntry.values.push(salaryMid);
          profSalaryByCurrency.set(profCurrKey, profEntry);

          const profExpCurrKey = `${profExpKey} (${row.currencyCode})`;
          const profExpEntry = profExpSalaryByCurrency.get(profExpCurrKey) ?? {
            groupKey: profExpKey,
            values: [],
          };
          profExpEntry.values.push(salaryMid);
          profExpSalaryByCurrency.set(profExpCurrKey, profExpEntry);
        }
      }

      for (const [profession, count] of profCounts.entries()) {
        metrics.push({
          metricType: 'count_by_profession',
          featureType: 'profession',
          featureName: profession,
          featureValue: count,
        });
      }

      for (const [group, count] of profExpCounts.entries()) {
        metrics.push({
          metricType: 'count_by_profession_experience',
          featureType: 'profession_experience',
          featureName: group,
          featureValue: count,
        });
      }

      for (const [label, entry] of profSalaryByCurrency.entries()) {
        const totalInGroup = profCounts.get(entry.profession) ?? 0;
        metrics.push(
          {
            metricType: 'avg_salary_by_profession',
            featureType: 'profession_currency',
            featureName: label,
            featureValue: calculateAverage(entry.values),
          },
          {
            metricType: 'median_salary_by_profession',
            featureType: 'profession_currency',
            featureName: label,
            featureValue: calculateMedian(entry.values),
          },
          {
            metricType: 'salary_vacancy_count_by_profession',
            featureType: 'profession_currency',
            featureName: label,
            featureValue: entry.values.length,
          },
          {
            metricType: 'total_vacancy_count_by_profession',
            featureType: 'profession_currency',
            featureName: label,
            featureValue: totalInGroup,
          },
        );
      }

      for (const [label, entry] of profExpSalaryByCurrency.entries()) {
        const totalInGroup = profExpCounts.get(entry.groupKey) ?? 0;
        metrics.push(
          {
            metricType: 'avg_salary_by_profession_experience',
            featureType: 'profession_experience_currency',
            featureName: label,
            featureValue: calculateAverage(entry.values),
          },
          {
            metricType: 'median_salary_by_profession_experience',
            featureType: 'profession_experience_currency',
            featureName: label,
            featureValue: calculateMedian(entry.values),
          },
          {
            metricType: 'salary_vacancy_count_by_profession_experience',
            featureType: 'profession_experience_currency',
            featureName: label,
            featureValue: entry.values.length,
          },
          {
            metricType: 'total_vacancy_count_by_profession_experience',
            featureType: 'profession_experience_currency',
            featureName: label,
            featureValue: totalInGroup,
          },
        );
      }

      for (const [loc, count] of locationCounts.entries()) {
        metrics.push({
          metricType: 'distribution_by_location_format',
          featureType: 'location_format',
          featureName: loc,
          featureValue: count,
        });
      }

      for (const [eng, count] of englishCounts.entries()) {
        metrics.push({
          metricType: 'distribution_by_english_level',
          featureType: 'english_level',
          featureName: eng,
          featureValue: count,
        });
      }

      const snapshot = await this.repository.saveSnapshot({
        calculatedAt,
        periodStart,
        periodEnd,
        metrics,
      });

      this.logger.info('AnalyticsService', 'Completed analytics snapshot calculation', {
        snapshotId: snapshot.id,
        totalVacancies: rows.length,
        metricCount: snapshot.metrics.length,
      });

      return snapshot;
    });
  }

  async getLatestAnalytics(): Promise<AnalyticsSummaryResponse> {
    this.logger.info('AnalyticsService', 'Fetching latest analytics snapshot');
    const snapshot = await this.repository.getLatestSnapshot();

    if (!snapshot) {
      return {
        snapshot: null,
        message: 'Загальну статистику ще не розраховано.',
        totalVacancies: 0,
        byProfession: [],
        byProfessionExperience: [],
        salaryByProfession: [],
        salaryByProfessionExperience: [],
        locationFormatDistribution: [],
        englishLevelDistribution: [],
        metrics: [],
      };
    }

    const totalMetric = snapshot.metrics.find(
      (m) => m.metricType === 'summary' && m.featureType === 'total',
    );

    const byProfession = snapshot.metrics
      .filter((m) => m.metricType === 'count_by_profession')
      .map((m) => ({ profession: m.featureName, count: m.featureValue }))
      .sort((a, b) => b.count - a.count);

    const byProfessionExperience = snapshot.metrics
      .filter((m) => m.metricType === 'count_by_profession_experience')
      .map((m) => ({ group: m.featureName, count: m.featureValue }))
      .sort((a, b) => b.count - a.count);

    const locationFormatDistribution = snapshot.metrics
      .filter((m) => m.metricType === 'distribution_by_location_format')
      .map((m) => ({ locationFormat: m.featureName, count: m.featureValue }))
      .sort((a, b) => b.count - a.count);

    const englishLevelDistribution = snapshot.metrics
      .filter((m) => m.metricType === 'distribution_by_english_level')
      .map((m) => ({ englishLevel: m.featureName, count: m.featureValue }))
      .sort((a, b) => b.count - a.count);

    const salaryByProfession = this.groupSalaryMetrics(snapshot.metrics, 'by_profession');
    const salaryByProfessionExperience = this.groupSalaryMetrics(
      snapshot.metrics,
      'by_profession_experience',
    );

    return {
      snapshot: {
        id: snapshot.id,
        calculatedAt: snapshot.calculatedAt,
        periodStart: snapshot.periodStart,
        periodEnd: snapshot.periodEnd,
      },
      totalVacancies: totalMetric?.featureValue ?? 0,
      byProfession,
      byProfessionExperience,
      salaryByProfession,
      salaryByProfessionExperience,
      locationFormatDistribution,
      englishLevelDistribution,
      metrics: snapshot.metrics,
    };
  }

  private groupSalaryMetrics(
    metrics: AnalyticsMetricRecord[],
    suffix: 'by_profession' | 'by_profession_experience',
  ): Array<{
    group: string;
    averageSalary: number;
    medianSalary: number;
    salaryVacancyCount: number;
    totalVacancyCount: number;
  }> {
    const map = new Map<
      string,
      {
        group: string;
        averageSalary: number;
        medianSalary: number;
        salaryVacancyCount: number;
        totalVacancyCount: number;
      }
    >();

    for (const m of metrics) {
      const ensure = () => {
        const entry = map.get(m.featureName) ?? {
          group: m.featureName,
          averageSalary: 0,
          medianSalary: 0,
          salaryVacancyCount: 0,
          totalVacancyCount: 0,
        };
        map.set(m.featureName, entry);
        return entry;
      };

      if (m.metricType === `avg_salary_${suffix}`) {
        ensure().averageSalary = m.featureValue;
      } else if (m.metricType === `median_salary_${suffix}`) {
        ensure().medianSalary = m.featureValue;
      } else if (m.metricType === `salary_vacancy_count_${suffix}`) {
        ensure().salaryVacancyCount = m.featureValue;
      } else if (m.metricType === `total_vacancy_count_${suffix}`) {
        ensure().totalVacancyCount = m.featureValue;
      }
    }

    return Array.from(map.values()).sort((a, b) => b.salaryVacancyCount - a.salaryVacancyCount);
  }

  private async withRetry<T>(operation: () => Promise<T>): Promise<T> {
    let attempt = 0;
    while (true) {
      try {
        return await operation();
      } catch (error) {
        if (attempt >= this.retryDelaysMs.length) {
          throw error;
        }
        const delayMs = this.retryDelaysMs[attempt];
        attempt += 1;
        this.logger.warnWithComponent(
          'AnalyticsService',
          'Analytics recalculation failed, retrying',
          {
            attempt,
            delayMs,
            error: error instanceof Error ? error.message : String(error),
          },
        );
        await sleep(delayMs);
      }
    }
  }
}
