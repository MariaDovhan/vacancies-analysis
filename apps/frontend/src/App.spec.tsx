import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createRoot, Root } from 'react-dom/client';
import { act } from 'react';
import App from './App';

(globalThis as unknown as { IS_REACT_ACT_ENVIRONMENT: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const mockAnalytics = {
  snapshot: {
    id: 1,
    calculatedAt: '2026-12-15T00:00:00.000Z',
    periodStart: '2026-11-15T00:00:00.000Z',
    periodEnd: '2026-12-15T00:00:00.000Z',
  },
  totalVacancies: 12,
  byProfession: [{ profession: 'Node.js Developer', count: 12 }],
  byProfessionExperience: [{ group: 'Node.js Developer / Middle', count: 8 }],
  salaryByProfession: [
    {
      group: 'Node.js Developer (USD)',
      averageSalary: 3200,
      medianSalary: 3000,
      salaryVacancyCount: 9,
      totalVacancyCount: 12,
    },
  ],
  salaryByProfessionExperience: [],
  locationFormatDistribution: [{ locationFormat: 'Remote', count: 10 }],
  englishLevelDistribution: [{ englishLevel: 'Upper-Intermediate', count: 7 }],
};

const mockDictionaries = {
  professions: [{ id: 1, name: 'Node.js Developer' }],
  experiences: [{ id: 2, name: 'Middle' }],
};

const mockProfile = {
  profession: { id: 1, name: 'Node.js Developer' },
  experience: { id: 2, name: 'Middle' },
  profile: {
    id: 10,
    vacancyCount: 2,
    calculatedAt: '2026-12-15T00:00:00.000Z',
  },
  coreRequirements: [
    { requirementId: 1, name: 'TypeScript', category: 'Language', vacancyCount: 2, frequency: 1 },
  ],
  additionalRequirements: [
    { requirementId: 2, name: 'Docker', category: 'Tool', vacancyCount: 1, frequency: 0.5 },
  ],
  vacancies: [
    {
      id: 101,
      title: 'Senior Node.js Engineer',
      companyName: 'Acme Corp',
      employmentType: 'Full-time',
      locationFormat: 'Remote',
      englishLevel: 'Upper-Intermediate',
      country: 'Ukraine',
      city: 'Kyiv',
      minSalary: 3000,
      maxSalary: 4000,
      currency: 'USD',
      sourceUrl: 'https://example.com/job/101',
      publishedAt: '2026-12-14T00:00:00.000Z',
      matchedCoreCount: 1,
      totalCoreCount: 1,
      coreMatchRatio: 1,
    },
    {
      id: 102,
      title: 'Middle Backend Developer',
      companyName: 'Beta LLC',
      employmentType: 'Full-time',
      locationFormat: 'Hybrid',
      englishLevel: 'Intermediate',
      country: 'Ukraine',
      city: 'Lviv',
      minSalary: 2000,
      maxSalary: 2500,
      currency: 'USD',
      sourceUrl: 'https://example.com/job/102',
      publishedAt: '2026-12-13T00:00:00.000Z',
      matchedCoreCount: 0,
      totalCoreCount: 1,
      coreMatchRatio: 0,
    },
  ],
};

describe('Vacancies Analysis Frontend', () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it('loads analytics, dictionaries, and renders profile & vacancies in API order', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL) => {
      const url = String(input);
      if (url.endsWith('/api/analytics')) {
        return new Response(JSON.stringify(mockAnalytics), { status: 200 });
      }
      if (url.endsWith('/api/market/dictionaries')) {
        return new Response(JSON.stringify(mockDictionaries), { status: 200 });
      }
      if (url.endsWith('/api/market/profiles/1/2')) {
        return new Response(JSON.stringify(mockProfile), { status: 200 });
      }
      return new Response('Not found', { status: 404 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root.render(<App />);
    });

    expect(container.textContent).toContain('Vacancies Analysis');
    expect(container.textContent).toContain('12');
    expect(container.textContent).toContain('3200 USD');
    expect(container.textContent).toContain('9 / 12');

    const profSelect = container.querySelector('#profession-select') as HTMLSelectElement;
    const expSelect = container.querySelector('#experience-select') as HTMLSelectElement;

    await act(async () => {
      profSelect.value = '1';
      profSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });
    await act(async () => {
      expSelect.value = '2';
      expSelect.dispatchEvent(new Event('change', { bubbles: true }));
    });

    expect(container.textContent).toContain('TypeScript');
    expect(container.textContent).toContain('Docker');

    const titles = Array.from(container.querySelectorAll('.vacancy-card h4')).map(
      (el) => el.textContent,
    );
    expect(titles).toEqual(['Senior Node.js Engineer', 'Middle Backend Developer']);
  });

  it('renders empty state when no analytics snapshot exists', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (url.endsWith('/api/analytics')) {
          return new Response(
            JSON.stringify({
              ...mockAnalytics,
              snapshot: null,
              totalVacancies: 0,
              message: 'Аналітика ще не розрахована.',
            }),
            { status: 200 },
          );
        }
        return new Response(JSON.stringify(mockDictionaries), { status: 200 });
      }),
    );

    await act(async () => {
      root.render(<App />);
    });

    expect(container.textContent).toContain('Аналітика ще не розрахована.');
  });

  it('renders API error state and allows retrying', async () => {
    let fail = true;
    vi.stubGlobal(
      'fetch',
      vi.fn(async (input: RequestInfo | URL) => {
        const url = String(input);
        if (fail) {
          return new Response(JSON.stringify({ message: 'Сервер тимчасово недоступний' }), {
            status: 503,
          });
        }
        if (url.endsWith('/api/analytics')) {
          return new Response(JSON.stringify(mockAnalytics), { status: 200 });
        }
        return new Response(JSON.stringify(mockDictionaries), { status: 200 });
      }),
    );

    await act(async () => {
      root.render(<App />);
    });

    expect(container.textContent).toContain('Сервер тимчасово недоступний');

    fail = false;
    const retryBtn = container.querySelector('.error-box button') as HTMLButtonElement;
    await act(async () => {
      retryBtn.click();
    });

    expect(container.textContent).toContain('12');
  });

  it('triggers import and reloads data', async () => {
    const fetchMock = vi.fn(async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = String(input);
      if (url.endsWith('/api/ingestion/import') && init?.method === 'POST') {
        return new Response(JSON.stringify({ status: 'ok' }), { status: 201 });
      }
      if (url.endsWith('/api/analytics')) {
        return new Response(JSON.stringify(mockAnalytics), { status: 200 });
      }
      return new Response(JSON.stringify(mockDictionaries), { status: 200 });
    });
    vi.stubGlobal('fetch', fetchMock);

    await act(async () => {
      root.render(<App />);
    });

    const importBtn = container.querySelector('.btn-primary') as HTMLButtonElement;
    await act(async () => {
      importBtn.click();
    });

    expect(fetchMock).toHaveBeenCalledWith(
      '/api/ingestion/import',
      expect.objectContaining({ method: 'POST' }),
    );
    expect(container.textContent).toContain('Імпорт успішно виконано. Дані оновлено.');
  });
});
