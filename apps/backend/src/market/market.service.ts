import { Inject, Injectable, Optional } from '@nestjs/common';
import { NotFoundAppError } from '../common/errors/app.errors';
import { AppLoggerService } from '../common/logger/app-logger.service';
import {
  CreateMarketProfileInput,
  MARKET_REPOSITORY,
  MarketDictionaries,
  MarketProfileRequirementDetail,
  MarketRepository,
  MarketVacancyItem,
} from './repositories/market.repository.interface';

export const MARKET_RETRY_DELAYS_MS = Symbol('MARKET_RETRY_DELAYS_MS');

const THIRTY_DAYS_MS = 30 * 24 * 60 * 60 * 1000;
const CORE_REQUIREMENT_THRESHOLD = 0.3;
const DEFAULT_RETRY_DELAYS_MS = [500, 1000];

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export interface RankedVacancyItem extends MarketVacancyItem {
  matchedCoreCount: number;
  totalCoreCount: number;
  coreMatchRatio: number;
}

export interface MarketProfileResponse {
  profession: { id: number; name: string };
  experience: { id: number; name: string };
  profile: {
    id: number;
    vacancyCount: number;
    calculatedAt: Date;
  } | null;
  message?: string;
  coreRequirements: MarketProfileRequirementDetail[];
  additionalRequirements: MarketProfileRequirementDetail[];
  vacancies: RankedVacancyItem[];
}

export interface RecalculateProfilesResult {
  profilesCreated: number;
  activeVacanciesProcessed: number;
  calculatedAt: Date;
}

@Injectable()
export class MarketService {
  private readonly retryDelaysMs: number[];

  constructor(
    @Inject(MARKET_REPOSITORY) private readonly repository: MarketRepository,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
    @Optional() @Inject(MARKET_RETRY_DELAYS_MS) retryDelaysMs?: number[],
  ) {
    this.retryDelaysMs = retryDelaysMs ?? DEFAULT_RETRY_DELAYS_MS;
  }

  async getDictionaries(): Promise<MarketDictionaries> {
    this.logger.info('MarketService', 'Fetching market dictionaries');
    return this.repository.getDictionaries();
  }

  async recalculateProfiles(): Promise<RecalculateProfilesResult> {
    return this.withRetry(async () => {
      const calculatedAt = new Date();
      const sinceDate = new Date(calculatedAt.getTime() - THIRTY_DAYS_MS);

      this.logger.info('MarketService', 'Starting market profiles recalculation', {
        sinceDate: sinceDate.toISOString(),
      });

      const activeVacancies = await this.repository.getActiveVacanciesWithRequirements(sinceDate);

      const groups = new Map<
        string,
        { professionId: number; experienceId: number; vacancies: number[][] }
      >();

      for (const v of activeVacancies) {
        const key = `${v.professionId}:${v.experienceId}`;
        const existing = groups.get(key) ?? {
          professionId: v.professionId,
          experienceId: v.experienceId,
          vacancies: [],
        };
        existing.vacancies.push(Array.from(new Set(v.requirementIds)));
        groups.set(key, existing);
      }

      const profilesToSave: CreateMarketProfileInput[] = [];

      for (const group of groups.values()) {
        const vacancyCount = group.vacancies.length;
        const reqCounts = new Map<number, number>();

        for (const reqIds of group.vacancies) {
          for (const reqId of reqIds) {
            reqCounts.set(reqId, (reqCounts.get(reqId) ?? 0) + 1);
          }
        }

        const requirements = Array.from(reqCounts.entries())
          .map(([requirementId, count]) => ({
            requirementId,
            vacancyCount: count,
            frequency: Number((count / vacancyCount).toFixed(4)),
          }))
          .sort((a, b) => b.frequency - a.frequency || b.vacancyCount - a.vacancyCount);

        profilesToSave.push({
          professionId: group.professionId,
          experienceId: group.experienceId,
          vacancyCount,
          calculatedAt,
          requirements,
        });
      }

      const profilesCreated = await this.repository.saveProfiles(profilesToSave);
      this.logger.info('MarketService', 'Completed market profiles recalculation', {
        profilesCreated,
        activeVacanciesProcessed: activeVacancies.length,
      });

      return {
        profilesCreated,
        activeVacanciesProcessed: activeVacancies.length,
        calculatedAt,
      };
    });
  }

  async getProfile(professionId: number, experienceId: number): Promise<MarketProfileResponse> {
    this.logger.info('MarketService', 'Fetching market profile', { professionId, experienceId });

    const { profession, experience } = await this.repository.findProfessionAndExperience(
      professionId,
      experienceId,
    );

    if (!profession) {
      throw new NotFoundAppError(`Profession with id=${professionId} was not found.`);
    }
    if (!experience) {
      throw new NotFoundAppError(`Experience with id=${experienceId} was not found.`);
    }

    const latestProfile = await this.repository.getLatestProfile(professionId, experienceId);
    if (!latestProfile || latestProfile.requirements.length === 0) {
      this.logger.info('MarketService', 'Market profile or requirements not found', {
        professionId,
        experienceId,
      });
      return {
        profession,
        experience,
        profile: null,
        message:
          'Профіль вимог для заданої професії та рівня досвіду не знайдено або вимоги відсутні.',
        coreRequirements: [],
        additionalRequirements: [],
        vacancies: [],
      };
    }

    const coreRequirements = latestProfile.requirements.filter(
      (r) => r.frequency > CORE_REQUIREMENT_THRESHOLD,
    );
    const additionalRequirements = latestProfile.requirements.filter(
      (r) => r.frequency <= CORE_REQUIREMENT_THRESHOLD,
    );

    const sinceDate = new Date(Date.now() - THIRTY_DAYS_MS);
    const vacancies = await this.repository.getActiveVacanciesForProfile(
      professionId,
      experienceId,
      sinceDate,
    );

    const coreReqIds = new Set(coreRequirements.map((r) => r.requirementId));
    const totalCoreCount = coreReqIds.size;

    const rankedVacancies: RankedVacancyItem[] = vacancies
      .map((vacancy) => {
        let matchedCoreCount = 0;
        for (const req of vacancy.requirements) {
          if (coreReqIds.has(req.id)) {
            matchedCoreCount += 1;
          }
        }
        const coreMatchRatio =
          totalCoreCount > 0 ? Number((matchedCoreCount / totalCoreCount).toFixed(4)) : 0;

        return {
          ...vacancy,
          matchedCoreCount,
          totalCoreCount,
          coreMatchRatio,
        };
      })
      .sort((a, b) => {
        if (b.coreMatchRatio !== a.coreMatchRatio) {
          return b.coreMatchRatio - a.coreMatchRatio;
        }
        if (b.matchedCoreCount !== a.matchedCoreCount) {
          return b.matchedCoreCount - a.matchedCoreCount;
        }
        return (b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0);
      });

    return {
      profession,
      experience,
      profile: {
        id: latestProfile.id,
        vacancyCount: latestProfile.vacancyCount,
        calculatedAt: latestProfile.calculatedAt,
      },
      coreRequirements,
      additionalRequirements,
      vacancies: rankedVacancies,
    };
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
          'MarketService',
          'Market profile recalculation failed, retrying',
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
