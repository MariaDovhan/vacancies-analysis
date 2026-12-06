export const MARKET_REPOSITORY = Symbol('MARKET_REPOSITORY');

export interface MarketDictionaries {
  sources: Array<{ id: number; name: string; feedUrl: string; format: string }>;
  professions: Array<{ id: number; name: string }>;
  experiences: Array<{ id: number; name: string }>;
  currencies: Array<{ id: number; code: string }>;
  employmentTypes: Array<{ id: number; code: string }>;
  locationFormats: Array<{ id: number; code: string }>;
  requirements: Array<{ id: number; name: string; category: string }>;
}

export interface ActiveVacancyRequirementsItem {
  vacancyId: number;
  professionId: number;
  experienceId: number;
  requirementIds: number[];
}

export interface CreateMarketProfileRequirementInput {
  requirementId: number;
  vacancyCount: number;
  frequency: number;
}

export interface CreateMarketProfileInput {
  professionId: number;
  experienceId: number;
  vacancyCount: number;
  calculatedAt: Date;
  requirements: CreateMarketProfileRequirementInput[];
}

export interface MarketProfileRequirementDetail {
  requirementId: number;
  name: string;
  category: string;
  vacancyCount: number;
  frequency: number;
}

export interface MarketProfileWithRequirements {
  id: number;
  professionId: number;
  experienceId: number;
  vacancyCount: number;
  calculatedAt: Date;
  requirements: MarketProfileRequirementDetail[];
}

export interface MarketVacancyItem {
  id: number;
  title: string;
  description: string;
  companyName: string;
  employmentType: string | null;
  locationFormat: string | null;
  englishLevel: string | null;
  country: string | null;
  city: string | null;
  minSalary: number | null;
  maxSalary: number | null;
  currency: string | null;
  sourceUrl: string | null;
  publishedAt: Date | null;
  lastSeenAt: Date | null;
  requirements: Array<{ id: number; name: string; category: string }>;
}

export interface MarketRepository {
  getDictionaries(): Promise<MarketDictionaries>;
  findProfessionAndExperience(
    professionId: number,
    experienceId: number,
  ): Promise<{
    profession: { id: number; name: string } | null;
    experience: { id: number; name: string } | null;
  }>;
  getActiveVacanciesWithRequirements(sinceDate: Date): Promise<ActiveVacancyRequirementsItem[]>;
  saveProfiles(profiles: CreateMarketProfileInput[]): Promise<number>;
  getLatestProfile(
    professionId: number,
    experienceId: number,
  ): Promise<MarketProfileWithRequirements | null>;
  getActiveVacanciesForProfile(
    professionId: number,
    experienceId: number,
    sinceDate: Date,
  ): Promise<MarketVacancyItem[]>;
}
