import { Inject, Injectable } from '@nestjs/common';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { InMemoryDatabaseService } from '../../prisma/in-memory-database.service';
import {
  ActiveVacancyRequirementsItem,
  CreateMarketProfileInput,
  MarketDictionaries,
  MarketProfileWithRequirements,
  MarketRepository,
  MarketVacancyItem,
} from './market.repository.interface';

@Injectable()
export class InMemoryMarketRepository implements MarketRepository {
  constructor(
    @Inject(InMemoryDatabaseService) private readonly db: InMemoryDatabaseService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  async getDictionaries(): Promise<MarketDictionaries> {
    return {
      sources: [...this.db.sources],
      professions: [...this.db.professions],
      experiences: [...this.db.experiences],
      currencies: [...this.db.currencies],
      employmentTypes: [...this.db.employmentTypes],
      locationFormats: [...this.db.locationFormats],
      requirements: [...this.db.requirements],
    };
  }

  async findProfessionAndExperience(
    professionId: number,
    experienceId: number,
  ): Promise<{
    profession: { id: number; name: string } | null;
    experience: { id: number; name: string } | null;
  }> {
    return {
      profession: this.db.professions.find((p) => p.id === professionId) ?? null,
      experience: this.db.experiences.find((e) => e.id === experienceId) ?? null,
    };
  }

  async getActiveVacanciesWithRequirements(
    sinceDate: Date,
  ): Promise<ActiveVacancyRequirementsItem[]> {
    const activeVacancyIds = new Set<number>();
    for (const sr of this.db.vacancySourceRecords) {
      if (sr.vacancyId !== null && sr.lastSeenAt >= sinceDate) {
        activeVacancyIds.add(sr.vacancyId);
      }
    }

    const reqIdsByVacancy = new Map<number, number[]>();
    for (const vr of this.db.vacancyRequirements) {
      if (!activeVacancyIds.has(vr.vacancyId)) {
        continue;
      }
      const list = reqIdsByVacancy.get(vr.vacancyId) ?? [];
      list.push(vr.requirementId);
      reqIdsByVacancy.set(vr.vacancyId, list);
    }

    const result: ActiveVacancyRequirementsItem[] = [];
    for (const v of this.db.vacancies) {
      if (activeVacancyIds.has(v.id)) {
        result.push({
          vacancyId: v.id,
          professionId: v.professionId,
          experienceId: v.experienceId,
          requirementIds: reqIdsByVacancy.get(v.id) ?? [],
        });
      }
    }

    return result;
  }

  async saveProfiles(profiles: CreateMarketProfileInput[]): Promise<number> {
    if (profiles.length === 0) {
      return 0;
    }

    for (const profile of profiles) {
      const profileId = this.db.nextId('marketProfile');
      this.db.marketProfiles.push({
        id: profileId,
        professionId: profile.professionId,
        experienceId: profile.experienceId,
        vacancyCount: profile.vacancyCount,
        calculatedAt: profile.calculatedAt,
      });

      for (const req of profile.requirements) {
        this.db.marketProfileRequirements.push({
          marketProfileId: profileId,
          requirementId: req.requirementId,
          vacancyCount: req.vacancyCount,
          frequency: req.frequency,
        });
      }
    }

    this.logger.info('InMemoryMarketRepository', 'Saved market profiles in memory', {
      profileCount: profiles.length,
    });
    return profiles.length;
  }

  async getLatestProfile(
    professionId: number,
    experienceId: number,
  ): Promise<MarketProfileWithRequirements | null> {
    const matching = this.db.marketProfiles
      .filter((p) => p.professionId === professionId && p.experienceId === experienceId)
      .sort((a, b) => b.calculatedAt.getTime() - a.calculatedAt.getTime() || b.id - a.id);

    const latest = matching[0];
    if (!latest) {
      return null;
    }

    const reqMap = new Map(this.db.requirements.map((r) => [r.id, r]));
    const requirements = this.db.marketProfileRequirements
      .filter((mpr) => mpr.marketProfileId === latest.id)
      .map((mpr) => {
        const req = reqMap.get(mpr.requirementId);
        return {
          requirementId: mpr.requirementId,
          name: req?.name ?? 'Unknown',
          category: req?.category ?? 'unknown',
          vacancyCount: mpr.vacancyCount,
          frequency: mpr.frequency,
        };
      })
      .sort((a, b) => b.frequency - a.frequency || b.vacancyCount - a.vacancyCount);

    return {
      ...latest,
      requirements,
    };
  }

  async getActiveVacanciesForProfile(
    professionId: number,
    experienceId: number,
    sinceDate: Date,
  ): Promise<MarketVacancyItem[]> {
    const activeSourceByVacancy = new Map<
      number,
      { sourceUrl: string; publishedAt: Date; lastSeenAt: Date }
    >();
    for (const sr of this.db.vacancySourceRecords) {
      if (sr.vacancyId !== null && sr.lastSeenAt >= sinceDate) {
        const existing = activeSourceByVacancy.get(sr.vacancyId);
        if (!existing || sr.lastSeenAt > existing.lastSeenAt) {
          activeSourceByVacancy.set(sr.vacancyId, {
            sourceUrl: sr.sourceUrl,
            publishedAt: sr.publishedAt,
            lastSeenAt: sr.lastSeenAt,
          });
        }
      }
    }

    const companyMap = new Map(this.db.companies.map((c) => [c.id, c.name]));
    const empMap = new Map(this.db.employmentTypes.map((e) => [e.id, e.code]));
    const locMap = new Map(this.db.locationFormats.map((l) => [l.id, l.code]));
    const curMap = new Map(this.db.currencies.map((c) => [c.id, c.code]));
    const reqMap = new Map(this.db.requirements.map((r) => [r.id, r]));

    const reqsByVacancy = new Map<number, Array<{ id: number; name: string; category: string }>>();
    for (const vr of this.db.vacancyRequirements) {
      if (!activeSourceByVacancy.has(vr.vacancyId)) {
        continue;
      }
      const req = reqMap.get(vr.requirementId);
      if (!req) {
        continue;
      }
      const arr = reqsByVacancy.get(vr.vacancyId) ?? [];
      arr.push({ id: req.id, name: req.name, category: req.category });
      reqsByVacancy.set(vr.vacancyId, arr);
    }

    const result: MarketVacancyItem[] = [];
    for (const v of this.db.vacancies) {
      if (v.professionId !== professionId || v.experienceId !== experienceId) {
        continue;
      }
      const src = activeSourceByVacancy.get(v.id);
      if (!src) {
        continue;
      }
      result.push({
        id: v.id,
        title: v.title,
        description: v.description,
        companyName: companyMap.get(v.companyId) ?? 'Unknown',
        employmentType: v.employmentTypeId ? (empMap.get(v.employmentTypeId) ?? null) : null,
        locationFormat: v.locationFormatId ? (locMap.get(v.locationFormatId) ?? null) : null,
        englishLevel: v.englishLevel,
        country: v.country,
        city: v.city,
        minSalary: v.minSalary,
        maxSalary: v.maxSalary,
        currency: v.currencyId ? (curMap.get(v.currencyId) ?? null) : null,
        sourceUrl: src.sourceUrl,
        publishedAt: src.publishedAt,
        lastSeenAt: src.lastSeenAt,
        requirements: reqsByVacancy.get(v.id) ?? [],
      });
    }

    return result;
  }
}
