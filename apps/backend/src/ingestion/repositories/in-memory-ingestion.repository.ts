import { Inject, Injectable } from '@nestjs/common';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { InMemoryDatabaseService } from '../../prisma/in-memory-database.service';
import {
  IngestionDictionaries,
  IngestionRepository,
  NormalizedVacancyRecord,
  PersistImportBatchResult,
  SourceRecord,
} from './ingestion.repository.interface';

@Injectable()
export class InMemoryIngestionRepository implements IngestionRepository {
  constructor(
    @Inject(InMemoryDatabaseService) private readonly db: InMemoryDatabaseService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  async getDictionaries(): Promise<IngestionDictionaries> {
    this.logger.debug('Loading dictionaries from InMemoryDatabase', 'InMemoryIngestionRepository');
    return {
      sources: [...this.db.sources],
      professions: [...this.db.professions],
      experiences: [...this.db.experiences],
      currencies: [...this.db.currencies],
      employmentTypes: [...this.db.employmentTypes],
      locationFormats: [...this.db.locationFormats],
      requirements: [...this.db.requirements],
      requirementAliases: [...this.db.requirementAliases],
    };
  }

  async findSourceByName(name: string): Promise<SourceRecord | null> {
    const normalized = name.trim().toLowerCase();
    return this.db.sources.find((s) => s.name.toLowerCase() === normalized) ?? null;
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

    const existingMap = new Map<string, number>();
    for (const record of this.db.vacancySourceRecords) {
      if (record.sourceId === sourceId) {
        existingMap.set(record.externalId, record.id);
      }
    }

    let updatedCount = 0;
    const newItems: NormalizedVacancyRecord[] = [];
    const existingIdsToUpdate = new Set<string>();

    for (const item of uniqueItems) {
      if (existingMap.has(item.externalId)) {
        existingIdsToUpdate.add(item.externalId);
      } else {
        newItems.push(item);
      }
    }

    // Phase 1: Update lastSeenAt for existing records, insert new VacancySourceRecords with vacancyId = null
    for (const record of this.db.vacancySourceRecords) {
      if (record.sourceId === sourceId && existingIdsToUpdate.has(record.externalId)) {
        record.lastSeenAt = batchCreatedAt;
        updatedCount += 1;
      }
    }

    for (const item of newItems) {
      this.db.vacancySourceRecords.push({
        id: this.db.nextId('vacancySourceRecord'),
        vacancyId: null,
        sourceId,
        externalId: item.externalId,
        sourceUrl: item.sourceUrl,
        sourceTitle: item.sourceTitle,
        sourceDescription: item.sourceDescription,
        createdAt: batchCreatedAt,
        publishedAt: item.publishedAt,
        lastSeenAt: batchCreatedAt,
      });
    }

    // Phase 2: Find newly inserted records by batch createdAt and create vacancies + requirements + link
    const newRecords = this.db.vacancySourceRecords.filter(
      (r) =>
        r.sourceId === sourceId &&
        r.createdAt.getTime() === batchCreatedAt.getTime() &&
        r.vacancyId === null,
    );

    const companyIdByName = new Map<string, number>();
    for (const c of this.db.companies) {
      companyIdByName.set(c.name.toLowerCase(), c.id);
    }

    let createdCount = 0;
    for (const record of newRecords) {
      const item = dedupedByExternalId.get(record.externalId);
      if (!item) {
        continue;
      }

      const companyKey = item.companyName.toLowerCase();
      let companyId = companyIdByName.get(companyKey);
      if (!companyId) {
        companyId = this.db.nextId('company');
        this.db.companies.push({ id: companyId, name: item.companyName });
        companyIdByName.set(companyKey, companyId);
      }

      const vacancyId = this.db.nextId('vacancy');
      this.db.vacancies.push({
        id: vacancyId,
        companyId,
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
      });

      record.vacancyId = vacancyId;

      for (const requirementId of item.requirementIds) {
        this.db.vacancyRequirements.push({ vacancyId, requirementId });
      }
      createdCount += 1;
    }

    this.logger.info('InMemoryIngestionRepository', 'Persisted ingestion batch in memory', {
      sourceId,
      createdCount,
      updatedCount,
    });

    return { createdCount, updatedCount, batchCreatedAt };
  }
}
