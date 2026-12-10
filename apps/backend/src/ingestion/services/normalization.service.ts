import { Inject, Injectable } from '@nestjs/common';
import { AppLoggerService } from '../../common/logger/app-logger.service';
import { RawJobFeedItem } from '../adapters/raw-job-feed.types';
import { NormalizedVacancyRecord } from '../repositories/ingestion.repository.interface';
import { DictionaryLookup } from './dictionary.service';

export interface NormalizationBatchResult {
  validVacancies: NormalizedVacancyRecord[];
  skippedInvalid: number;
  totalParsed: number;
}

const PROFESSION_MATCHERS: ReadonlyArray<{ name: string; patterns: RegExp[] }> = [
  {
    name: 'Full Stack Developer',
    patterns: [/\bfull[\s-]?stack\b/i],
  },
  {
    name: 'Frontend Developer',
    patterns: [
      /\bfront[\s-]?end\b/i,
      /\breact\s+developer\b/i,
      /\bvue(?:\.js)?\s+developer\b/i,
      /\bangular\s+developer\b/i,
    ],
  },
  {
    name: 'Mobile Developer',
    patterns: [
      /\b(ios|android|flutter|react native)\s+(developer|engineer)\b/i,
      /\bmobile\s+(developer|engineer)\b/i,
    ],
  },
  {
    name: 'QA Engineer',
    patterns: [
      /\bqa\b/i,
      /\bsdet\b/i,
      /\bquality assurance\b/i,
      /\bquality control\b/i,
      /\bqc\s+(engineer|manager|specialist)\b/i,
      /\btest engineer\b/i,
    ],
  },
  {
    name: 'DevOps / Cloud Engineer',
    patterns: [
      /\bdevops\b/i,
      /\bsre\b/i,
      /\bcloud\s+(solutions\s+)?(engineer|architect)\b/i,
      /\bplatform engineer\b/i,
      /\binfrastructure engineer\b/i,
    ],
  },
  {
    name: 'Network / System Engineer',
    patterns: [
      /\bnetwork\s+engineer\b/i,
      /мережев\w*\s+інженер/i,
      /\bsystem\s+administrator\b/i,
      /системн\w*\s+адміністратор/i,
      /\bdba\b/i,
      /адміністратор\s+баз\s+даних/i,
      /\btech\s+specialist\b/i,
    ],
  },
  {
    name: 'Data / AI / ML Engineer',
    patterns: [
      /\b(ai\/ml|ml|machine learning|ai)\s+(engineer|architect|developer)\b/i,
      /\bdata\s+(scientist|engineer|analyst)\b/i,
      /\bgame mathematician\b/i,
    ],
  },
  {
    name: 'Cybersecurity Specialist',
    patterns: [
      /\bcybersecurity\b/i,
      /\bsecurity\s+(engineer|analyst|specialist)\b/i,
      /кібербезпек/i,
      /аналітик\s+з\s+вразливостей/i,
      /\bidentityiq\b/i,
    ],
  },
  {
    name: 'UI/UX / Product Designer',
    patterns: [/\b(ui\/ux|ux\/ui|product|web|game)\s+designer\b/i, /\bui\/ux\b/i],
  },
  {
    name: 'Product Manager',
    patterns: [/\bproduct\s+(manager|owner)\b/i],
  },
  {
    name: 'Project Manager',
    patterns: [
      /\bproject\s+manager\b/i,
      /\bdelivery\s+manager\b/i,
      /\bscrum\s+master\b/i,
      /\bproject\s+marketing\s+manager\b/i,
    ],
  },
  {
    name: 'Business Analyst',
    patterns: [
      /\bbusiness\s+analyst\b/i,
      /бізнес-аналітик/i,
      /\bsystem\s+analyst\b/i,
      /\bservice\s+management\s+analyst\b/i,
    ],
  },
  {
    name: 'Technical Support',
    patterns: [
      /\btechnical\s+support\b/i,
      /\btech\s+support\b/i,
      /\bhelpdesk\b/i,
      /\bservice\s+desk\b/i,
    ],
  },
  {
    name: 'IT Recruiter / HR',
    patterns: [
      /\brecruiter\b/i,
      /\brecruitment\s+specialist\b/i,
      /\bhr\s+generalist\b/i,
      /\btalent\s+acquisition\b/i,
    ],
  },
  {
    name: 'Digital Marketing / SEO',
    patterns: [
      /\bseo\b/i,
      /\bppc\b/i,
      /\bmedia\s+buyer\b/i,
      /\bgrowth\s+marketing\b/i,
      /\bmarketing\s+manager\b/i,
      /\bsmm/i,
      /\bcrm\s*\/\s*retention\b/i,
    ],
  },
  {
    name: 'Backend Developer',
    patterns: [
      /\bback[\s-]?end\b/i,
      /\bsoftware\s+(developer|engineer|architect)\b/i,
      /\b(node\.?js|python|java|php|golang|go|c\+\+|c#|\.net|ruby|rust|opencart|embedded|firmware)\s+(developer|engineer)\b/i,
      /\bc\+\+\s+lead\b/i,
    ],
  },
];

const EXPERIENCE_TITLE_MATCHERS: ReadonlyArray<{ name: string; pattern: RegExp }> = [
  {
    name: 'Lead',
    pattern: /\b(team\s+lead|tech\s+lead|lead|head\s+of|principal|architect|cto|chief|c-level)\b/i,
  },
  { name: 'Senior', pattern: /\b(senior|sr\.?|старший)\b/i },
  { name: 'Middle', pattern: /\b(middle|mid|середній)\b/i },
  { name: 'Junior', pattern: /\b(strong\s+junior|junior|jr\.?|молодший|assistant)\b/i },
  { name: 'Trainee', pattern: /\b(trainee|intern|internship|стажер|початківець)\b/i },
];

const ENGLISH_PATTERNS: ReadonlyArray<{ level: string; pattern: RegExp }> = [
  { level: 'C2', pattern: /\b(c2|proficiency|native\s+english)\b/i },
  { level: 'C1', pattern: /\b(c1|advanced|fluent)\b/i },
  { level: 'B2', pattern: /\b(b2|upper[\s-]?intermediate)\b/i },
  { level: 'B1', pattern: /\b(b1|intermediate)\b/i },
  { level: 'A2', pattern: /\b(a2|pre[\s-]?intermediate|elementary)\b/i },
  { level: 'A1', pattern: /\b(a1|beginner)\b/i },
];

function decodeHtmlEntities(text: string): string {
  return text
    .replace(/&amp;/gi, '&')
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;/gi, "'")
    .replace(/&nbsp;/gi, ' ');
}

function stripHtml(html: string): string {
  return decodeHtmlEntities(html)
    .replace(/<[^>]+>/g, ' ')
    .replace(/\u00a0/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function isValidHttpUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function escapeRegex(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function containsAlias(textLower: string, aliasLower: string): boolean {
  if (/^[a-z0-9]+$/.test(aliasLower)) {
    const regex = new RegExp(`(?<![a-z0-9])${escapeRegex(aliasLower)}(?![a-z0-9])`, 'i');
    return regex.test(textLower);
  }
  const regex = new RegExp(
    `(?:^|[\\s,(/\\[])${escapeRegex(aliasLower)}(?=$|[\\s),./;!?:\\]])`,
    'i',
  );
  return regex.test(textLower);
}

@Injectable()
export class NormalizationService {
  constructor(@Inject(AppLoggerService) private readonly logger: AppLoggerService) {}

  normalizeBatch(rawItems: RawJobFeedItem[], lookup: DictionaryLookup): NormalizationBatchResult {
    const validVacancies: NormalizedVacancyRecord[] = [];
    let skippedInvalid = 0;

    for (const raw of rawItems) {
      const normalized = this.normalizeOne(raw, lookup);
      if (normalized) {
        validVacancies.push(normalized);
      } else {
        skippedInvalid += 1;
      }
    }

    this.logger.info('NormalizationService', 'Normalized vacancy feed batch', {
      totalParsed: rawItems.length,
      validCount: validVacancies.length,
      skippedInvalid,
    });

    return {
      validVacancies,
      skippedInvalid,
      totalParsed: rawItems.length,
    };
  }

  normalizeOne(raw: RawJobFeedItem, lookup: DictionaryLookup): NormalizedVacancyRecord | null {
    const externalId = raw.externalId?.trim();
    const sourceUrl = decodeHtmlEntities(raw.sourceUrl?.trim() ?? '');
    const title = decodeHtmlEntities(raw.title?.trim() ?? '');
    const companyName = decodeHtmlEntities(raw.company?.trim() ?? '');
    const rawDescription = raw.description ?? '';
    const description = stripHtml(rawDescription);

    if (!externalId || !title || !companyName || !isValidHttpUrl(sourceUrl)) {
      return null;
    }

    const publishedAt = raw.publishedAt ? new Date(raw.publishedAt.trim()) : null;
    if (!publishedAt || Number.isNaN(publishedAt.getTime())) {
      return null;
    }

    const professionName = this.detectProfession(title, description);
    if (!professionName) {
      return null;
    }
    const professionId = lookup.professionsByName.get(professionName);
    if (!professionId) {
      return null;
    }

    const experienceName = this.detectExperience(title, description);
    if (!experienceName) {
      return null;
    }
    const experienceId = lookup.experiencesByName.get(experienceName);
    if (!experienceId) {
      return null;
    }

    const salaryResult = this.parseSalary(raw.salary, lookup.currenciesByCode);
    if (salaryResult === 'INVALID') {
      return null;
    }

    const empKey = raw.employmentType?.trim().toLowerCase() ?? '';
    const employmentTypeId = empKey ? (lookup.employmentTypesByCode.get(empKey) ?? null) : null;

    const locKey = raw.locationFormat?.trim().toLowerCase() ?? '';
    const locationFormatId = locKey ? (lookup.locationFormatsByCode.get(locKey) ?? null) : null;

    const englishLevel = this.detectEnglishLevel(`${title} ${description}`);
    const requirementIds = this.extractRequirementIds(`${title} ${description}`, lookup);

    return {
      externalId,
      sourceUrl,
      sourceTitle: title,
      sourceDescription: rawDescription,
      publishedAt,
      companyName,
      professionId,
      experienceId,
      title,
      description,
      employmentTypeId,
      locationFormatId,
      englishLevel,
      country: raw.country?.trim() || null,
      city: raw.city?.trim() || null,
      minSalary: salaryResult.minSalary,
      maxSalary: salaryResult.maxSalary,
      currencyId: salaryResult.currencyId,
      requirementIds,
    };
  }

  private detectProfession(title: string, description: string): string | null {
    for (const matcher of PROFESSION_MATCHERS) {
      if (matcher.patterns.some((p) => p.test(title))) {
        return matcher.name;
      }
    }
    for (const matcher of PROFESSION_MATCHERS) {
      if (matcher.patterns.some((p) => p.test(description))) {
        return matcher.name;
      }
    }
    return null;
  }

  private detectExperience(title: string, description: string): string | null {
    for (const matcher of EXPERIENCE_TITLE_MATCHERS) {
      if (matcher.pattern.test(title)) {
        return matcher.name;
      }
    }

    for (const matcher of EXPERIENCE_TITLE_MATCHERS) {
      if (matcher.pattern.test(description)) {
        return matcher.name;
      }
    }

    const yearsMatch = description.match(
      /(?:від|from|at least|мінімум)?\s*(\d+(?:[.,]\d+)?)\s*\+?\s*(?:years?|yrs?|років|роки|року|р\.)\s*(?:of\s+)?(?:experience|досвіду)?/i,
    );
    if (yearsMatch) {
      const years = Number(yearsMatch[1].replace(',', '.'));
      if (Number.isFinite(years)) {
        if (years >= 5) return 'Senior';
        if (years >= 2) return 'Middle';
        if (years >= 1) return 'Junior';
        return 'Trainee';
      }
    }

    return null;
  }

  private detectEnglishLevel(text: string): string | null {
    for (const entry of ENGLISH_PATTERNS) {
      if (entry.pattern.test(text)) {
        return entry.level;
      }
    }
    return null;
  }

  private parseSalary(
    rawSalary: string | undefined,
    currenciesByCode: Map<string, number>,
  ): { minSalary: number | null; maxSalary: number | null; currencyId: number | null } | 'INVALID' {
    const trimmed = rawSalary?.trim();
    if (!trimmed) {
      return { minSalary: null, maxSalary: null, currencyId: null };
    }

    const rangeMatch = trimmed.match(
      /^(-?\d+(?:[.,]\d+)?)\s*(?:[-–—]\s*(-?\d+(?:[.,]\d+)?))?(?:\s+([a-zA-Z]{2,10}))?$/,
    );
    if (!rangeMatch) {
      return 'INVALID';
    }

    const minSalary = Number(rangeMatch[1].replace(',', '.'));
    const maxSalary =
      rangeMatch[2] !== undefined ? Number(rangeMatch[2].replace(',', '.')) : minSalary;

    if (
      !Number.isFinite(minSalary) ||
      !Number.isFinite(maxSalary) ||
      minSalary < 0 ||
      maxSalary < 0 ||
      minSalary > maxSalary
    ) {
      return 'INVALID';
    }

    const currencyCode = rangeMatch[3]?.trim().toUpperCase();
    const currencyId = currencyCode ? (currenciesByCode.get(currencyCode) ?? null) : null;

    if (!currencyId) {
      return { minSalary: null, maxSalary: null, currencyId: null };
    }

    return { minSalary, maxSalary, currencyId };
  }

  private extractRequirementIds(text: string, lookup: DictionaryLookup): number[] {
    const lower = text.toLowerCase();
    const matched = new Set<number>();

    for (const entry of lookup.requirementAliases) {
      if (containsAlias(lower, entry.alias)) {
        matched.add(entry.requirementId);
      }
    }

    return Array.from(matched);
  }
}
