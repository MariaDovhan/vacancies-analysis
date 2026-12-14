import { describe, expect, it, vi } from 'vitest';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { RawJobFeedItem } from '../adapters/raw-job-feed.types';
import { DictionaryLookup } from './dictionary.service';
import { NormalizationService } from './normalization.service';

function createMockLogger(): AppLoggerService {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as unknown as AppLoggerService;
}

function createLookup(): DictionaryLookup {
  return {
    sourceId: 1,
    professionsByName: new Map([
      ['Backend Developer', 10],
      ['Frontend Developer', 11],
      ['QA Engineer', 12],
    ]),
    experiencesByName: new Map([
      ['Trainee', 20],
      ['Junior', 21],
      ['Middle', 22],
      ['Senior', 23],
      ['Lead', 24],
    ]),
    currenciesByCode: new Map([
      ['USD', 30],
      ['EUR', 31],
      ['UAH', 32],
    ]),
    employmentTypesByCode: new Map([
      ['full_time', 40],
      ['part_time', 41],
    ]),
    locationFormatsByCode: new Map([
      ['remote', 50],
      ['office', 51],
    ]),
    requirementAliases: [
      { alias: 'typescript', requirementId: 100 },
      { alias: 'ts', requirementId: 100 },
      { alias: 'node.js', requirementId: 101 },
      { alias: 'java', requirementId: 102 },
      { alias: 'react', requirementId: 103 },
    ],
  };
}

function createValidRawItem(overrides: Partial<RawJobFeedItem> = {}): RawJobFeedItem {
  return {
    externalId: 'ext-1',
    sourceUrl: 'https://example.com/jobs/1',
    title: 'Senior Backend Developer',
    description: '<p>We use TypeScript &amp; Node.js. English: B2.</p>',
    company: 'Acme &amp; Co',
    employmentType: 'full_time',
    locationFormat: 'remote',
    country: 'Ukraine',
    city: 'Kyiv',
    publishedAt: '2026-06-10T10:00:00.000Z',
    salary: '3000 - 5000 USD',
    ...overrides,
  };
}

describe('NormalizationService', () => {
  const service = new NormalizationService(createMockLogger());
  const lookup = createLookup();

  describe('normalizeBatch', () => {
    it('returns totalParsed, validVacancies, and skippedInvalid counts', () => {
      const result = service.normalizeBatch(
        [
          createValidRawItem({ externalId: 'ok-1' }),
          createValidRawItem({ externalId: '', title: 'Missing externalId' }),
          createValidRawItem({ externalId: 'ok-2', sourceUrl: 'ftp://invalid.example.com/1' }),
        ],
        lookup,
      );

      expect(result.totalParsed).toBe(3);
      expect(result.validVacancies).toHaveLength(1);
      expect(result.validVacancies[0].externalId).toBe('ok-1');
      expect(result.skippedInvalid).toBe(2);
    });
  });

  describe('required fields, HTML cleaning, and URLs', () => {
    it('strips HTML tags and decodes HTML entities in title, company, and description', () => {
      const result = service.normalizeOne(
        createValidRawItem({
          title: 'Senior Backend Developer &amp; Architect',
          company: 'Foo &lt;Bar&gt; &quot;Baz&quot; &#39;Qux&#39;',
          description: '<div>Build&nbsp;<b>APIs</b> with TypeScript</div>',
        }),
        lookup,
      );

      expect(result).not.toBeNull();
      expect(result?.title).toBe('Senior Backend Developer & Architect');
      expect(result?.companyName).toBe('Foo <Bar> "Baz" \'Qux\'');
      expect(result?.description).toBe('Build APIs with TypeScript');
    });

    it('accepts http:// and https:// URLs and rejects missing or non-http(s) URLs', () => {
      expect(
        service.normalizeOne(createValidRawItem({ sourceUrl: 'http://example.com/job/1' }), lookup),
      ).not.toBeNull();
      expect(
        service.normalizeOne(
          createValidRawItem({ sourceUrl: 'https://example.com/job/1' }),
          lookup,
        ),
      ).not.toBeNull();
      expect(
        service.normalizeOne(createValidRawItem({ sourceUrl: 'ftp://example.com/job/1' }), lookup),
      ).toBeNull();
      expect(
        service.normalizeOne(createValidRawItem({ sourceUrl: 'not-a-url' }), lookup),
      ).toBeNull();
      expect(service.normalizeOne(createValidRawItem({ sourceUrl: '' }), lookup)).toBeNull();
    });

    it('rejects items with missing required fields (externalId, title, company)', () => {
      expect(service.normalizeOne(createValidRawItem({ externalId: '   ' }), lookup)).toBeNull();
      expect(service.normalizeOne(createValidRawItem({ title: '' }), lookup)).toBeNull();
      expect(service.normalizeOne(createValidRawItem({ company: '' }), lookup)).toBeNull();
    });
  });

  describe('profession and experience recognition', () => {
    it('matches profession and experience from title first, falling back to description', () => {
      const fromTitle = service.normalizeOne(
        createValidRawItem({
          title: 'Junior Frontend Developer',
          description: 'Senior Backend Developer responsibilities',
        }),
        lookup,
      );
      expect(fromTitle?.professionId).toBe(11);
      expect(fromTitle?.experienceId).toBe(21);

      const fromDescription = service.normalizeOne(
        createValidRawItem({
          title: 'Software Specialist',
          description: 'Looking for a Middle QA Engineer.',
        }),
        lookup,
      );
      expect(fromDescription?.professionId).toBe(12);
      expect(fromDescription?.experienceId).toBe(22);
    });

    it('infers experience level from years of experience in description', () => {
      const seniorByYears = service.normalizeOne(
        createValidRawItem({
          title: 'Backend Developer',
          description: '5+ years of experience with TypeScript',
        }),
        lookup,
      );
      expect(seniorByYears?.experienceId).toBe(23);

      const middleByYears = service.normalizeOne(
        createValidRawItem({
          title: 'Backend Developer',
          description: 'At least 3 years of experience',
        }),
        lookup,
      );
      expect(middleByYears?.experienceId).toBe(22);

      const juniorByYears = service.normalizeOne(
        createValidRawItem({
          title: 'Backend Developer',
          description: '1 year of commercial experience',
        }),
        lookup,
      );
      expect(juniorByYears?.experienceId).toBe(21);
    });
  });

  describe('salary parsing', () => {
    it('handles missing salary, single number, range, decimal comma, invalid values, and min > max', () => {
      const noSalary = service.normalizeOne(createValidRawItem({ salary: undefined }), lookup);
      expect(noSalary?.minSalary).toBeNull();
      expect(noSalary?.maxSalary).toBeNull();
      expect(noSalary?.currencyId).toBeNull();

      const singleSalary = service.normalizeOne(createValidRawItem({ salary: '3500 USD' }), lookup);
      expect(singleSalary?.minSalary).toBe(3500);
      expect(singleSalary?.maxSalary).toBe(3500);
      expect(singleSalary?.currencyId).toBe(30);

      const rangeSalary = service.normalizeOne(
        createValidRawItem({ salary: '2000 - 4000 EUR' }),
        lookup,
      );
      expect(rangeSalary?.minSalary).toBe(2000);
      expect(rangeSalary?.maxSalary).toBe(4000);
      expect(rangeSalary?.currencyId).toBe(31);

      const decimalComma = service.normalizeOne(
        createValidRawItem({ salary: '1500,50 USD' }),
        lookup,
      );
      expect(decimalComma?.minSalary).toBe(1500.5);
      expect(decimalComma?.maxSalary).toBe(1500.5);

      const invalidSalary = service.normalizeOne(
        createValidRawItem({ salary: 'competitive' }),
        lookup,
      );
      expect(invalidSalary).toBeNull();

      const invertedRange = service.normalizeOne(
        createValidRawItem({ salary: '5000 - 3000 USD' }),
        lookup,
      );
      expect(invertedRange).toBeNull();
    });

    it('returns null salary fields for unknown currency', () => {
      const unknownCurrency = service.normalizeOne(
        createValidRawItem({ salary: '3000 GBP' }),
        lookup,
      );
      expect(unknownCurrency?.minSalary).toBeNull();
      expect(unknownCurrency?.maxSalary).toBeNull();
      expect(unknownCurrency?.currencyId).toBeNull();
    });
  });

  describe('english level and requirement matching', () => {
    it('detects English level from title or description', () => {
      const upperInt = service.normalizeOne(
        createValidRawItem({ description: 'Required English: Upper-Intermediate.' }),
        lookup,
      );
      expect(upperInt?.englishLevel).toBe('B2');

      const none = service.normalizeOne(
        createValidRawItem({ description: 'Great team and modern stack.' }),
        lookup,
      );
      expect(none?.englishLevel).toBeNull();
    });

    it('matches requirements by aliases without partial substring matches and deduplicates ids', () => {
      const result = service.normalizeOne(
        createValidRawItem({
          title: 'Senior Backend Developer',
          description: 'We use JavaScript, TypeScript, TS, and Node.js. Not Java.',
        }),
        lookup,
      );

      // 'ts' and 'typescript' both map to 100 (deduplicated)
      // 'node.js' maps to 101
      // 'java' maps to 102 (appears as standalone 'Java', while 'JavaScript' alone shouldn't match)
      expect(result?.requirementIds).toEqual(expect.arrayContaining([100, 101, 102]));
      expect(result?.requirementIds).toHaveLength(3);

      const jsOnly = service.normalizeOne(
        createValidRawItem({
          title: 'Senior Frontend Developer',
          description: 'We use JavaScript and React.',
        }),
        lookup,
      );
      expect(jsOnly?.requirementIds).toEqual([103]);
    });
  });
});
