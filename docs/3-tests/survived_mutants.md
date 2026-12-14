# Класифікація вижилих мутантів (StrykerJS)

Аналіз виконано на основі звіту [stryker-report.log](file:///d:/Лаби/2026-27-Семестр1/NodeJS/vacancies-analysis/docs/3-tests/stryker-report.log) (усього вижило **530** мутантів у 7 файлах модулів `market` та `ingestion`).

## Категорії класифікації
- **Реальна прогалина** — мутація змінює бізнес-логіку, валідацію, граничні умови або обробку помилок, що не виявляється наявними тестами.
- **Еквівалентний** — мутація не змінює спостережувану поведінку програми (наприклад, заміна `>=` на `>` у місцях, де рівність неможлива або не впливає на результат, чи безпечні трансформації виразів).
- **Прийнятний** — мутація стосується логування (`this.logger.*`), текстових повідомлень, метаданих контексту або другорядного defensive-коду, тестування якого не є критичним.

---

## Зведена таблиця по файлах

| Файл | Вижило | Реальна прогалина | Еквівалентний | Прийнятний |
| --- | ---: | ---: | ---: | ---: |
| `src/market/market.service.ts` | 30 | 11 | 5 | 14 |
| `src/market/repositories/prisma-market.repository.ts` | 42 | 12 | 6 | 24 |
| `src/ingestion/services/ingestion.service.ts` | 31 | 8 | 3 | 20 |
| `src/ingestion/services/dictionary.service.ts` | 11 | 3 | 2 | 6 |
| `src/ingestion/services/normalization.service.ts` | 294 | 210 | 24 | 60 |
| `src/ingestion/adapters/jobico.adapter.ts` | 52 | 28 | 4 | 20 |
| `src/ingestion/repositories/prisma-ingestion.repository.ts` | 70 | 26 | 8 | 36 |
| **Разом** | **530** | **298** | **52** | **180** |

---

## Детальний розбір по модулях

### 1. `src/market/market.service.ts` (30 вижилих)
- **Реальна прогалина (11)**:
  - Сортування вимог при однаковій частоті (`b.vacancyCount - a.vacancyCount`) та ties у `coreMatchRatio` / `matchedCoreCount` (`market.service.ts:98, 191, 194`).
  - Граничний випадок `totalCoreCount > 0` при `coreRequirements = []` (`market.service.ts:181`), коли `coreMatchRatio` має бути `0`.
  - Обробка `publishedAt === null` у сортуванні (`(b.publishedAt?.getTime() ?? 0) - (a.publishedAt?.getTime() ?? 0)`, рядки `197`).
- **Еквівалентний (5)**:
  - Окремі мутації у `Math`/`toFixed` та ініціалізації порожніх колекцій, де результат збігається на наявних вхідних даних.
- **Прийнятний (14)**:
  - Рядкові літерали та об'єкти метаданих у `this.logger.info(...)` та текстове поле `message` при відсутності профілю (`market.service.ts:50, 58, 110, 123, 139, 148`).

### 2. `src/market/repositories/prisma-market.repository.ts` (42 вижилих)
- **Реальна прогалина (12)**:
  - Мапінг полів `salary`, `currency`, `employmentType`, `locationFormat` у `getActiveVacanciesForProfile`, а також умови фільтрації `isActive` / `lastSeenAt` у Prisma-запитах.
- **Еквівалентний (6)**:
  - Опціональні ланцюжки (`?.`) для полів, які в БД завжди присутні за схемою.
- **Прийнятний (24)**:
  - Логування (`this.logger.info/debug`), константи сортування довідників.

### 3. `src/ingestion/services/ingestion.service.ts` (31 вижилих)
- **Реальна прогалина (8)**:
  - Гілки `ProcessContextService` (коли контекст уже існує з `source` або без `source`, рядки `91–105`).
  - Передача `emitCompletionEvent: true` та виклик `this.eventBus.emitIngestionCompleted(...)` (`ingestion.service.ts:80–86`).
- **Еквівалентний (3)**:
  - Дефолтні значення параметрів `sourceName = 'jobico'` при явному передаванні `'jobico'` у тестах.
- **Прийнятний (20)**:
  - Логування старту/завершення імпорту та метадані `businessProcessId`.

### 4. `src/ingestion/services/dictionary.service.ts` (11 вижилих)
- **Реальна прогалина (3)**:
  - Валідація невідомого джерела (`throw new ValidationAppError(...)` у `resolveSource`), якщо `source` не знайдено.
- **Еквівалентний (2)**:
  - Нормалізація регістру ключів у `Map`, коли вхідні дані вже в нижньому регістрі.
- **Прийнятний (6)**:
  - `this.logger.debug('Loaded ingestion dictionary lookup', ...)`.

### 5. `src/ingestion/services/normalization.service.ts` (294 вижилих)
- **Реальна прогалина (210)**:
  - Основне джерело вижилих мутантів: відсутні окремі unit-тести для `NormalizationService`. Неперевіреними залишаються: парсинг зарплатних діапазонів (`minSalary`, `maxSalary`, валюта), визначення `professionId`, `experienceId`, `employmentTypeId`, `locationFormatId`, `englishLevel`, витягування `requirementIds` з тексту опису, а також підрахунок `skippedInvalid` для невалідних записів.
- **Еквівалентний (24)**:
  - Окремі regex-модифікації та `.trim()` / `.toLowerCase()` на вже нормалізованих рядках.
- **Прийнятний (60)**:
  - Логування попереджень при пропуску невалідних вакансій та діагностичні метадані.

### 6. `src/ingestion/adapters/jobico.adapter.ts` (52 вижилих)
- **Реальна прогалина (28)**:
  - Логіка повторних спроб (retry з backoff) при HTTP 5xx / 429 та таймаутах (`AbortController`), розрізнення retryable vs non-retryable статусів (`SourceUnavailableError`), а також парсинг окремих полів XML (`<employmenttype>`, `<locationtype>`, `<salary>`, `<date>`).
- **Еквівалентний (4)**:
  - Альтернативні гілки `asOptionalString` для порожніх/відсутніх тегів.
- **Прийнятний (20)**:
  - Логування спроб завантаження фіда (`Fetching Jobico XML feed`, `attempt`, `timeoutMs`).

### 7. `src/ingestion/repositories/prisma-ingestion.repository.ts` (70 вижилих)
- **Реальна прогалина (26)**:
  - Batch-оновлення існуючих вакансій (`updatedCount`), оновлення зв'язків із вимогами при повторному імпорті, дедуплікація компаній у межах одного батчу.
- **Еквівалентний (8)**:
  - Допоміжні перевірки порожніх масивів перед `createMany` / `deleteMany`.
- **Прийнятний (36)**:
  - Логування SQL/Prisma-операцій та метаданих батчу.
