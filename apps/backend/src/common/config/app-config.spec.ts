import { describe, expect, it } from 'vitest';
import { loadAppConfig, validateDatabaseUrl } from './app-config';

describe('AppConfig validation', () => {
  it('accepts valid DATABASE_URL on non-forbidden port 5435', () => {
    const url = 'postgresql://postgres:postgres@127.0.0.1:5435/vacancies_local?schema=local';
    expect(validateDatabaseUrl(url)).toBe(url);

    const cfg = loadAppConfig({
      DATABASE_URL: url,
      PORT: '3000',
      USE_IN_MEMORY_DB: 'true',
      NODE_ENV: 'test',
    });
    expect(cfg.port).toBe(3000);
    expect(cfg.useInMemoryDb).toBe(true);
    expect(cfg.enableScheduler).toBe(false);
  });

  it('rejects missing or empty DATABASE_URL', () => {
    expect(() => validateDatabaseUrl(undefined)).toThrow(/required/i);
    expect(() => validateDatabaseUrl('   ')).toThrow(/required/i);
  });

  it('rejects forbidden local PostgreSQL ports 5432, 5433, 5434', () => {
    expect(() =>
      validateDatabaseUrl('postgresql://postgres:postgres@127.0.0.1:5432/vacancies_db'),
    ).toThrow(/5432/);
    expect(() =>
      validateDatabaseUrl('postgresql://postgres:postgres@localhost:5433/vacancies_db'),
    ).toThrow(/5433/);
    expect(() =>
      validateDatabaseUrl('postgresql://postgres:postgres@localhost:5434/vacancies_db'),
    ).toThrow(/5434/);
    expect(() =>
      validateDatabaseUrl('postgresql://postgres:postgres@localhost/vacancies_db'),
    ).toThrow(/5432/);
  });
});
