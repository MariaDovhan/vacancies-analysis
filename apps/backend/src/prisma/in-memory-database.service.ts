import { Injectable } from '@nestjs/common';
import {
  SEED_CURRENCIES,
  SEED_EMPLOYMENT_TYPES,
  SEED_EXPERIENCES,
  SEED_LOCATION_FORMATS,
  SEED_PROFESSIONS,
  SEED_REQUIREMENTS,
  SEED_SOURCES,
} from '../common/seed/dictionaries.seed';

export interface InMemorySource {
  id: number;
  name: string;
  feedUrl: string;
  format: string;
}

export interface InMemoryCompany {
  id: number;
  name: string;
}

export interface InMemoryProfession {
  id: number;
  name: string;
}

export interface InMemoryExperience {
  id: number;
  name: string;
}

export interface InMemoryCurrency {
  id: number;
  code: string;
}

export interface InMemoryEmploymentType {
  id: number;
  code: string;
}

export interface InMemoryLocationFormat {
  id: number;
  code: string;
}

export interface InMemoryRequirement {
  id: number;
  name: string;
  category: string;
}

export interface InMemoryRequirementAlias {
  id: number;
  requirementId: number;
  alias: string;
}

export interface InMemoryVacancy {
  id: number;
  companyId: number;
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
  createdAt: Date;
}

export interface InMemoryVacancySourceRecord {
  id: number;
  vacancyId: number | null;
  sourceId: number;
  externalId: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceDescription: string;
  createdAt: Date;
  publishedAt: Date;
  lastSeenAt: Date;
}

export interface InMemoryVacancyRequirement {
  vacancyId: number;
  requirementId: number;
}

export interface InMemoryMarketProfile {
  id: number;
  professionId: number;
  experienceId: number;
  vacancyCount: number;
  calculatedAt: Date;
}

export interface InMemoryMarketProfileRequirement {
  marketProfileId: number;
  requirementId: number;
  vacancyCount: number;
  frequency: number;
}

export interface InMemoryAnalyticsSnapshot {
  id: number;
  calculatedAt: Date;
  periodStart: Date;
  periodEnd: Date;
}

export interface InMemoryAnalyticsMetric {
  id: number;
  snapshotId: number;
  metricType: string;
  featureType: string;
  featureName: string;
  featureValue: number;
}

/**
 * Shared in-memory store seeded with identical dictionaries to PostgreSQL.
 * Used when USE_IN_MEMORY_DB=true for prototype validation through HTTP API.
 */
@Injectable()
export class InMemoryDatabaseService {
  sources: InMemorySource[] = [];
  companies: InMemoryCompany[] = [];
  professions: InMemoryProfession[] = [];
  experiences: InMemoryExperience[] = [];
  currencies: InMemoryCurrency[] = [];
  employmentTypes: InMemoryEmploymentType[] = [];
  locationFormats: InMemoryLocationFormat[] = [];
  requirements: InMemoryRequirement[] = [];
  requirementAliases: InMemoryRequirementAlias[] = [];
  vacancies: InMemoryVacancy[] = [];
  vacancySourceRecords: InMemoryVacancySourceRecord[] = [];
  vacancyRequirements: InMemoryVacancyRequirement[] = [];
  marketProfiles: InMemoryMarketProfile[] = [];
  marketProfileRequirements: InMemoryMarketProfileRequirement[] = [];
  analyticsSnapshots: InMemoryAnalyticsSnapshot[] = [];
  analyticsMetrics: InMemoryAnalyticsMetric[] = [];

  private counters: Record<string, number> = {};

  constructor() {
    this.reset();
  }

  nextId(entity: string): number {
    this.counters[entity] = (this.counters[entity] ?? 0) + 1;
    return this.counters[entity];
  }

  reset(): void {
    this.sources = [];
    this.companies = [];
    this.professions = [];
    this.experiences = [];
    this.currencies = [];
    this.employmentTypes = [];
    this.locationFormats = [];
    this.requirements = [];
    this.requirementAliases = [];
    this.vacancies = [];
    this.vacancySourceRecords = [];
    this.vacancyRequirements = [];
    this.marketProfiles = [];
    this.marketProfileRequirements = [];
    this.analyticsSnapshots = [];
    this.analyticsMetrics = [];
    this.counters = {};

    for (const s of SEED_SOURCES) {
      this.sources.push({ id: this.nextId('source'), ...s });
    }
    for (const code of SEED_CURRENCIES) {
      this.currencies.push({ id: this.nextId('currency'), code });
    }
    for (const code of SEED_EMPLOYMENT_TYPES) {
      this.employmentTypes.push({ id: this.nextId('employmentType'), code });
    }
    for (const code of SEED_LOCATION_FORMATS) {
      this.locationFormats.push({ id: this.nextId('locationFormat'), code });
    }
    for (const name of SEED_EXPERIENCES) {
      this.experiences.push({ id: this.nextId('experience'), name });
    }
    for (const name of SEED_PROFESSIONS) {
      this.professions.push({ id: this.nextId('profession'), name });
    }
    for (const reqDef of SEED_REQUIREMENTS) {
      const reqId = this.nextId('requirement');
      this.requirements.push({ id: reqId, name: reqDef.name, category: reqDef.category });
      for (const alias of reqDef.aliases) {
        this.requirementAliases.push({
          id: this.nextId('requirementAlias'),
          requirementId: reqId,
          alias,
        });
      }
    }
  }
}
