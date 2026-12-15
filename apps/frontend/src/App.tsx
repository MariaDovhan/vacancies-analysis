import { useCallback, useEffect, useState } from 'react';
import {
  AnalyticsSummaryResponse,
  fetchAnalytics,
  fetchDictionaries,
  fetchMarketProfile,
  MarketDictionaries,
  MarketProfileResponse,
  RankedVacancyItem,
  triggerImport,
} from './api/vacanciesApi';
import './App.css';

function formatDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return iso;
  return date.toLocaleDateString('uk-UA');
}

function extractCurrencyFromGroup(group: string): string {
  const match = group.match(/\b(USD|EUR|UAH|GBP|PLN)\b/i);
  return match ? ` ${match[1].toUpperCase()}` : '';
}

function formatVacancySalary(v: RankedVacancyItem): string {
  if (v.minSalary === null && v.maxSalary === null) return 'Не вказано';
  const currency = v.currency ? ` ${v.currency}` : '';
  if (v.minSalary !== null && v.maxSalary !== null) {
    return `${v.minSalary} – ${v.maxSalary}${currency}`;
  }
  return `${v.minSalary ?? v.maxSalary}${currency}`;
}

function formatLocation(v: RankedVacancyItem): string {
  const parts = [v.city, v.country, v.locationFormat].filter(Boolean);
  return parts.length > 0 ? parts.join(', ') : 'Не вказано';
}

export default function App() {
  const [analytics, setAnalytics] = useState<AnalyticsSummaryResponse | null>(null);
  const [dictionaries, setDictionaries] = useState<MarketDictionaries | null>(null);
  const [overviewLoading, setOverviewLoading] = useState(true);
  const [overviewError, setOverviewError] = useState<string | null>(null);

  const [selectedProfessionId, setSelectedProfessionId] = useState<number | ''>('');
  const [selectedExperienceId, setSelectedExperienceId] = useState<number | ''>('');

  const [profile, setProfile] = useState<MarketProfileResponse | null>(null);
  const [profileLoading, setProfileLoading] = useState(false);
  const [profileError, setProfileError] = useState<string | null>(null);

  const [importing, setImporting] = useState(false);
  const [importStatus, setImportStatus] = useState<string | null>(null);

  const loadOverview = useCallback(async () => {
    setOverviewLoading(true);
    setOverviewError(null);
    try {
      const [analyticsData, dictData] = await Promise.all([fetchAnalytics(), fetchDictionaries()]);
      setAnalytics(analyticsData);
      setDictionaries(dictData);
    } catch (err) {
      setOverviewError(err instanceof Error ? err.message : 'Не вдалося завантажити аналітику.');
    } finally {
      setOverviewLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview]);

  const loadProfile = useCallback(async (professionId: number, experienceId: number) => {
    setProfileLoading(true);
    setProfileError(null);
    try {
      const data = await fetchMarketProfile(professionId, experienceId);
      setProfile(data);
    } catch (err) {
      setProfileError(err instanceof Error ? err.message : 'Не вдалося завантажити профіль.');
      setProfile(null);
    } finally {
      setProfileLoading(false);
    }
  }, []);

  useEffect(() => {
    if (selectedProfessionId !== '' && selectedExperienceId !== '') {
      void loadProfile(selectedProfessionId, selectedExperienceId);
    } else {
      setProfile(null);
      setProfileError(null);
    }
  }, [selectedProfessionId, selectedExperienceId, loadProfile]);

  const handleImport = async () => {
    setImporting(true);
    setImportStatus(null);
    try {
      await triggerImport();
      setImportStatus('Імпорт успішно виконано. Дані оновлено.');
      await loadOverview();
      if (selectedProfessionId !== '' && selectedExperienceId !== '') {
        await loadProfile(selectedProfessionId, selectedExperienceId);
      }
    } catch (err) {
      setImportStatus(err instanceof Error ? err.message : 'Помилка під час запуску імпорту.');
    } finally {
      setImporting(false);
    }
  };

  return (
    <div className="app-shell">
      <header className="app-header">
        <div>
          <h1>Vacancies Analysis</h1>
          <p className="subtitle">Аналітика ринку праці, профілі вимог та ранжовані вакансії</p>
        </div>
        <div className="header-actions">
          <button
            type="button"
            className="btn-primary"
            onClick={() => void handleImport()}
            disabled={importing}
          >
            {importing ? 'Імпортування...' : 'Оновити дані (імпорт)'}
          </button>
        </div>
      </header>

      {importStatus && (
        <div className="status-banner" role="status">
          {importStatus}
        </div>
      )}

      <main className="main-content">
        <section aria-labelledby="overview-heading" className="panel">
          <h2 id="overview-heading">Загальна аналітика ринку</h2>

          {overviewLoading && <p role="status">Завантаження аналітики...</p>}

          {!overviewLoading && overviewError && (
            <div className="error-box" role="alert">
              <p>{overviewError}</p>
              <button type="button" className="btn-secondary" onClick={() => void loadOverview()}>
                Повторити запит
              </button>
            </div>
          )}

          {!overviewLoading && !overviewError && analytics && (
            <>
              {!analytics.snapshot || analytics.totalVacancies === 0 ? (
                <p className="empty-state">
                  {analytics.message ?? 'Дані аналітики відсутні. Запустіть імпорт вакансій.'}
                </p>
              ) : (
                <div className="overview-grid">
                  <div className="kpi-row">
                    <div className="kpi-card">
                      <span className="kpi-label">Усього активних вакансій</span>
                      <strong className="kpi-value">{analytics.totalVacancies}</strong>
                    </div>
                    <div className="kpi-card">
                      <span className="kpi-label">Дата розрахунку</span>
                      <strong className="kpi-value">
                        {formatDate(analytics.snapshot.calculatedAt)}
                      </strong>
                    </div>
                    <div className="kpi-card">
                      <span className="kpi-label">Період аналітики</span>
                      <strong className="kpi-value">
                        {formatDate(analytics.snapshot.periodStart)} –{' '}
                        {formatDate(analytics.snapshot.periodEnd)}
                      </strong>
                    </div>
                  </div>

                  <div className="stats-columns">
                    <div className="stat-block">
                      <h3>За професіями</h3>
                      <ul className="bar-list">
                        {analytics.byProfession.map((item) => (
                          <li key={item.profession} className="bar-item">
                            <span>{item.profession}</span>
                            <strong>{item.count}</strong>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="stat-block">
                      <h3>За професіями та досвідом</h3>
                      <ul className="bar-list">
                        {analytics.byProfessionExperience.map((item) => (
                          <li key={item.group} className="bar-item">
                            <span>{item.group}</span>
                            <strong>{item.count}</strong>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="stat-block">
                      <h3>Формат роботи</h3>
                      <ul className="bar-list">
                        {analytics.locationFormatDistribution.map((item) => (
                          <li key={item.locationFormat} className="bar-item">
                            <span>{item.locationFormat}</span>
                            <strong>{item.count}</strong>
                          </li>
                        ))}
                      </ul>
                    </div>

                    <div className="stat-block">
                      <h3>Рівень англійської</h3>
                      <ul className="bar-list">
                        {analytics.englishLevelDistribution.map((item) => (
                          <li key={item.englishLevel} className="bar-item">
                            <span>{item.englishLevel}</span>
                            <strong>{item.count}</strong>
                          </li>
                        ))}
                      </ul>
                    </div>
                  </div>

                  <div className="stat-block">
                    <h3>Зарплатні показники</h3>
                    <div className="table-wrap">
                      <table>
                        <thead>
                          <tr>
                            <th>Група</th>
                            <th>Середня</th>
                            <th>Медіана</th>
                            <th>Із зарплатою / Усього</th>
                          </tr>
                        </thead>
                        <tbody>
                          {analytics.salaryByProfession.map((row) => {
                            const cur = extractCurrencyFromGroup(row.group);
                            return (
                              <tr key={row.group}>
                                <td>{row.group}</td>
                                <td>
                                  {row.averageSalary}
                                  {cur}
                                </td>
                                <td>
                                  {row.medianSalary}
                                  {cur}
                                </td>
                                <td>
                                  {row.salaryVacancyCount} / {row.totalVacancyCount}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                </div>
              )}
            </>
          )}
        </section>

        <section aria-labelledby="profile-heading" className="panel">
          <h2 id="profile-heading">Профіль вимог та вакансії</h2>

          <div className="selectors">
            <div className="field">
              <label htmlFor="profession-select">Професія</label>
              <select
                id="profession-select"
                value={selectedProfessionId}
                onChange={(e) =>
                  setSelectedProfessionId(e.target.value ? Number(e.target.value) : '')
                }
                disabled={!dictionaries || dictionaries.professions.length === 0}
              >
                <option value="">Оберіть професію</option>
                {dictionaries?.professions.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>
            </div>

            <div className="field">
              <label htmlFor="experience-select">Рівень досвіду</label>
              <select
                id="experience-select"
                value={selectedExperienceId}
                onChange={(e) =>
                  setSelectedExperienceId(e.target.value ? Number(e.target.value) : '')
                }
                disabled={!dictionaries || dictionaries.experiences.length === 0}
              >
                <option value="">Оберіть рівень досвіду</option>
                {dictionaries?.experiences.map((exp) => (
                  <option key={exp.id} value={exp.id}>
                    {exp.name}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {selectedProfessionId === '' || selectedExperienceId === '' ? (
            <p className="empty-state">
              Оберіть професію та рівень досвіду, щоб переглянути профіль вимог і вакансії.
            </p>
          ) : profileLoading ? (
            <p role="status">Завантаження профілю та вакансій...</p>
          ) : profileError ? (
            <div className="error-box" role="alert">
              <p>{profileError}</p>
              <button
                type="button"
                className="btn-secondary"
                onClick={() => void loadProfile(selectedProfessionId, selectedExperienceId)}
              >
                Повторити запит
              </button>
            </div>
          ) : profile ? (
            <div className="profile-content">
              <div className="requirements-grid">
                <div className="stat-block">
                  <h3>Основні вимоги (&gt; 30%)</h3>
                  {profile.coreRequirements.length === 0 ? (
                    <p className="empty-state">Основні вимоги відсутні.</p>
                  ) : (
                    <ul className="tag-list">
                      {profile.coreRequirements.map((req) => (
                        <li key={req.requirementId} className="tag tag-core">
                          <span>{req.name}</span>
                          <strong>{Math.round(req.frequency * 100)}%</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>

                <div className="stat-block">
                  <h3>Додаткові вимоги</h3>
                  {profile.additionalRequirements.length === 0 ? (
                    <p className="empty-state">Додаткові вимоги відсутні.</p>
                  ) : (
                    <ul className="tag-list">
                      {profile.additionalRequirements.map((req) => (
                        <li key={req.requirementId} className="tag">
                          <span>{req.name}</span>
                          <strong>{Math.round(req.frequency * 100)}%</strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              </div>

              <div className="stat-block">
                <h3>Ранжовані вакансії ({profile.vacancies.length})</h3>
                {profile.vacancies.length === 0 ? (
                  <p className="empty-state">
                    {profile.message ?? 'Вакансій для обраної комбінації не знайдено.'}
                  </p>
                ) : (
                  <ul className="vacancy-list">
                    {profile.vacancies.map((v) => (
                      <li key={v.id} className="vacancy-card">
                        <div className="vacancy-header">
                          <h4>{v.title}</h4>
                          <span className="match-badge">
                            Збіг: {v.matchedCoreCount}/{v.totalCoreCount} (
                            {Math.round(v.coreMatchRatio * 100)}%)
                          </span>
                        </div>
                        <p className="vacancy-meta">
                          <span>{v.companyName}</span> • <span>{formatLocation(v)}</span> •{' '}
                          <span>{formatVacancySalary(v)}</span> •{' '}
                          <span>Опубліковано: {formatDate(v.publishedAt)}</span>
                        </p>
                        {v.sourceUrl && (
                          <a
                            href={v.sourceUrl}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="vacancy-link"
                          >
                            Відкрити першоджерело
                          </a>
                        )}
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            </div>
          ) : null}
        </section>
      </main>
    </div>
  );
}
