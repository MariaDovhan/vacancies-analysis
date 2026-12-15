export interface AnalyticsSnapshot {
  id: number;
  calculatedAt: string;
  periodStart: string;
  periodEnd: string;
}

export interface SalaryGroupStat {
  group: string;
  averageSalary: number;
  medianSalary: number;
  salaryVacancyCount: number;
  totalVacancyCount: number;
}

export interface AnalyticsSummaryResponse {
  snapshot: AnalyticsSnapshot | null;
  message?: string;
  totalVacancies: number;
  byProfession: Array<{ profession: string; count: number }>;
  byProfessionExperience: Array<{ group: string; count: number }>;
  salaryByProfession: SalaryGroupStat[];
  salaryByProfessionExperience: SalaryGroupStat[];
  locationFormatDistribution: Array<{ locationFormat: string; count: number }>;
  englishLevelDistribution: Array<{ englishLevel: string; count: number }>;
}

export interface MarketDictionaries {
  professions: Array<{ id: number; name: string }>;
  experiences: Array<{ id: number; name: string }>;
}

export interface MarketProfileRequirementDetail {
  requirementId: number;
  name: string;
  category: string;
  vacancyCount: number;
  frequency: number;
}

export interface RankedVacancyItem {
  id: number;
  title: string;
  companyName: string;
  employmentType: string | null;
  locationFormat: string | null;
  englishLevel: string | null;
  country: string | null;
  city: string | null;
  minSalary: number | null;
  maxSalary: number | null;
  currency: string | null;
  sourceUrl: string | null;
  publishedAt: string | null;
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
    calculatedAt: string;
  } | null;
  message?: string;
  coreRequirements: MarketProfileRequirementDetail[];
  additionalRequirements: MarketProfileRequirementDetail[];
  vacancies: RankedVacancyItem[];
}

export class ApiError extends Error {
  constructor(
    message: string,
    public readonly status?: number,
  ) {
    super(message);
    this.name = 'ApiError';
  }
}

function getBaseUrl(): string {
  const configured = (import.meta as ImportMeta & { env?: Record<string, string | undefined> }).env
    ?.VITE_API_BASE_URL;
  if (typeof configured === 'string' && configured.trim().length > 0) {
    return configured.trim().replace(/\/+$/, '');
  }
  return '';
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${getBaseUrl()}${path}`;
  let response: Response;
  try {
    response = await fetch(url, init);
  } catch {
    throw new ApiError('Не вдалося з’єднатися з сервером. Перевірте мережу та спробуйте ще раз.');
  }

  if (!response.ok) {
    let message = `Помилка сервера (${response.status})`;
    try {
      const body = (await response.json()) as { message?: string };
      if (body?.message) {
        message = body.message;
      }
    } catch {
      // ignore non-JSON error body
    }
    throw new ApiError(message, response.status);
  }

  return (await response.json()) as T;
}

export function fetchAnalytics(): Promise<AnalyticsSummaryResponse> {
  return requestJson<AnalyticsSummaryResponse>('/api/analytics');
}

export function fetchDictionaries(): Promise<MarketDictionaries> {
  return requestJson<MarketDictionaries>('/api/market/dictionaries');
}

export function fetchMarketProfile(
  professionId: number,
  experienceId: number,
): Promise<MarketProfileResponse> {
  return requestJson<MarketProfileResponse>(`/api/market/profiles/${professionId}/${experienceId}`);
}

export function triggerImport(): Promise<{ status?: string; message?: string }> {
  return requestJson<{ status?: string; message?: string }>('/api/ingestion/import', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ source: 'jobico' }),
  });
}
