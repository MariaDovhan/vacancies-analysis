/* global fetch, setTimeout */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PERF_DIR = path.join(ROOT, 'scripts', 'perf');
const FRONTEND_URL = 'http://localhost:4173';
const BACKEND_URL = 'http://localhost:3000';

function getCommitSha() {
  return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

async function waitForUrl(url) {
  for (let i = 0; i < 40; i++) {
    try {
      const res = await fetch(url);
      if (res.ok) return;
    } catch {
      // retry
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`Timeout waiting for ${url}`);
}

function runLighthouse(url, mode, outPath) {
  const args = [
    'lighthouse',
    `"${url}"`,
    '--preset=perf',
    `--form-factor=${mode}`,
    '--chrome-flags=--headless --no-sandbox',
    '--output=json',
    `--output-path=${outPath}`,
    '--quiet',
  ];
  if (mode === 'desktop') {
    args.push('--screenEmulation.disabled');
  }
  execFileSync('npx.cmd', args, { stdio: 'inherit', shell: true });
}

function extractLighthouseMetrics(filePath) {
  const lhr = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const audits = lhr.audits || {};
  const perfScore = lhr.categories?.performance?.score
    ? Math.round(lhr.categories.performance.score * 100)
    : null;
  const recommendations = Object.values(audits)
    .filter((a) => a.score !== null && a.score < 0.9 && a.details?.type === 'opportunity')
    .sort((a, b) => (b.details?.overallSavingsMs || 0) - (a.details?.overallSavingsMs || 0))
    .slice(0, 5)
    .map((a) => ({
      id: a.id,
      title: a.title,
      savingsMs: a.details?.overallSavingsMs ?? null,
    }));

  return {
    performanceScore: perfScore,
    lcpMs: audits['largest-contentful-paint']?.numericValue ?? null,
    cls: audits['cumulative-layout-shift']?.numericValue ?? null,
    tbtMs: audits['total-blocking-time']?.numericValue ?? null,
    fcpMs: audits['first-contentful-paint']?.numericValue ?? null,
    recommendations,
  };
}

async function main() {
  const sha = getCommitSha();
  const backend = spawn('node', ['apps/backend/dist/apps/backend/src/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COMMIT_SHA: sha },
    stdio: 'ignore',
  });
  const frontend = spawn(
    'npm.cmd',
    ['run', 'preview', '-w', '@vacancies-analysis/frontend', '--', '--port', '4173'],
    { cwd: ROOT, stdio: 'ignore', shell: true },
  );

  try {
    await waitForUrl(`${BACKEND_URL}/version`);
    await waitForUrl(FRONTEND_URL);

    const pages = [
      { name: 'main', url: `${FRONTEND_URL}/` },
      { name: 'profile', url: `${FRONTEND_URL}/?professionId=1&experienceId=1` },
    ];
    const modes = ['mobile', 'desktop'];
    const summary = {
      sha,
      frontendVersion: JSON.parse(
        fs.readFileSync(path.join(ROOT, 'apps/frontend/package.json'), 'utf8'),
      ).version,
      timestamp: new Date().toISOString(),
      results: {},
    };

    for (const page of pages) {
      summary.results[page.name] = {};
      for (const mode of modes) {
        summary.results[page.name][mode] = [];
        for (let i = 1; i <= 3; i++) {
          const outPath = path.join(PERF_DIR, `lighthouse-${page.name}-${mode}-run${i}.json`);
          console.log(`Running Lighthouse: ${page.name} (${mode}) run ${i}/3...`);
          runLighthouse(page.url, mode, outPath);
          summary.results[page.name][mode].push({
            run: i,
            ...extractLighthouseMetrics(outPath),
          });
        }
      }
    }

    fs.writeFileSync(
      path.join(PERF_DIR, 'lighthouse-summary.json'),
      JSON.stringify(summary, null, 2),
    );
    console.log('Saved scripts/perf/lighthouse-summary.json');
  } finally {
    backend.kill();
    frontend.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
