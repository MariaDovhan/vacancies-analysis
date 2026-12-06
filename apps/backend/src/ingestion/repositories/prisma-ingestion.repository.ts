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

interface CreatedVacancyMappingRow {
  sourceRecordId: number;
  externalId: string;
  vacancyId: number;
}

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

      // Phase 2: Query newly created source records by batch createdAt and link new vacancies by stable key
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

      if (recordsWithItems.length === 0) {
        return { createdCount: 0, updatedCount, batchCreatedAt };
      }

      const srIds = recordsWithItems.map((p) => p.sr.id);
      const externalIds = recordsWithItems.map((p) => p.sr.externalId);
      const companyIds = recordsWithItems.map((p) => companyIdByName.get(p.item.companyName)!);
      const professionIds = recordsWithItems.map((p) => p.item.professionId);
      const experienceIds = recordsWithItems.map((p) => p.item.experienceId);
      const titles = recordsWithItems.map((p) => p.item.title);
      const descriptions = recordsWithItems.map((p) => p.item.description);
      const employmentTypeIds = recordsWithItems.map((p) => p.item.employmentTypeId);
      const locationFormatIds = recordsWithItems.map((p) => p.item.locationFormatId);
      const englishLevels = recordsWithItems.map((p) => p.item.englishLevel);
      const countries = recordsWithItems.map((p) => p.item.country);
      const cities = recordsWithItems.map((p) => p.item.city);
      const minSalaries = recordsWithItems.map((p) => p.item.minSalary);
      const maxSalaries = recordsWithItems.map((p) => p.item.maxSalary);
      const currencyIds = recordsWithItems.map((p) => p.item.currencyId);

      // Correlate each VacancySourceRecord.id <-> Vacancy.id via explicit sequence key in a single atomic CTE
      const createdMappings = await tx.$queryRaw<CreatedVacancyMappingRow[]>`
        WITH prepared AS (
          SELECT
            rows."sourceRecordId",
            rows."externalId",
            nextval(pg_get_serial_sequence('"Vacancy"', 'id'))::int AS "vacancyId",
            rows."companyId",
            rows."professionId",
            rows."experienceId",
            rows."title",
            rows."description",
            rows."employmentTypeId",
            rows."locationFormatId",
            rows."englishLevel",
            rows."country",
            rows."city",
            rows."minSalary",
            rows."maxSalary",
            rows."currencyId"
          FROM unnest(
            ${srIds}::int[],
            ${externalIds}::text[],
            ${companyIds}::int[],
            ${professionIds}::int[],
            ${experienceIds}::int[],
            ${titles}::text[],
            ${descriptions}::text[],
            ${employmentTypeIds}::int[],
            ${locationFormatIds}::int[],
            ${englishLevels}::text[],
            ${countries}::text[],
            ${cities}::text[],
            ${minSalaries}::double precision[],
            ${maxSalaries}::double precision[],
            ${currencyIds}::int[]
          ) AS rows(
            "sourceRecordId",
            "externalId",
            "companyId",
            "professionId",
            "experienceId",
            "title",
            "description",
            "employmentTypeId",
            "locationFormatId",
            "englishLevel",
            "country",
            "city",
            "minSalary",
            "maxSalary",
            "currencyId"
          )
        ),
        inserted_vacancies AS (
          INSERT INTO "Vacancy" (
            "id",
            "companyId",
            "professionId",
            "experienceId",
            "title",
            "description",
            "employmentTypeId",
            "locationFormatId",
            "englishLevel",
            "country",
            "city",
            "minSalary",
            "maxSalary",
            "currencyId",
            "createdAt"
          )
          SELECT
            p."vacancyId",
            p."companyId",
            p."professionId",
            p."experienceId",
            p."title",
            p."description",
            p."employmentTypeId",
            p."locationFormatId",
            p."englishLevel",
            p."country",
            p."city",
            p."minSalary",
            p."maxSalary",
            p."currencyId",
            ${batchCreatedAt}
          FROM prepared p
          RETURNING "id"
        ),
        linked_source_records AS (
          UPDATE "VacancySourceRecord" AS vsr
          SET "vacancyId" = p."vacancyId"
          FROM prepared p
          WHERE vsr."id" = p."sourceRecordId"
          RETURNING vsr."id"
        )
        SELECT p."sourceRecordId", p."externalId", p."vacancyId"
        FROM prepared p
      `;

      const vacancyIdByExternalId = new Map<string, number>(
        createdMappings.map((m) => [m.externalId, m.vacancyId]),
      );

      const vacancyRequirementsData: Array<{ vacancyId: number; requirementId: number }> = [];
      for (const { sr, item } of recordsWithItems) {
        const vacancyId = vacancyIdByExternalId.get(sr.externalId);
        if (!vacancyId) {
          continue;
        }
        for (const requirementId of item.requirementIds) {
          vacancyRequirementsData.push({ vacancyId, requirementId });
        }
      }

      if (vacancyRequirementsData.length > 0) {
        await tx.vacancyRequirement.createMany({
          data: vacancyRequirementsData,
          skipDuplicates: true,
        });
      }

      return {
        createdCount: createdMappings.length,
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
