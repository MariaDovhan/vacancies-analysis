import { describe, expect, it } from 'vitest';
import { FeedParseDomainError } from './errors';
import { parseJobicoXml } from './jobico-xml-parser';
import { normalizeVacancyBatch } from './vacancy-normalizer';

describe('jobico-xml-parser & vacancy-normalizer', () => {
  it('parses all feed fields including description, salary, and employmentType', () => {
    const xml = `
      <jobs>
        <job>
          <id>101</id>
          <url>https://jobico.io/job/101</url>
          <title>Node.js Developer</title>
          <description>TypeScript and NestJS</description>
          <company>Acme</company>
          <pubDate>2026-12-15T10:00:00Z</pubDate>
          <salary>3000 USD</salary>
          <employmentType>Full-time</employmentType>
        </job>
      </jobs>
    `;

    const raw = parseJobicoXml(xml);
    expect(raw).toHaveLength(1);
    expect(raw[0].description).toBe('TypeScript and NestJS');
    expect(raw[0].salary).toBe('3000 USD');
    expect(raw[0].employmentType).toBe('Full-time');

    const normalized = normalizeVacancyBatch(raw);
    expect(normalized.validVacancies).toHaveLength(1);
    expect(normalized.validVacancies[0].description).toBe('TypeScript and NestJS');
  });

  it('throws FeedParseDomainError on empty or malformed XML', () => {
    expect(() => parseJobicoXml('   ')).toThrow(FeedParseDomainError);
    expect(() => parseJobicoXml('<jobs><job></jobs>')).toThrow(FeedParseDomainError);
  });
});
