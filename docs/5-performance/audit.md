# Performance Audit (`5-performance`)

## 1. Реалізовані компоненти
- **Web Vitals (`apps/frontend/src/vitals.ts`):** підключено `web-vitals` для збору `LCP`, `INP`, `CLS` у браузері (`window.__WEB_VITALS__` та логування в консоль).
- **k6 сценарії (`scripts/perf/k6-scenarios.js`):**
  - Загальна аналітика (`GET /api/analytics`)
  - Довідники (`GET /api/market/dictionaries`)
  - Профіль вимог та ранжовані вакансії (`GET /api/market/profiles/:professionId/:experienceId`)
  - Фонове оновлення (`POST /api/ingestion/import`)
  - Змішане навантаження (`smoke_1vu_1m`, `load_5vu_5m`, `stress_5_to_10vu`).

## 2. Команди для відтворення вимірювань

### k6 (навантаження API)
```bash
k6 run -e BASE_URL=http://localhost:3000 -e MODE=smoke_1vu_1m scripts/perf/k6-scenarios.js
k6 run -e BASE_URL=http://localhost:3000 -e MODE=load_5vu_5m scripts/perf/k6-scenarios.js
k6 run -e BASE_URL=http://localhost:3000 -e MODE=stress_5_to_10vu scripts/perf/k6-scenarios.js
```

### Node.js CPU & Heap Profiling
```bash
node --cpu-prof --heap-prof --cpu-prof-dir=scripts/perf --heap-prof-dir=scripts/perf apps/backend/dist/main.js
```
Отримані `.cpuprofile` та `.heapprofile` файли аналізуються через Chrome DevTools (вкладки **Performance** та **Memory**).

### PostgreSQL EXPLAIN (ANALYZE, BUFFERS)
```sql
EXPLAIN (ANALYZE, BUFFERS)
SELECT id, "professionId", "experienceId", "lastSeenAt"
FROM "Vacancy"
WHERE "lastSeenAt" >= NOW() - INTERVAL '30 days';
```

### Lighthouse CLI (Frontend)
```bash
npx lighthouse http://localhost:4173 --preset=perf --form-factor=mobile --output=json --output-path=scripts/perf/lighthouse-mobile.json
npx lighthouse http://localhost:4173 --preset=perf --form-factor=desktop --screenEmulation.disabled --output=json --output-path=scripts/perf/lighthouse-desktop.json
```
