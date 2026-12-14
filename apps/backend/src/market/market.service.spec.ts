import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NotFoundAppError } from '../common/errors/app.errors';
import { AppLoggerService } from '../common/logger/app-logger.service';
import { MarketService } from './market.service';
import {
  ActiveVacancyRequirementsItem,
  CreateMarketProfileInput,
  MarketDictionaries,
  MarketProfileWithRequirements,
  MarketRepository,
  MarketVacancyItem,
} from './repositories/market.repository.interface';

function createMockRepository(): {
  repo: MarketRepository;
  getDictionaries: ReturnType<typeof vi.fn>;
  findProfessionAndExperience: ReturnType<typeof vi.fn>;
  getActiveVacanciesWithRequirements: ReturnType<typeof vi.fn>;
  saveProfiles: ReturnType<typeof vi.fn>;
  getLatestProfile: ReturnType<typeof vi.fn>;
  getActiveVacanciesForProfile: ReturnType<typeof vi.fn>;
} {
  const getDictionaries = vi.fn<() => Promise<MarketDictionaries>>();
  const findProfessionAndExperience = vi.fn();
  const getActiveVacanciesWithRequirements =
    vi.fn<(sinceDate: Date) => Promise<ActiveVacancyRequirementsItem[]>>();
  const saveProfiles = vi.fn<(profiles: CreateMarketProfileInput[]) => Promise<number>>();
  const getLatestProfile =
    vi.fn<
      (professionId: number, experienceId: number) => Promise<MarketProfileWithRequirements | null>
    >();
  const getActiveVacanciesForProfile =
    vi.fn<
      (professionId: number, experienceId: number, sinceDate: Date) => Promise<MarketVacancyItem[]>
    >();

  return {
    repo: {
      getDictionaries,
      findProfessionAndExperience,
      getActiveVacanciesWithRequirements,
      saveProfiles,
      getLatestProfile,
      getActiveVacanciesForProfile,
    },
    getDictionaries,
    findProfessionAndExperience,
    getActiveVacanciesWithRequirements,
    saveProfiles,
    getLatestProfile,
    getActiveVacanciesForProfile,
  };
}

function createMockLogger(): AppLoggerService {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as unknown as AppLoggerService;
}

describe('MarketService', () => {
  let mock: ReturnType<typeof createMockRepository>;
  let service: MarketService;

  beforeEach(() => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date('2026-06-15T12:00:00.000Z'));
    mock = createMockRepository();
    service = new MarketService(mock.repo, createMockLogger());
  });

  it('delegates getDictionaries to repository', async () => {
    const dictionaries: MarketDictionaries = {
      sources: [],
      professions: [{ id: 1, name: 'Backend' }],
      experiences: [{ id: 2, name: 'Middle' }],
      currencies: [],
      employmentTypes: [],
      locationFormats: [],
      requirements: [],
    };
    mock.getDictionaries.mockResolvedValue(dictionaries);

    const result = await service.getDictionaries();
    expect(result).toEqual(dictionaries);
    expect(mock.getDictionaries).toHaveBeenCalledTimes(1);
  });

  describe('recalculateProfiles', () => {
    it('requests active vacancies within the last 30 days and groups by profession and experience', async () => {
      mock.getActiveVacanciesWithRequirements.mockResolvedValue([
        { vacancyId: 1, professionId: 1, experienceId: 1, requirementIds: [10, 20] },
        { vacancyId: 2, professionId: 1, experienceId: 1, requirementIds: [10] },
        { vacancyId: 3, professionId: 1, experienceId: 2, requirementIds: [30] },
        { vacancyId: 4, professionId: 2, experienceId: 1, requirementIds: [10, 30] },
      ]);
      mock.saveProfiles.mockResolvedValue(3);

      const result = await service.recalculateProfiles();

      expect(mock.getActiveVacanciesWithRequirements).toHaveBeenCalledTimes(1);
      const passedSinceDate = mock.getActiveVacanciesWithRequirements.mock.calls[0][0];
      expect(passedSinceDate.toISOString()).toBe('2026-05-16T12:00:00.000Z');

      expect(mock.saveProfiles).toHaveBeenCalledTimes(1);
      const savedProfiles = mock.saveProfiles.mock.calls[0][0];
      expect(savedProfiles).toHaveLength(3);

      const prof1Exp1 = savedProfiles.find((p) => p.professionId === 1 && p.experienceId === 1);
      expect(prof1Exp1).toBeDefined();
      expect(prof1Exp1?.vacancyCount).toBe(2);
      expect(prof1Exp1?.requirements).toEqual([
        { requirementId: 10, vacancyCount: 2, frequency: 1 },
        { requirementId: 20, vacancyCount: 1, frequency: 0.5 },
      ]);

      const prof1Exp2 = savedProfiles.find((p) => p.professionId === 1 && p.experienceId === 2);
      expect(prof1Exp2?.vacancyCount).toBe(1);
      expect(prof1Exp2?.requirements).toEqual([
        { requirementId: 30, vacancyCount: 1, frequency: 1 },
      ]);

      expect(result).toEqual({
        profilesCreated: 3,
        activeVacanciesProcessed: 4,
        calculatedAt: new Date('2026-06-15T12:00:00.000Z'),
      });
    });

    it('deduplicates repeated requirementIds within the same vacancy when calculating frequency', async () => {
      mock.getActiveVacanciesWithRequirements.mockResolvedValue([
        { vacancyId: 1, professionId: 1, experienceId: 1, requirementIds: [10, 10, 10, 20] },
        { vacancyId: 2, professionId: 1, experienceId: 1, requirementIds: [10, 20, 20] },
        { vacancyId: 3, professionId: 1, experienceId: 1, requirementIds: [30] },
      ]);
      mock.saveProfiles.mockResolvedValue(1);

      await service.recalculateProfiles();

      const savedProfiles = mock.saveProfiles.mock.calls[0][0];
      expect(savedProfiles).toHaveLength(1);
      expect(savedProfiles[0].vacancyCount).toBe(3);
      expect(savedProfiles[0].requirements).toEqual([
        { requirementId: 10, vacancyCount: 2, frequency: 0.6667 },
        { requirementId: 20, vacancyCount: 2, frequency: 0.6667 },
        { requirementId: 30, vacancyCount: 1, frequency: 0.3333 },
      ]);
    });
  });

  describe('getProfile', () => {
    it('throws NotFoundAppError when profession is not found', async () => {
      mock.findProfessionAndExperience.mockResolvedValue({
        profession: null,
        experience: { id: 1, name: 'Junior' },
      });

      await expect(service.getProfile(999, 1)).rejects.toThrow(NotFoundAppError);
      await expect(service.getProfile(999, 1)).rejects.toThrow(
        'Profession with id=999 was not found.',
      );
    });

    it('throws NotFoundAppError when experience is not found', async () => {
      mock.findProfessionAndExperience.mockResolvedValue({
        profession: { id: 1, name: 'Backend' },
        experience: null,
      });

      await expect(service.getProfile(1, 999)).rejects.toThrow(NotFoundAppError);
      await expect(service.getProfile(1, 999)).rejects.toThrow(
        'Experience with id=999 was not found.',
      );
    });

    it('returns empty lists and null profile when latest profile is missing', async () => {
      mock.findProfessionAndExperience.mockResolvedValue({
        profession: { id: 1, name: 'Backend' },
        experience: { id: 2, name: 'Middle' },
      });
      mock.getLatestProfile.mockResolvedValue(null);

      const result = await service.getProfile(1, 2);

      expect(result.profile).toBeNull();
      expect(result.coreRequirements).toEqual([]);
      expect(result.additionalRequirements).toEqual([]);
      expect(result.vacancies).toEqual([]);
      expect(result.message).toBeDefined();
    });

    it('returns empty lists and null profile when latest profile has no requirements', async () => {
      mock.findProfessionAndExperience.mockResolvedValue({
        profession: { id: 1, name: 'Backend' },
        experience: { id: 2, name: 'Middle' },
      });
      mock.getLatestProfile.mockResolvedValue({
        id: 10,
        professionId: 1,
        experienceId: 2,
        vacancyCount: 3,
        calculatedAt: new Date('2026-06-15T10:00:00.000Z'),
        requirements: [],
      });

      const result = await service.getProfile(1, 2);

      expect(result.profile).toBeNull();
      expect(result.coreRequirements).toEqual([]);
      expect(result.additionalRequirements).toEqual([]);
      expect(result.vacancies).toEqual([]);
    });

    it('splits requirements at > 0.3 threshold and sorts vacancies by coreMatchRatio desc then publishedAt desc', async () => {
      mock.findProfessionAndExperience.mockResolvedValue({
        profession: { id: 1, name: 'Backend' },
        experience: { id: 2, name: 'Middle' },
      });
      mock.getLatestProfile.mockResolvedValue({
        id: 10,
        professionId: 1,
        experienceId: 2,
        vacancyCount: 10,
        calculatedAt: new Date('2026-06-15T10:00:00.000Z'),
        requirements: [
          {
            requirementId: 1,
            name: 'TypeScript',
            category: 'language',
            vacancyCount: 8,
            frequency: 0.8,
          },
          {
            requirementId: 2,
            name: 'Node.js',
            category: 'runtime',
            vacancyCount: 4,
            frequency: 0.3001,
          },
          { requirementId: 3, name: 'Docker', category: 'tool', vacancyCount: 3, frequency: 0.3 },
          { requirementId: 4, name: 'Redis', category: 'db', vacancyCount: 2, frequency: 0.2 },
        ],
      });

      const baseVacancy: Omit<MarketVacancyItem, 'id' | 'title' | 'publishedAt' | 'requirements'> =
        {
          description: 'Desc',
          companyName: 'Acme',
          employmentType: 'full_time',
          locationFormat: 'remote',
          englishLevel: 'B2',
          country: 'Ukraine',
          city: 'Kyiv',
          minSalary: 2000,
          maxSalary: 4000,
          currency: 'USD',
          sourceUrl: 'https://example.com/job',
          lastSeenAt: new Date('2026-06-14T10:00:00.000Z'),
        };

      mock.getActiveVacanciesForProfile.mockResolvedValue([
        {
          ...baseVacancy,
          id: 101,
          title: 'Older 100% match',
          publishedAt: new Date('2026-06-10T10:00:00.000Z'),
          requirements: [
            { id: 1, name: 'TypeScript', category: 'language' },
            { id: 2, name: 'Node.js', category: 'runtime' },
          ],
        },
        {
          ...baseVacancy,
          id: 102,
          title: 'Newer 50% match',
          publishedAt: new Date('2026-06-14T10:00:00.000Z'),
          requirements: [
            { id: 1, name: 'TypeScript', category: 'language' },
            { id: 3, name: 'Docker', category: 'tool' },
          ],
        },
        {
          ...baseVacancy,
          id: 103,
          title: 'Newer 100% match',
          publishedAt: new Date('2026-06-12T10:00:00.000Z'),
          requirements: [
            { id: 1, name: 'TypeScript', category: 'language' },
            { id: 2, name: 'Node.js', category: 'runtime' },
          ],
        },
        {
          ...baseVacancy,
          id: 104,
          title: '0% match with null date',
          publishedAt: null,
          requirements: [{ id: 4, name: 'Redis', category: 'db' }],
        },
        {
          ...baseVacancy,
          id: 105,
          title: '0% match with date',
          publishedAt: new Date('2026-06-01T10:00:00.000Z'),
          requirements: [{ id: 4, name: 'Redis', category: 'db' }],
        },
      ]);

      const result = await service.getProfile(1, 2);

      const sinceDateArg = mock.getActiveVacanciesForProfile.mock.calls[0][2];
      expect(sinceDateArg.toISOString()).toBe('2026-05-16T12:00:00.000Z');

      expect(result.coreRequirements.map((r) => r.requirementId)).toEqual([1, 2]);
      expect(result.additionalRequirements.map((r) => r.requirementId)).toEqual([3, 4]);

      expect(result.vacancies.map((v) => v.id)).toEqual([103, 101, 102, 105, 104]);
      expect(result.vacancies[0].coreMatchRatio).toBe(1);
      expect(result.vacancies[0].matchedCoreCount).toBe(2);
      expect(result.vacancies[0].totalCoreCount).toBe(2);
      expect(result.vacancies[2].coreMatchRatio).toBe(0.5);
      expect(result.vacancies[3].coreMatchRatio).toBe(0);
      expect(result.vacancies[4].coreMatchRatio).toBe(0);
    });

    it('handles profile with no core requirements (all frequencies <= 0.3) and sorts vacancies by publishedAt desc with null last', async () => {
      mock.findProfessionAndExperience.mockResolvedValue({
        profession: { id: 1, name: 'Backend' },
        experience: { id: 2, name: 'Middle' },
      });
      mock.getLatestProfile.mockResolvedValue({
        id: 11,
        professionId: 1,
        experienceId: 2,
        vacancyCount: 10,
        calculatedAt: new Date('2026-06-15T10:00:00.000Z'),
        requirements: [
          { requirementId: 3, name: 'Docker', category: 'tool', vacancyCount: 3, frequency: 0.3 },
          { requirementId: 4, name: 'Redis', category: 'db', vacancyCount: 2, frequency: 0.2 },
        ],
      });

      const baseVacancy: Omit<MarketVacancyItem, 'id' | 'title' | 'publishedAt' | 'requirements'> =
        {
          description: 'Desc',
          companyName: 'Acme',
          employmentType: 'full_time',
          locationFormat: 'remote',
          englishLevel: 'B2',
          country: 'Ukraine',
          city: 'Kyiv',
          minSalary: 2000,
          maxSalary: 4000,
          currency: 'USD',
          sourceUrl: 'https://example.com/job',
          lastSeenAt: new Date('2026-06-14T10:00:00.000Z'),
        };

      mock.getActiveVacanciesForProfile.mockResolvedValue([
        {
          ...baseVacancy,
          id: 201,
          title: 'Older vacancy',
          publishedAt: new Date('2026-06-10T10:00:00.000Z'),
          requirements: [{ id: 3, name: 'Docker', category: 'tool' }],
        },
        {
          ...baseVacancy,
          id: 202,
          title: 'Null date vacancy',
          publishedAt: null,
          requirements: [{ id: 4, name: 'Redis', category: 'db' }],
        },
        {
          ...baseVacancy,
          id: 203,
          title: 'Newer vacancy',
          publishedAt: new Date('2026-06-14T10:00:00.000Z'),
          requirements: [{ id: 3, name: 'Docker', category: 'tool' }],
        },
      ]);

      const result = await service.getProfile(1, 2);

      expect(result.coreRequirements).toEqual([]);
      expect(result.additionalRequirements.map((r) => r.requirementId)).toEqual([3, 4]);
      expect(result.vacancies.map((v) => v.id)).toEqual([203, 201, 202]);
      for (const vacancy of result.vacancies) {
        expect(vacancy.totalCoreCount).toBe(0);
        expect(vacancy.matchedCoreCount).toBe(0);
        expect(vacancy.coreMatchRatio).toBe(0);
      }
    });
  });
});
