import { Inject, Injectable } from '@nestjs/common';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ActiveVacancyAnalyticsRow,
  AnalyticsRepository,
  AnalyticsSnapshotWithMetrics,
  CreateAnalyticsSnapshotInput,
} from './analytics.repository.interface';

@Injectable()
export class PrismaAnalyticsRepository implements AnalyticsRepository {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  async getActiveVacanciesForAnalytics(sinceDate: Date): Promise<ActiveVacancyAnalyticsRow[]> {
    const vacancies = await this.prisma.client.vacancy.findMany({
      where: {
        sourceRecords: {
          some: { lastSeenAt: { gte: sinceDate } },
        },
      },
      select: {
        id: true,
        englishLevel: true,
        minSalary: true,
        maxSalary: true,
        profession: { select: { name: true } },
        experience: { select: { name: true } },
        locationFormat: { select: { code: true } },
        currency: { select: { code: true } },
      },
    });

    return vacancies.map((v) => ({
      id: v.id,
      professionName: v.profession.name,
      experienceName: v.experience.name,
      locationFormatCode: v.locationFormat?.code ?? null,
      englishLevel: v.englishLevel,
      minSalary: v.minSalary,
      maxSalary: v.maxSalary,
      currencyCode: v.currency?.code ?? null,
    }));
  }

  async saveSnapshot(input: CreateAnalyticsSnapshotInput): Promise<AnalyticsSnapshotWithMetrics> {
    const snapshot = await this.prisma.transaction(async (tx) => {
      const created = await tx.analyticsSnapshot.create({
        data: {
          calculatedAt: input.calculatedAt,
          periodStart: input.periodStart,
          periodEnd: input.periodEnd,
        },
      });

      if (input.metrics.length > 0) {
        await tx.analyticsMetric.createMany({
          data: input.metrics.map((m) => ({
            snapshotId: created.id,
            metricType: m.metricType,
            featureType: m.featureType,
            featureName: m.featureName,
            featureValue: m.featureValue,
          })),
        });
      }

      return tx.analyticsSnapshot.findUniqueOrThrow({
        where: { id: created.id },
        include: { metrics: { orderBy: { id: 'asc' } } },
      });
    });

    this.logger.info('PrismaAnalyticsRepository', 'Saved analytics snapshot in PostgreSQL', {
      snapshotId: snapshot.id,
      metricCount: snapshot.metrics.length,
    });

    return snapshot;
  }

  async getLatestSnapshot(): Promise<AnalyticsSnapshotWithMetrics | null> {
    return this.prisma.client.analyticsSnapshot.findFirst({
      orderBy: [{ calculatedAt: 'desc' }, { id: 'desc' }],
      include: { metrics: { orderBy: { id: 'asc' } } },
    });
  }
}
