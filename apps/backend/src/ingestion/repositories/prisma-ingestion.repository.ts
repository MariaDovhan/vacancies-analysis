import { Inject, Injectable } from '@nestjs/common';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  IngestionDictionaries,
  IngestionRepository,
  NormalizedVacancyRecord,
  PersistImportBatchResult,
  SourceRecord,
} from './ingestion.repository.interface';

@Injectable()
export class PrismaIngestionRepository implements IngestionRepository {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  async getDictionaries(): Promise<IngestionDictionaries> {
    this.logger.debug('Loading dictionaries from PostgreSQL', 'PrismaIngestionRepository');
    const [
      sources,
      professions,
      experiences,
      currencies,
      employmentTypes,
      locationFormats,
      requirements,
      requirementAliases,
    ] = await Promise.all([
      this.prisma.client.source.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.profession.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.experience.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.currency.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.employmentType.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.locationFormat.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.requirement.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.requirementAlias.findMany({ orderBy: { id: 'asc' } }),
    ]);

    return {
      sources,
      professions,
      experiences,
      currencies,
      employmentTypes,
      locationFormats,
      requirements,
      requirementAliases,
    };
  }

  async findSourceByName(name: string): Promise<SourceRecord | null> {
    const normalized = name.trim().toLowerCase();
    return this.prisma.client.source.findFirst({
      where: { name: { equals: normalized, mode: 'insensitive' } },
    });
  }

  async persistImportBatch(
    sourceId: number,
    items: NormalizedVacancyRecord[],
  ): Promise<PersistImportBatchResult> {
    const batchCreatedAt = new Date();
    if (items.length === 0) {
      return { createdCount: 0, updatedCount: 0, batchCreatedAt };
    }

    const dedupedByExternalId = new Map<string, NormalizedVacancyRecord>();
    for (const item of items) {
      if (!dedupedByExternalId.has(item.externalId)) {
        dedupedByExternalId.set(item.externalId, item);
      }
    }
    const uniqueItems = Array.from(dedupedByExternalId.values());
    const allExternalIds = uniqueItems.map((i) => i.externalId);

    const result = await this.prisma.transaction(async (tx) => {
      const existingRecords = await tx.vacancySourceRecord.findMany({
        where: { sourceId, externalId: { in: allExternalIds } },
        select: { externalId: true },
      });
      const existingSet = new Set(existingRecords.map((r) => r.externalId));

      const existingExternalIds: string[] = [];
      const newItems: NormalizedVacancyRecord[] = [];

      for (const item of uniqueItems) {
        if (existingSet.has(item.externalId)) {
          existingExternalIds.push(item.externalId);
        } else {
          newItems.push(item);
        }
      }

      let updatedCount = 0;
      if (existingExternalIds.length > 0) {
        const updateRes = await tx.vacancySourceRecord.updateMany({
          where: { sourceId, externalId: { in: existingExternalIds } },
          data: { lastSeenAt: batchCreatedAt },
        });
        updatedCount = updateRes.count;
      }

      if (newItems.length === 0) {
        return { createdCount: 0, updatedCount, batchCreatedAt };
      }

      // Phase 1: Insert all new source records with temporary vacancyId = null
      await tx.vacancySourceRecord.createMany({
        data: newItems.map((item) => ({
          vacancyId: null,
          sourceId,
          externalId: item.externalId,
          sourceUrl: item.sourceUrl,
          sourceTitle: item.sourceTitle,
          sourceDescription: item.sourceDescription,
          createdAt: batchCreatedAt,
          publishedAt: item.publishedAt,
          lastSeenAt: batchCreatedAt,
        })),
        skipDuplicates: true,
      });

      // Phase 2: Query newly created source records by exact batch createdAt and link new vacancies
      const insertedSourceRecords = await tx.vacancySourceRecord.findMany({
        where: { sourceId, createdAt: batchCreatedAt, vacancyId: null },
        select: { id: true, externalId: true },
        orderBy: { id: 'asc' },
      });

      if (insertedSourceRecords.length === 0) {
        return { createdCount: 0, updatedCount, batchCreatedAt };
      }

      const uniqueCompanyNames = Array.from(
        new Set(
          insertedSourceRecords
            .map((sr) => dedupedByExternalId.get(sr.externalId)?.companyName)
            .filter((name): name is string => Boolean(name)),
        ),
      );

      const existingCompanies = await tx.company.findMany({
        where: { name: { in: uniqueCompanyNames } },
      });
      const companyIdByName = new Map<string, number>(existingCompanies.map((c) => [c.name, c.id]));

      const missingCompanyNames = uniqueCompanyNames.filter((name) => !companyIdByName.has(name));
      if (missingCompanyNames.length > 0) {
        await tx.company.createMany({
          data: missingCompanyNames.map((name) => ({ name })),
          skipDuplicates: true,
        });
        const createdCompanies = await tx.company.findMany({
          where: { name: { in: missingCompanyNames } },
        });
        for (const c of createdCompanies) {
          companyIdByName.set(c.name, c.id);
        }
      }

      const recordsWithItems = insertedSourceRecords
        .map((sr) => ({ sr, item: dedupedByExternalId.get(sr.externalId) }))
        .filter(
          (
            pair,
          ): pair is { sr: { id: number; externalId: string }; item: NormalizedVacancyRecord } =>
            Boolean(pair.item && companyIdByName.has(pair.item.companyName)),
        );

      const createdVacancies = await tx.vacancy.createManyAndReturn({
        data: recordsWithItems.map(({ item }) => ({
          companyId: companyIdByName.get(item.companyName)!,
          professionId: item.professionId,
          experienceId: item.experienceId,
          title: item.title,
          description: item.description,
          employmentTypeId: item.employmentTypeId,
          locationFormatId: item.locationFormatId,
          englishLevel: item.englishLevel,
          country: item.country,
          city: item.city,
          minSalary: item.minSalary,
          maxSalary: item.maxSalary,
          currencyId: item.currencyId,
          createdAt: batchCreatedAt,
        })),
        select: { id: true },
      });

      const vacancyRequirementsData: Array<{ vacancyId: number; requirementId: number }> = [];
      const sourceRecordIds: number[] = [];
      const vacancyIds: number[] = [];

      recordsWithItems.forEach(({ sr, item }, index) => {
        const createdVacancy = createdVacancies[index];
        if (!createdVacancy) {
          return;
        }
        sourceRecordIds.push(sr.id);
        vacancyIds.push(createdVacancy.id);
        for (const requirementId of item.requirementIds) {
          vacancyRequirementsData.push({
            vacancyId: createdVacancy.id,
            requirementId,
          });
        }
      });

      if (vacancyRequirementsData.length > 0) {
        await tx.vacancyRequirement.createMany({
          data: vacancyRequirementsData,
          skipDuplicates: true,
        });
      }

      if (sourceRecordIds.length > 0) {
        await tx.$executeRaw`
          UPDATE "VacancySourceRecord" AS vsr
          SET "vacancyId" = mapping."vacancyId"
          FROM unnest(${sourceRecordIds}::int[], ${vacancyIds}::int[]) AS mapping("id", "vacancyId")
          WHERE vsr."id" = mapping."id"
        `;
      }

      return {
        createdCount: vacancyIds.length,
        updatedCount,
        batchCreatedAt,
      };
    });

    this.logger.info('PrismaIngestionRepository', 'Persisted ingestion batch in PostgreSQL', {
      sourceId,
      createdCount: result.createdCount,
      updatedCount: result.updatedCount,
    });

    return result;
  }
}
