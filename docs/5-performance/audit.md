# Performance Audit (`5-performance`)

## 1. Базова лінія (Baseline)
- **Commit SHA (`git rev-parse HEAD` та `/version`):** `8e7a20e9ddb66bc4b857697399aea81ce1c70ea0`
- **Backend version:** `0.1.0`
- **Frontend version:** `0.1.0`
- **Database:** PostgreSQL 17 (`vacancies-analysis-postgres`, port 5435)
- **Прогрів:** 10s (1 VU) перед контрольними повторами.

## 2. Команди для відтворення
- `npm run load` — запуск базових k6-тестів (`smoke_1vu_1m`, `load_5vu_5m`, `stress_5_to_10vu` по 3 повтори).
- `npm run profile` — запуск `--cpu-prof` та `--heap-prof` профілювання для кожного сценарію.

## 3. Результати k6 (Baseline)

### Сценарій `smoke_1vu_1m`

| Повтор | Тривалість (ms) | Запити | Помилки | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | CPU Avg (%) | CPU Peak (%) | RAM Avg (MB) | RAM Peak (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 61543 | 263 | 0 | 18.34 | 49.56 | 2161.43 | 2251.65 | 13.71 | 85.79 | 156.79 | 186.12 |
| 2 | 61029 | 272 | 0 | 16.42 | 58.11 | 1716.84 | 2196.83 | 11.04 | 59.74 | 207.51 | 241.6 |
| 3 | 61682 | 275 | 0 | 16.97 | 53.73 | 1823.50 | 1889.63 | 9.81 | 67.88 | 233.46 | 237.18 |

**Агрегація (min / median / max / spread):**
- `p50`: min=16.42, median=16.97, max=18.34, spread=1.92
- `p95`: min=49.56, median=53.73, max=58.11, spread=8.55
- `p99`: min=1716.84, median=1823.50, max=2161.43, spread=444.59
- `reqs`: min=263.00, median=272.00, max=275.00, spread=12.00
- `errors`: min=0.00, median=0.00, max=0.00, spread=0.00

### Сценарій `load_5vu_5m`

| Повтор | Тривалість (ms) | Запити | Помилки | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | CPU Avg (%) | CPU Peak (%) | RAM Avg (MB) | RAM Peak (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 301407 | 7000 | 0 | 33.59 | 95.38 | 174.05 | 2234.45 | 24.56 | 89.53 | 242.85 | 252.87 |
| 2 | 301261 | 7436 | 0 | 24.58 | 71.18 | 117.60 | 2002.74 | 19.96 | 73.83 | 243.17 | 250.54 |
| 3 | 301764 | 7135 | 0 | 31.08 | 78.63 | 128.30 | 2169.44 | 22.04 | 92.65 | 239.09 | 248.68 |

**Агрегація (min / median / max / spread):**
- `p50`: min=24.58, median=31.08, max=33.59, spread=9.01
- `p95`: min=71.18, median=78.63, max=95.38, spread=24.20
- `p99`: min=117.60, median=128.30, max=174.05, spread=56.45
- `reqs`: min=7000.00, median=7135.00, max=7436.00, spread=436.00
- `errors`: min=0.00, median=0.00, max=0.00, spread=0.00

### Сценарій `stress_5_to_10vu`

| Повтор | Тривалість (ms) | Запити | Помилки | p50 (ms) | p95 (ms) | p99 (ms) | Max (ms) | CPU Avg (%) | CPU Peak (%) | RAM Avg (MB) | RAM Peak (MB) |
|---|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|---:|
| 1 | 331521 | 10398 | 0 | 31.76 | 101.68 | 156.27 | 2509.30 | 27.17 | 76.62 | 282.27 | 355.39 |
| 2 | 331145 | 10025 | 0 | 39.50 | 115.81 | 178.61 | 2420.04 | 26.03 | 71.73 | 347.28 | 362.76 |
| 3 | 330972 | 10155 | 0 | 38.70 | 112.97 | 160.33 | 2364.71 | 26.33 | 98.45 | 296.91 | 348.43 |

**Агрегація (min / median / max / spread):**
- `p50`: min=31.76, median=38.70, max=39.50, spread=7.74
- `p95`: min=101.68, median=112.97, max=115.81, spread=14.13
- `p99`: min=156.27, median=160.33, max=178.61, spread=22.34
- `reqs`: min=10025.00, median=10155.00, max=10398.00, spread=373.00
- `errors`: min=0.00, median=0.00, max=0.00, spread=0.00

## 4. Frontend: Lighthouse CLI та Web Vitals

Версія збірки: `0.1.0`, SHA: `8e7a20e9ddb66bc4b857697399aea81ce1c70ea0`

### Сторінка `main` (`mobile`)

| Повтор | Score | LCP (ms) | CLS | TBT (ms) | FCP (ms) |
|---|---:|---:|---:|---:|---:|
| 1 | 97 | 2194.3 | 0.0371 | 0.0 | 2194.3 |
| 2 | 90 | 2958.6 | 0.0371 | 12.0 | 2958.6 |
| 3 | 87 | 3185.6 | 0.0371 | 18.3 | 3185.6 |

### Сторінка `main` (`desktop`)

| Повтор | Score | LCP (ms) | CLS | TBT (ms) | FCP (ms) |
|---|---:|---:|---:|---:|---:|
| 1 | 73 | 2563.4 | 0.0151 | 0.0 | 2563.4 |
| 2 | 66 | 3113.1 | 0.0151 | 100.9 | 3113.1 |
| 3 | 66 | 3254.8 | 0.0151 | 0.0 | 3254.8 |

### Сторінка `profile` (`mobile`)

| Повтор | Score | LCP (ms) | CLS | TBT (ms) | FCP (ms) |
|---|---:|---:|---:|---:|---:|
| 1 | 97 | 2136.2 | 0.0371 | 0.0 | 2136.2 |
| 2 | 94 | 2503.4 | 0.0371 | 0.0 | 2503.4 |
| 3 | 96 | 2236.3 | 0.0371 | 0.0 | 2236.3 |

### Сторінка `profile` (`desktop`)

| Повтор | Score | LCP (ms) | CLS | TBT (ms) | FCP (ms) |
|---|---:|---:|---:|---:|---:|
| 1 | 78 | 2161.1 | 0.0151 | 0.0 | 2161.1 |
| 2 | 80 | 2023.6 | 0.0151 | 0.0 | 2023.6 |
| 3 | 69 | 2912.1 | 0.0151 | 0.0 | 2912.1 |

### Web-vitals (головна сторінка + вибір спеціалізації та досвіду)
- LCP: 624.00 (good)
- INP: 80.00 (good)
- CLS: 0.45 (poor)

## 5. Профілювання Backend (`--cpu-prof` та `--heap-prof`)

### Сценарій `smoke_1vu_1m`
- **Тривалість:** 61763 ms (61.76 s) | **CPU-час:** 14.09 s (22.8%) | **Очікування I/O / idle:** 47.67 s (77.2%)
- **CPU Avg/Peak:** 22.57% / 94.36% | **RAM Avg/Peak:** 164.88 MB / 205.32 MB
- **Файли:** `scripts/perf/profile-smoke_1vu_1m.cpuprofile`, `scripts/perf/profile-smoke_1vu_1m.heapprofile`

**Топ функцій за CPU (`smoke_1vu_1m`):**
- `(idle) (native)` — 4638 (66.3%)
- `readFileUtf8 (native)` — 568 (8.1%)
- `open (native)` — 221 (3.2%)
- `wrapSafe (loader)` — 172 (2.5%)
- `internalModuleStat (native)` — 93 (1.3%)

**Топ функцій за Heap (`smoke_1vu_1m`):**
- `readFileSync (node:fs)` — 7655.0 KB
- `wrapSafe (loader)` — 7648.3 KB
- `(anonymous) (loader)` — 3019.4 KB
- `#u (client.js)` — 2705.6 KB
- `#onMessage (node:inspector)` — 2351.4 KB

### Сценарій `load_5vu_5m`
- **Тривалість:** 301998 ms (302.00 s) | **CPU-час:** 100.16 s (33.2%) | **Очікування I/O / idle:** 201.84 s (66.8%)
- **CPU Avg/Peak:** 32.91% / 114.33% | **RAM Avg/Peak:** 312.83 MB / 405.52 MB
- **Файли:** `scripts/perf/profile-load_5vu_5m.cpuprofile`, `scripts/perf/profile-load_5vu_5m.heapprofile`

**Топ функцій за CPU (`load_5vu_5m`):**
- `(idle) (native)` — 3911 (54.5%)
- `readFileUtf8 (native)` — 666 (9.3%)
- `open (native)` — 220 (3.1%)
- `wrapSafe (loader)` — 200 (2.8%)
- `internalModuleStat (native)` — 117 (1.6%)

**Топ функцій за Heap (`load_5vu_5m`):**
- `readFileSync (node:fs)` — 7519.5 KB
- `wrapSafe (loader)` — 7199.7 KB
- `(anonymous) (loader)` — 2759.0 KB
- `#u (client.js)` — 2192.6 KB
- `#onMessage (node:inspector)` — 2135.7 KB

### Сценарій `stress_5_to_10vu`
- **Тривалість:** 330782 ms (330.78 s) | **CPU-час:** 103.83 s (31.4%) | **Очікування I/O / idle:** 226.95 s (68.6%)
- **CPU Avg/Peak:** 30.93% / 134.67% | **RAM Avg/Peak:** 377.04 MB / 423.79 MB
- **Файли:** `scripts/perf/profile-stress_5_to_10vu.cpuprofile`, `scripts/perf/profile-stress_5_to_10vu.heapprofile`

**Топ функцій за CPU (`stress_5_to_10vu`):**
- `(idle) (native)` — 3564 (49.1%)
- `readFileUtf8 (native)` — 591 (8.1%)
- `open (native)` — 210 (2.9%)

**Топ функцій за Heap (`stress_5_to_10vu`):**
- `wrapSafe (loader)` — 7729.1 KB
- `readFileSync (node:fs)` — 7519.5 KB

### Окреме вимірювання завантаження фіду та запитів до БД
- **Завантаження XML-фіду (`JOBICO_FEED_URL`):** `637.28 ms` (виміряно через `fetch` у `measureIoBreakdown()`).
- **Запити до БД (`PostgreSQL 17`):** детальні таймінги наведені нижче у секції 6 (`EXPLAIN (ANALYZE, BUFFERS)`).
- У `scripts/perf/run-profile.mjs` додано `measureIoBreakdown()`, яка окремо заміряє `feedFetchMs` та `dbQueriesMs` (`analytics`, `dictionaries`, `profile`).

## 6. База даних PostgreSQL (`EXPLAIN (ANALYZE, BUFFERS)`)

### Кількість рядків у таблицях

| Таблиця | Рядків |
|---|---:|
| `local.AnalyticsMetric` | 194240 |
| `local.AnalyticsSnapshot` | 5790 |
| `local.Company` | 185 |
| `local.Currency` | 3 |
| `local.EmploymentType` | 2 |
| `local.Experience` | 5 |
| `local.LocationFormat` | 3 |
| `local.MarketProfile` | 36721 |
| `local.MarketProfileRequirement` | 153367 |
| `local.Profession` | 16 |
| `local.Requirement` | 42 |
| `local.RequirementAlias` | 79 |
| `local.Source` | 1 |
| `local.Vacancy` | 229 |
| `local.VacancyRequirement` | 404 |
| `local.VacancySourceRecord` | 315 |
| `local._prisma_migrations` | 1 |

### Плани виконання (`EXPLAIN (ANALYZE, BUFFERS)`)

#### `analytics_recent_vacancies`
```sql
SELECT id, "professionId", "experienceId", "createdAt" FROM "Vacancy" WHERE "createdAt" >= NOW() - INTERVAL '30 days'
```
```text
Seq Scan on "Vacancy"  (cost=0.00..32.01 rows=229 width=20) (actual time=0.014..0.154 rows=229 loops=1)
  Filter: ("createdAt" >= (now() - '30 days'::interval))
  Buffers: shared hit=28
Planning:
  Buffers: shared hit=13
Planning Time: 0.269 ms
Execution Time: 0.183 ms
```

#### `market_dictionaries_professions`
```sql
SELECT id, name FROM "Profession" ORDER BY name ASC
```
```text
Index Scan using "Profession_name_key" on "Profession"  (cost=0.15..67.20 rows=1270 width=36) (actual time=0.017..0.021 rows=16 loops=1)
  Buffers: shared hit=2
Planning:
  Buffers: shared hit=21
Planning Time: 0.223 ms
Execution Time: 0.047 ms
```

#### `market_profile_vacancies`
```sql
SELECT v.id, v.title, v."createdAt" FROM "Vacancy" v WHERE v."professionId" = 1 AND v."experienceId" = 1 ORDER BY v."createdAt" DESC LIMIT 50
```
```text
Limit  (cost=17.99..18.00 rows=5 width=43) (actual time=0.207..0.213 rows=22 loops=1)
  Buffers: shared hit=6
  ->  Sort  (cost=17.99..18.00 rows=5 width=43) (actual time=0.204..0.207 rows=22 loops=1)
        Sort Key: "createdAt" DESC
        Sort Method: quicksort  Memory: 26kB
        Buffers: shared hit=6
        ->  Bitmap Heap Scan on "Vacancy" v  (cost=4.20..17.93 rows=5 width=43) (actual time=0.048..0.059 rows=22 loops=1)
              Recheck Cond: (("professionId" = 1) AND ("experienceId" = 1))
              Heap Blocks: exact=2
              Buffers: shared hit=3
              ->  Bitmap Index Scan on "Vacancy_professionId_experienceId_idx"  (cost=0.00..4.19 rows=5 width=0) (actual time=0.030..0.031 rows=64 loops=1)
                    Index Cond: (("professionId" = 1) AND ("experienceId" = 1))
                    Buffers: shared hit=1
Planning:
  Buffers: shared hit=39
Planning Time: 0.801 ms
Execution Time: 0.334 ms
```

#### `market_profile_requirements`
```sql
SELECT r.name, COUNT(*)::int AS cnt FROM "VacancyRequirement" vr JOIN "Requirement" r ON r.id = vr."requirementId" JOIN "Vacancy" v ON v.id = vr."vacancyId" WHERE v."professionId" = 1 AND v."experienceId" = 1 GROUP BY r.name ORDER BY cnt DESC LIMIT 20
```
```text
Limit  (cost=28.27..28.29 rows=9 width=11) (actual time=0.646..0.651 rows=4 loops=1)
  Buffers: shared hit=164
  ->  Sort  (cost=28.27..28.29 rows=9 width=11) (actual time=0.644..0.648 rows=4 loops=1)
        Sort Key: ((count(*))::integer) DESC
        Sort Method: quicksort  Memory: 25kB
        Buffers: shared hit=164
        ->  GroupAggregate  (cost=27.95..28.13 rows=9 width=11) (actual time=0.556..0.575 rows=4 loops=1)
              Group Key: r.name
              Buffers: shared hit=161
              ->  Sort  (cost=27.95..27.97 rows=9 width=7) (actual time=0.541..0.550 rows=76 loops=1)
                    Sort Key: r.name
                    Sort Method: quicksort  Memory: 26kB
                    Buffers: shared hit=161
                    ->  Nested Loop  (cost=18.14..27.80 rows=9 width=7) (actual time=0.132..0.454 rows=76 loops=1)
                          Buffers: shared hit=158
                          ->  Hash Join  (cost=18.00..26.12 rows=9 width=4) (actual time=0.112..0.242 rows=76 loops=1)
                                Hash Cond: (vr."vacancyId" = v.id)
                                Buffers: shared hit=6
                                ->  Seq Scan on "VacancyRequirement" vr  (cost=0.00..7.04 rows=404 width=8) (actual time=0.014..0.059 rows=404 loops=1)
                                      Buffers: shared hit=3
                                ->  Hash  (cost=17.93..17.93 rows=5 width=4) (actual time=0.066..0.067 rows=22 loops=1)
                                      Buckets: 1024  Batches: 1  Memory Usage: 9kB
                                      Buffers: shared hit=3
                                      ->  Bitmap Heap Scan on "Vacancy" v  (cost=4.20..17.93 rows=5 width=4) (actual time=0.042..0.050 rows=22 loops=1)
                                            Recheck Cond: (("professionId" = 1) AND ("experienceId" = 1))
                                            Heap Blocks: exact=2
                                            Buffers: shared hit=3
                                            ->  Bitmap Index Scan on "Vacancy_professionId_experienceId_idx"  (cost=0.00..4.19 rows=5 width=0) (actual time=0.028..0.029 rows=64 loops=1)
                                                  Index Cond: (("professionId" = 1) AND ("experienceId" = 1))
                                                  Buffers: shared hit=1
                          ->  Index Scan using "Requirement_pkey" on "Requirement" r  (cost=0.14..0.19 rows=1 width=11) (actual time=0.002..0.002 rows=1 loops=76)
                                Index Cond: (id = vr."requirementId")
                                Buffers: shared hit=152
Planning:
  Buffers: shared hit=63 read=5
Planning Time: 20.103 ms
Execution Time: 0.984 ms
```

## 7. Артефакти
- [load-summary.json](file:///d:/Лаби/2026-27-Семестр1/NodeJS/vacancies-analysis/scripts/perf/load-summary.json)
- [lighthouse-summary.json](file:///d:/Лаби/2026-27-Семестр1/NodeJS/vacancies-analysis/scripts/perf/lighthouse-summary.json)
- [profile-summary.json](file:///d:/Лаби/2026-27-Семестр1/NodeJS/vacancies-analysis/scripts/perf/profile-summary.json)
- [db-explain.json](file:///d:/Лаби/2026-27-Семестр1/NodeJS/vacancies-analysis/scripts/perf/db-explain.json)


## Висновок:
Найвиразніший bottleneck - імпорт: у 5 VU його p50 становить 1.51-1.82с, p95 - 1.89-2.06с, максимум - 2.23с; під стресом максимум сягає 2.51с. Для GET профілю вакансій p95 становить 86.8-112.2мс під 5 VU та 125.9-140.3мс під стресом. Отже, імпорт помітно повільніший за інші API-сценарії за результатами k6.

БД не виглядає головним вузьким місцем у виміряних запитах, адже наведені EXPLAIN ANALYZE виконуються за 0.047–0.984мс. Ймовірна значна частина затримки імпорту через очікування зовнішнього фіду та послідовність етапів імпорту. Окреме вимірювання фетчу фіду займає 637.28мс. Це робить зовнішній фід імовірним джерелом затримки.

Профайли не виявляють очевидної CPU-інтенсивної бізнес-функції: середній CPU - 22.6-32.9%, серед найчастіших функцій - idle, читання файлів і завантаження модулів. Пікова RAM у профільному stress-прогоні - близько 424 МБ; явного домінантного heap-вузла з бізнес-логіки не видно. Отже, дані швидше за все вказують на очікування I/O, але не доводять його без повного поетапного вимірювання.

Тому ingestion — найкращий кандидат для винесення за latency та чіткою межею бізнес-логіки.

Найпомітніший frontend-недолік - CLS 0.45 (poor).

Базова бібліотека не знає реалізацій завдяки інверсії залежностей: вона залежить лише від типізованих інтерфейсів портів і отримує їхні реалізації через DI.