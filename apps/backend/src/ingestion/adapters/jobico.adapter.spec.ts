import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { InvalidFeedXmlError, SourceUnavailableError } from '../../common/errors/app.errors';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { FetchFn, JobicoAdapter } from './jobico.adapter';

function createMockLogger(): AppLoggerService {
  return {
    info: vi.fn(),
    warn: vi.fn(),
    warnWithComponent: vi.fn(),
    error: vi.fn(),
    debug: vi.fn(),
  } as unknown as AppLoggerService;
}

describe('JobicoAdapter', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  describe('parseXml', () => {
    const adapter = new JobicoAdapter(createMockLogger());

    it('parses a single <job> with all fields', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<source>
  <job>
    <id>123</id>
    <link>https://jobico.example.com/123</link>
    <title>Backend Developer</title>
    <company>Acme</company>
    <employmenttype>full_time</employmenttype>
    <locationtype>remote</locationtype>
    <country>Ukraine</country>
    <city>Kyiv</city>
    <date>2026-06-10T10:00:00.000Z</date>
    <salary>3000 - 4000 USD</salary>
    <description>Node.js &amp; TypeScript</description>
  </job>
</source>`;

      const items = adapter.parseXml(xml);
      expect(items).toEqual([
        {
          externalId: '123',
          sourceUrl: 'https://jobico.example.com/123',
          title: 'Backend Developer',
          company: 'Acme',
          employmentType: 'full_time',
          locationFormat: 'remote',
          country: 'Ukraine',
          city: 'Kyiv',
          publishedAt: '2026-06-10T10:00:00.000Z',
          salary: '3000 - 4000 USD',
          description: 'Node.js & TypeScript',
        },
      ]);
    });

    it('parses multiple <job> tags and handles empty or missing optional tags', () => {
      const xml = `<?xml version="1.0" encoding="UTF-8"?>
<source>
  <job>
    <id>1</id>
    <link>https://jobico.example.com/1</link>
    <title>Dev 1</title>
    <company>Co 1</company>
  </job>
  <job>
    <id></id>
    <link></link>
    <title>Dev 2</title>
    <company></company>
    <salary></salary>
  </job>
</source>`;

      const items = adapter.parseXml(xml);
      expect(items).toHaveLength(2);
      expect(items[0]).toMatchObject({
        externalId: '1',
        sourceUrl: 'https://jobico.example.com/1',
        title: 'Dev 1',
        company: 'Co 1',
        employmentType: undefined,
        salary: undefined,
      });
      expect(items[1]).toMatchObject({
        externalId: '',
        sourceUrl: '',
        title: 'Dev 2',
        company: '',
        salary: '',
      });
    });

    it('returns empty array when <source> has no <job> elements', () => {
      expect(adapter.parseXml('<source><meta>empty</meta></source>')).toEqual([]);
    });

    it('throws InvalidFeedXmlError for empty, invalid XML, or missing/malformed <source>', () => {
      expect(() => adapter.parseXml('')).toThrow(InvalidFeedXmlError);
      expect(() => adapter.parseXml('   ')).toThrow(InvalidFeedXmlError);
      expect(() => adapter.parseXml('<source><job></source>')).toThrow(InvalidFeedXmlError);
      expect(() => adapter.parseXml('<root><job><id>1</id></job></root>')).toThrow(
        InvalidFeedXmlError,
      );
      expect(() => adapter.parseXml('<source>not-an-object</source>')).toThrow(InvalidFeedXmlError);
    });
  });

  describe('fetchAndParseFeed retries', () => {
    const validXml =
      '<source><job><id>1</id><link>https://x.test/1</link><title>Dev</title><company>Co</company></job></source>';

    it('retries on 5xx and 429 responses and succeeds when a later attempt returns 200', async () => {
      const fetchFn = vi
        .fn<FetchFn>()
        .mockResolvedValueOnce(new Response('Server Error', { status: 503 }))
        .mockResolvedValueOnce(new Response('Too Many Requests', { status: 429 }))
        .mockResolvedValueOnce(new Response(validXml, { status: 200 }));

      const adapter = new JobicoAdapter(createMockLogger(), [100, 200], fetchFn, 1000);
      const promise = adapter.fetchAndParseFeed('https://feed.example.com/jobs.xml');

      await vi.advanceTimersByTimeAsync(100);
      await vi.advanceTimersByTimeAsync(200);

      const result = await promise;
      expect(fetchFn).toHaveBeenCalledTimes(3);
      expect(result).toHaveLength(1);
      expect(result[0].externalId).toBe('1');
    });

    it('retries on timeout and throws SourceUnavailableError after exhausting retries', async () => {
      const fetchFn = vi.fn<FetchFn>().mockImplementation(
        () =>
          new Promise<Response>(() => {
            // Never resolves to trigger timeout
          }),
      );

      const adapter = new JobicoAdapter(createMockLogger(), [100, 200], fetchFn, 50);
      const promise = adapter.fetchAndParseFeed('https://feed.example.com/jobs.xml');
      const assertion = expect(promise).rejects.toThrow(SourceUnavailableError);

      await vi.advanceTimersByTimeAsync(50);
      await vi.advanceTimersByTimeAsync(100);
      await vi.advanceTimersByTimeAsync(50);
      await vi.advanceTimersByTimeAsync(200);
      await vi.advanceTimersByTimeAsync(50);

      await assertion;
      expect(fetchFn).toHaveBeenCalledTimes(3);
    });

    it('does not retry on non-429 4xx responses and throws SourceUnavailableError immediately', async () => {
      const fetchFn = vi
        .fn<FetchFn>()
        .mockResolvedValue(new Response('Not Found', { status: 404 }));

      const adapter = new JobicoAdapter(createMockLogger(), [100, 200], fetchFn, 1000);

      await expect(adapter.fetchAndParseFeed('https://feed.example.com/jobs.xml')).rejects.toThrow(
        SourceUnavailableError,
      );
      expect(fetchFn).toHaveBeenCalledTimes(1);
    });
  });
});
