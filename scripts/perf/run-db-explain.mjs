import fs from 'node:fs';
import path from 'node:path';
import pg from 'pg';

const ROOT = process.cwd();
const PERF_DIR = path.join(ROOT, 'scripts', 'perf');

function loadDatabaseUrl() {
  if (process.env.DATABASE_URL) return process.env.DATABASE_URL;
  const envPath = path.join(ROOT, 'apps', 'backend', '.env');
  const content = fs.readFileSync(envPath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const m = line.match(/^DATABASE_URL\s*=\s*"?([^"]+)"?/);
    if (m) return m[1];
  }
  throw new Error('DATABASE_URL not found');
}

const QUERIES = [
  {
    name: 'analytics_recent_vacancies',
    sql: `SELECT id, "professionId", "experienceId", "createdAt" FROM "Vacancy" WHERE "createdAt" >= NOW() - INTERVAL '30 days'`,
  },
  {
    name: 'market_dictionaries_professions',
    sql: `SELECT id, name FROM "Profession" ORDER BY name ASC`,
  },
  {
    name: 'market_profile_vacancies',
    sql: `SELECT v.id, v.title, v."createdAt" FROM "Vacancy" v WHERE v."professionId" = 1 AND v."experienceId" = 1 ORDER BY v."createdAt" DESC LIMIT 50`,
  },
  {
    name: 'market_profile_requirements',
    sql: `SELECT r.name, COUNT(*)::int AS cnt FROM "VacancyRequirement" vr JOIN "Requirement" r ON r.id = vr."requirementId" JOIN "Vacancy" v ON v.id = vr."vacancyId" WHERE v."professionId" = 1 AND v."experienceId" = 1 GROUP BY r.name ORDER BY cnt DESC LIMIT 20`,
  },
];

async function main() {
  const client = new pg.Client({ connectionString: loadDatabaseUrl() });
  await client.connect();

  try {
    const tablesRes = await client.query(
      `SELECT schemaname, tablename FROM pg_tables WHERE schemaname NOT IN ('pg_catalog', 'information_schema') ORDER BY schemaname, tablename`,
    );
    console.log('Tables:', tablesRes.rows);
    const schema = tablesRes.rows[0]?.schemaname || 'public';
    await client.query(`SET search_path TO "${schema}", public`);
    const rowCounts = {};
    for (const row of tablesRes.rows) {
      const cntRes = await client.query(
        `SELECT COUNT(*)::int AS cnt FROM "${row.schemaname}"."${row.tablename}"`,
      );
      rowCounts[`${row.schemaname}.${row.tablename}`] = cntRes.rows[0].cnt;
    }

    const explains = {};
    for (const q of QUERIES) {
      const res = await client.query(`EXPLAIN (ANALYZE, BUFFERS) ${q.sql}`);
      explains[q.name] = {
        sql: q.sql,
        plan: res.rows.map((r) => r['QUERY PLAN']),
      };
    }

    const out = {
      timestamp: new Date().toISOString(),
      rowCounts,
      explains,
    };
    fs.writeFileSync(path.join(PERF_DIR, 'db-explain.json'), JSON.stringify(out, null, 2));
    console.log('Saved scripts/perf/db-explain.json');
  } finally {
    await client.end();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
