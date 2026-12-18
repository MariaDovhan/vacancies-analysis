import { XMLParser, XMLValidator } from 'fast-xml-parser';
import { FeedParseDomainError } from './errors';

export interface RawJobFeedItem {
  externalId: string;
  sourceUrl: string;
  sourceTitle: string;
  sourceDescription: string;
  companyName: string;
  title: string;
  company: string;
  description: string;
  publishedAt: string;
  category?: string;
  experience?: string;
  employmentType?: string;
  locationFormat?: string;
  englishLevel?: string;
  country?: string;
  city?: string;
  salary?: string;
}

const xmlParser = new XMLParser({
  ignoreAttributes: false,
  trimValues: true,
});

export function parseJobicoXml(xml: string): RawJobFeedItem[] {
  if (!xml || !xml.trim()) {
    throw new FeedParseDomainError('Jobico XML feed is empty.');
  }

  const validation = XMLValidator.validate(xml);
  if (validation !== true) {
    throw new FeedParseDomainError(
      `Invalid Jobico XML feed: ${validation.err.msg} (line ${validation.err.line})`,
    );
  }

  const parsed = xmlParser.parse(xml) as Record<string, unknown>;
  const root = (parsed.jobs ?? parsed.source ?? parsed.rss ?? parsed.feed ?? parsed) as Record<
    string,
    unknown
  >;
  const rawList = root?.job ?? root?.item ?? root?.entry;
  if (!rawList) {
    return [];
  }

  const items = Array.isArray(rawList) ? rawList : [rawList];
  return items.map((item) => {
    const rec = item as Record<string, unknown>;
    const title = String(rec.title ?? rec.sourceTitle ?? '');
    const company = String(rec.company ?? rec.companyName ?? 'Unknown');
    const description = String(rec.description ?? rec.sourceDescription ?? '');
    return {
      externalId: String(rec.id ?? rec.guid ?? rec.externalId ?? ''),
      sourceUrl: String(rec.url ?? rec.link ?? rec.sourceUrl ?? ''),
      sourceTitle: title,
      sourceDescription: description,
      companyName: company,
      title,
      company,
      description,
      publishedAt:
        (rec.pubDate ?? rec.publishedAt ?? rec.date)
          ? String(rec.pubDate ?? rec.publishedAt ?? rec.date)
          : '',
      category: rec.category ? String(rec.category) : undefined,
      experience: rec.experience ? String(rec.experience) : undefined,
      employmentType:
        (rec.employmentType ?? rec.employmenttype)
          ? String(rec.employmentType ?? rec.employmenttype)
          : undefined,
      locationFormat:
        (rec.locationFormat ?? rec.locationtype)
          ? String(rec.locationFormat ?? rec.locationtype)
          : undefined,
      englishLevel: rec.englishLevel ? String(rec.englishLevel) : undefined,
      country: rec.country ? String(rec.country) : undefined,
      city: rec.city ? String(rec.city) : undefined,
      salary: rec.salary ? String(rec.salary) : undefined,
    };
  });
}
