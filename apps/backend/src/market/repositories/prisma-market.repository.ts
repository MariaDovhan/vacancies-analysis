import { Inject, Injectable } from '@nestjs/common';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { PrismaService } from '../../prisma/prisma.service';
import {
  ActiveVacancyRequirementsItem,
  CreateMarketProfileInput,
  MarketDictionaries,
  MarketProfileWithRequirements,
  MarketRepository,
  MarketVacancyItem,
} from './market.repository.interface';

@Injectable()
export class PrismaMarketRepository implements MarketRepository {
  constructor(
    @Inject(PrismaService) private readonly prisma: PrismaService,
    @Inject(AppLoggerService) private readonly logger: AppLoggerService,
  ) {}

  async getDictionaries(): Promise<MarketDictionaries> {
    const [
      sources,
      professions,
      experiences,
      currencies,
      employmentTypes,
      locationFormats,
      requirements,
    ] = await Promise.all([
      this.prisma.client.source.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.profession.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.experience.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.currency.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.employmentType.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.locationFormat.findMany({ orderBy: { id: 'asc' } }),
      this.prisma.client.requirement.findMany({ orderBy: { id: 'asc' } }),
    ]);

    return {
      sources,
      professions,
      experiences,
      currencies,
      employmentTypes,
      locationFormats,
      requirements,
    };
  }

  async findProfessionAndExperience(
    professionId: number,
    experienceId: number,
  ): Promise<{
    profession: { id: number; name: string } | null;
    experience: { id: number; name: string } | null;
  }> {
    const [profession, experience] = await Promise.all([
      this.prisma.client.profession.findUnique({ where: { id: professionId } }),
      this.prisma.client.experience.findUnique({ where: { id: experienceId } }),
    ]);

    return { profession, experience };
  }

  async getActiveVacanciesWithRequirements(
    sinceDate: Date,
  ): Promise<ActiveVacancyRequirementsItem[]> {
    const vacancies = await this.prisma.client.vacancy.findMany({
      where: {
        sourceRecords: {
          some: { lastSeenAt: { gte: sinceDate } },
        },
      },
      select: {
        id: true,
        professionId: true,
        experienceId: true,
        requirements: {
          select: { requirementId: true },
        },
      },
    });

    return vacancies.map((v) => ({
      vacancyId: v.id,
      professionId: v.professionId,
      experienceId: v.experienceId,
      requirementIds: v.requirements.map((r) => r.requirementId),
    }));
  }

  async saveProfiles(profiles: CreateMarketProfileInput[]): Promise<number> {
    if (profiles.length === 0) {
      return 0;
    }

    await this.prisma.transaction(async (tx) => {
      const createdProfiles = await tx.marketProfile.createManyAndReturn({
        data: profiles.map((p) => ({
          professionId: p.professionId,
          experienceId: p.experienceId,
          vacancyCount: p.vacancyCount,
          calculatedAt: p.calculatedAt,
        })),
        select: { id: true },
      });

      const requirementRows: Array<{
        marketProfileId: number;
        requirementId: number;
        vacancyCount: number;
        frequency: number;
      }> = [];

      profiles.forEach((profile, index) => {
        const created = createdProfiles[index];
        if (!created) {
          return;
        }
        for (const req of profile.requirements) {
          requirementRows.push({
            marketProfileId: created.id,
            requirementId: req.requirementId,
            vacancyCount: req.vacancyCount,
            frequency: req.frequency,
          });
        }
      });

      if (requirementRows.length > 0) {
        await tx.marketProfileRequirement.createMany({
          data: requirementRows,
          skipDuplicates: true,
        });
      }
    });

    this.logger.info('PrismaMarketRepository', 'Saved market profiles in PostgreSQL', {
      profileCount: profiles.length,
    });
    return profiles.length;
  }

  async getLatestProfile(
    professionId: number,
    experienceId: number,
  ): Promise<MarketProfileWithRequirements | null> {
    const profile = await this.prisma.client.marketProfile.findFirst({
      where: { professionId, experienceId },
      orderBy: [{ calculatedAt: 'desc' }, { id: 'desc' }],
      include: {
        requirements: {
          include: {
            requirement: true,
          },
          orderBy: [{ frequency: 'desc' }, { vacancyCount: 'desc' }],
        },
      },
    });

    if (!profile) {
      return null;
    }

    return {
      id: profile.id,
      professionId: profile.professionId,
      experienceId: profile.experienceId,
      vacancyCount: profile.vacancyCount,
      calculatedAt: profile.calculatedAt,
      requirements: profile.requirements.map((mpr) => ({
        requirementId: mpr.requirementId,
        name: mpr.requirement.name,
        category: mpr.requirement.category,
        vacancyCount: mpr.vacancyCount,
        frequency: mpr.frequency,
      })),
    };
  }

  async getActiveVacanciesForProfile(
    professionId: number,
    experienceId: number,
    sinceDate: Date,
  ): Promise<MarketVacancyItem[]> {
    const vacancies = await this.prisma.client.vacancy.findMany({
      where: {
        professionId,
        experienceId,
        sourceRecords: {
          some: { lastSeenAt: { gte: sinceDate } },
        },
      },
      include: {
        company: true,
        employmentType: true,
        locationFormat: true,
        currency: true,
        sourceRecords: {
          where: { lastSeenAt: { gte: sinceDate } },
          orderBy: { lastSeenAt: 'desc' },
          take: 1,
        },
        requirements: {
          include: { requirement: true },
        },
      },
    });

    return vacancies.map((v) => {
      const latestSource = v.sourceRecords[0] ?? null;
      return {
        id: v.id,
        title: v.title,
        description: v.description,
        companyName: v.company.name,
        employmentType: v.employmentType?.code ?? null,
        locationFormat: v.locationFormat?.code ?? null,
        englishLevel: v.englishLevel,
        country: v.country,
        city: v.city,
        minSalary: v.minSalary,
        maxSalary: v.maxSalary,
        currency: v.currency?.code ?? null,
        sourceUrl: latestSource?.sourceUrl ?? null,
        publishedAt: latestSource?.publishedAt ?? null,
        lastSeenAt: latestSource?.lastSeenAt ?? null,
        requirements: v.requirements.map((vr) => ({
          id: vr.requirement.id,
          name: vr.requirement.name,
          category: vr.requirement.category,
        })),
      };
    });
  }
}
