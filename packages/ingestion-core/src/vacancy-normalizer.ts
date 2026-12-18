import { RawJobFeedItem } from './jobico-xml-parser';
import { DictionaryLookup, NormalizedVacancyRecord } from './ports';

export interface NormalizedVacancyBatchResult {
  totalParsed: number;
  validVacancies: NormalizedVacancyRecord[];
  skippedInvalid: number;
}

const DEFAULT_LOOKUP: DictionaryLookup = {
  professionsByName: new Map([['Other', 1]]),
  experiencesByName: new Map([['Middle', 1]]),
  currenciesByCode: new Map([
    ['USD', 1],
    ['EUR', 2],
    ['UAH', 3],
  ]),
  employmentTypesByCode: new Map(),
  locationFormatsByCode: new Map(),
  requirementsByAlias: new Map(),
};

function parseSalary(salaryRaw?: string): {
  min: number | null;
  max: number | null;
  currency?: string;
} {
  if (!salaryRaw) return { min: null, max: null };
  const nums = salaryRaw.match(/\d[\d\s]*/g)?.map((n) => Number(n.replace(/\s+/g, ''))) ?? [];
  const curMatch = salaryRaw.match(/\b(USD|EUR|UAH|GBP|PLN|\$|€|₴)\b/i);
  const currencyMap: Record<string, string> = { $: 'USD', '€': 'EUR', '₴': 'UAH' };
  const cur = curMatch ? (currencyMap[curMatch[1]] ?? curMatch[1].toUpperCase()) : undefined;
  if (nums.length >= 2) return { min: nums[0], max: nums[1], currency: cur };
  if (nums.length === 1) return { min: nums[0], max: nums[0], currency: cur };
  return { min: null, max: null, currency: cur };
}

export function normalizeVacancyBatch(
  rawItems: RawJobFeedItem[],
  lookup: DictionaryLookup = DEFAULT_LOOKUP,
): NormalizedVacancyBatchResult {
  const validVacancies: NormalizedVacancyRecord[] = [];
  let skippedInvalid = 0;

  const fallbackProfessionId =
    lookup.professionsByName.get('Other') ?? lookup.professionsByName.values().next().value ?? 1;
  const fallbackExperienceId =
    lookup.experiencesByName.get('Middle') ?? lookup.experiencesByName.values().next().value ?? 1;

  for (const item of rawItems) {
    const externalId = item.externalId.trim();
    const sourceUrl = item.sourceUrl.trim();
    const title = item.sourceTitle.trim();
    const companyName = item.companyName.trim();

    if (!externalId || !sourceUrl || !title || !companyName) {
      skippedInvalid++;
      continue;
    }

    const publishedAt = new Date(item.publishedAt);
    if (Number.isNaN(publishedAt.getTime())) {
      skippedInvalid++;
      continue;
    }

    const professionId =
      (item.category ? lookup.professionsByName.get(item.category) : undefined) ??
      fallbackProfessionId;
    const experienceId =
      (item.experience ? lookup.experiencesByName.get(item.experience) : undefined) ??
      fallbackExperienceId;
    const employmentTypeId = item.employmentType
      ? (lookup.employmentTypesByCode.get(item.employmentType.toLowerCase()) ?? null)
      : null;
    const locationFormatId = item.locationFormat
      ? (lookup.locationFormatsByCode.get(item.locationFormat.toLowerCase()) ?? null)
      : null;

    const sal = parseSalary(item.salary);
    const currencyId = sal.currency ? (lookup.currenciesByCode.get(sal.currency) ?? null) : null;

    const text = `${title} ${item.sourceDescription}`.toLowerCase();
    const requirementIds: number[] = [];
    if (lookup.requirementsByAlias) {
      for (const [alias, reqId] of lookup.requirementsByAlias.entries()) {
        if (text.includes(alias.toLowerCase()) && !requirementIds.includes(reqId)) {
          requirementIds.push(reqId);
        }
      }
    }

    validVacancies.push({
      externalId,
      sourceUrl,
      sourceTitle: title,
      sourceDescription: item.sourceDescription.trim(),
      companyName,
      title,
      description: item.sourceDescription.trim(),
      professionId,
      experienceId,
      employmentTypeId,
      locationFormatId,
      englishLevel: item.englishLevel?.trim() || null,
      country: item.country?.trim() || null,
      city: item.city?.trim() || null,
      minSalary: sal.min,
      maxSalary: sal.max,
      currencyId,
      requirementIds,
      publishedAt,
    });
  }

  return {
    totalParsed: rawItems.length,
    validVacancies,
    skippedInvalid,
  };
}
