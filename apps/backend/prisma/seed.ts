/* eslint-disable @typescript-eslint/no-require-imports */
import type { PrismaClient } from '@prisma/client';
import type { SeedRequirementDefinition } from '../src/common/seed/dictionaries.seed';

const fs = require('node:fs') as typeof import('node:fs');
const path = require('node:path') as typeof import('node:path');
const { PrismaPg } = require('@prisma/adapter-pg') as typeof import('@prisma/adapter-pg');
const { PrismaClient: PrismaClientCtor } =
  require('@prisma/client') as typeof import('@prisma/client');
const { config: loadDotenv } = require('dotenv') as typeof import('dotenv');
const { Pool } = require('pg') as typeof import('pg');
const {
  SEED_CURRENCIES,
  SEED_EMPLOYMENT_TYPES,
  SEED_EXPERIENCES,
  SEED_LOCATION_FORMATS,
  SEED_PROFESSIONS,
  SEED_REQUIREMENTS,
  SEED_SOURCES,
} = require(path.resolve(__dirname, '../src/common/seed/dictionaries.seed.ts')) as {
  SEED_CURRENCIES: readonly string[];
  SEED_EMPLOYMENT_TYPES: readonly string[];
  SEED_EXPERIENCES: readonly string[];
  SEED_LOCATION_FORMATS: readonly string[];
  SEED_PROFESSIONS: readonly string[];
  SEED_REQUIREMENTS: readonly SeedRequirementDefinition[];
  SEED_SOURCES: ReadonlyArray<{ name: string; feedUrl: string; format: string }>;
};

const envPath = path.resolve(__dirname, '../.env');
if (fs.existsSync(envPath)) {
  loadDotenv({ path: envPath, override: false });
}

async function seedDatabase(prisma: PrismaClient): Promise<void> {
  for (const source of SEED_SOURCES) {
    await prisma.source.upsert({
      where: { name: source.name },
      update: { feedUrl: source.feedUrl, format: source.format },
      create: { name: source.name, feedUrl: source.feedUrl, format: source.format },
    });
  }

  for (const code of SEED_CURRENCIES) {
    await prisma.currency.upsert({
      where: { code },
      update: {},
      create: { code },
    });
  }

  for (const code of SEED_EMPLOYMENT_TYPES) {
    await prisma.employmentType.upsert({
      where: { code },
      update: {},
      create: { code },
    });
  }

  for (const code of SEED_LOCATION_FORMATS) {
    await prisma.locationFormat.upsert({
      where: { code },
      update: {},
      create: { code },
    });
  }

  for (const name of SEED_EXPERIENCES) {
    await prisma.experience.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  for (const name of SEED_PROFESSIONS) {
    await prisma.profession.upsert({
      where: { name },
      update: {},
      create: { name },
    });
  }

  for (const reqDef of SEED_REQUIREMENTS) {
    const requirement = await prisma.requirement.upsert({
      where: { name: reqDef.name },
      update: { category: reqDef.category },
      create: { name: reqDef.name, category: reqDef.category },
    });

    for (const alias of reqDef.aliases) {
      await prisma.requirementAlias.upsert({
        where: { alias },
        update: { requirementId: requirement.id },
        create: { requirementId: requirement.id, alias },
      });
    }
  }
}

async function main(): Promise<void> {
  const databaseUrl = process.env.DATABASE_URL?.trim();
  if (!databaseUrl) {
    throw new Error('DATABASE_URL is required to run database seed.');
  }

  const schema = new URL(databaseUrl).searchParams.get('schema') ?? undefined;
  const safeSchema = schema && /^[a-zA-Z_][a-zA-Z0-9_]*$/.test(schema) ? schema : undefined;
  const pool = new Pool({
    connectionString: databaseUrl,
    ...(safeSchema ? { options: `-c search_path=${safeSchema},public` } : {}),
  });
  const adapter = new PrismaPg(pool, { schema: safeSchema });
  const prisma = new PrismaClientCtor({ adapter });

  try {
    await prisma.$connect();
    await seedDatabase(prisma);
    console.log('Seed completed successfully.');
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

if (require.main === module) {
  main().catch((error) => {
    console.error('Seed failed:', error);
    process.exit(1);
  });
}

module.exports = { seedDatabase };
