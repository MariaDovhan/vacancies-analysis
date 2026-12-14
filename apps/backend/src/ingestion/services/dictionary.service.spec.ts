import { describe, expect, it, vi } from 'vitest';
import { ValidationAppError } from '../../common/errors/app.errors';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { IngestionRepository } from '../repositories/ingestion.repository.interface';
import { DictionaryService } from './dictionary.service';

function createMockLogger(): AppLoggerService {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as unknown as AppLoggerService;
}

describe('DictionaryService', () => {
  it('throws ValidationAppError when resolveSource does not find the source', async () => {
    const repo = {
      findSourceByName: vi.fn().mockResolvedValue(null),
    } as unknown as IngestionRepository;
    const service = new DictionaryService(repo, createMockLogger());

    await expect(service.resolveSource('unknown')).rejects.toThrow(ValidationAppError);
    await expect(service.resolveSource('unknown')).rejects.toThrow(
      'Unknown vacancy source "unknown".',
    );
  });

  it('returns the source record when resolveSource finds it', async () => {
    const source = { id: 1, name: 'jobico', feedUrl: 'https://jobico.test/feed.xml' };
    const repo = {
      findSourceByName: vi.fn().mockResolvedValue(source),
    } as unknown as IngestionRepository;
    const service = new DictionaryService(repo, createMockLogger());

    await expect(service.resolveSource('jobico')).resolves.toEqual(source);
  });

  it('normalizes dictionary keys case-insensitively in getLookup', async () => {
    const repo = {
      getDictionaries: vi.fn().mockResolvedValue({
        professions: [{ id: 1, name: 'Backend Developer' }],
        experiences: [{ id: 2, name: 'Middle' }],
        currencies: [
          { id: 3, code: 'usd' },
          { id: 4, code: 'Eur' },
        ],
        employmentTypes: [{ id: 5, code: 'FULL_TIME' }],
        locationFormats: [{ id: 6, code: 'Remote' }],
        requirements: [{ id: 7, name: 'TypeScript', category: 'language' }],
        requirementAliases: [{ requirementId: 7, alias: 'TypeScript' }],
      }),
    } as unknown as IngestionRepository;

    const service = new DictionaryService(repo, createMockLogger());
    const lookup = await service.getLookup();

    expect(lookup.professionsByName.get('Backend Developer')).toBe(1);
    expect(lookup.experiencesByName.get('Middle')).toBe(2);
    expect(lookup.currenciesByCode.get('USD')).toBe(3);
    expect(lookup.currenciesByCode.get('EUR')).toBe(4);
    expect(lookup.employmentTypesByCode.get('full_time')).toBe(5);
    expect(lookup.locationFormatsByCode.get('remote')).toBe(6);
    expect(lookup.requirementAliases).toEqual([{ requirementId: 7, alias: 'typescript' }]);
  });
});
