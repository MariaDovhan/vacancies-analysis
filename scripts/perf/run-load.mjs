/* global fetch, setTimeout, setInterval, clearInterval */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = process.cwd();
const PERF_DIR = path.join(ROOT, 'scripts', 'perf');
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const DATABASE_URL =
  process.env.DATABASE_URL ||
  'postgresql://postgres:postgres@localhost:5435/vacancies_analysis?schema=public';

const SCENARIOS = ['smoke_1vu_1m', 'load_5vu_5m', 'stress_5_to_10vu'];
const REPEATS = 3;

async function getCommitSha() {
  if (process.env.BASE_URL) {
    try {
      const res = await fetch(`${BASE_URL}/version`);
      if (res.ok) {
        const data = await res.json();
        if (data.sha && data.sha !== 'unknown') return data.sha;
      }
    } catch {
      // fallback to local git sha
    }
  }
  return execFileSync('git', ['rev-parse', 'HEAD'], { encoding: 'utf8' }).trim();
}

function readPkgVersion(relPath) {
  const pkg = JSON.parse(fs.readFileSync(path.join(ROOT, relPath), 'utf8'));
  return pkg.version;
}

async function waitForBackend(expectedSha) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${BASE_URL}/version`);
      if (res.ok) {
        const data = await res.json();
        if (data.sha !== expectedSha) {
          throw new Error(`SHA mismatch: /version=${data.sha}, git=${expectedSha}`);
        }
        return data.sha;
      }
    } catch (err) {
      if (err.message.includes('SHA mismatch')) throw err;
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('Backend did not become ready in time');
}

function sampleProcess(pid) {
  try {
    const out = execFileSync(
      'powershell',
      [
        '-NoProfile',
        '-Command',
        `$p = Get-Process -Id ${pid} -ErrorAction Stop; "$($p.CPU)|$($p.WorkingSet64)"`,
      ],
      { encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] },
    ).trim();
    const [cpuStr, wsStr] = out.split('|');
    return {
      cpuSec: parseFloat(cpuStr) || 0,
      ramMb: (parseFloat(wsStr) || 0) / (1024 * 1024),
    };
  } catch {
    return null;
  }
}

function runK6(mode, summaryPath) {
  return new Promise((resolve, reject) => {
    const args = ['run', '-e', `BASE_URL=${BASE_URL}`, '-e', `MODE=${mode}`];
    if (summaryPath) {
      args.push('--summary-export', summaryPath);
    }
    args.push(path.join(PERF_DIR, 'k6-scenarios.js'));

    const child = spawn('k6', args, { stdio: 'inherit' });
    child.on('exit', (code) => {
      if (code === 0 || code === 99) {
        resolve(code);
      } else {
        reject(new Error(`k6 exited with code ${code}`));
      }
    });
  });
}

function extractMetrics(summary) {
  const m = summary.metrics;
  const pickTrend = (name) => {
    const t = m[name] || {};
    return {
      p50: t['p(50)'] ?? t.med ?? 0,
      p95: t['p(95)'] ?? 0,
      p99: t['p(99)'] ?? 0,
      max: t.max ?? 0,
    };
  };
  const pickCount = (name) => (m[name] ? m[name].count : 0);

  return {
    overall: {
      ...pickTrend('http_req_duration'),
      reqs: pickCount('http_reqs'),
      errors: pickCount('http_req_failed'),
    },
    endpoints: {
      analytics: {
        ...pickTrend('endpoint_analytics_duration'),
        reqs: pickCount('endpoint_analytics_reqs'),
        errors: pickCount('endpoint_analytics_errors'),
      },
      dictionaries: {
        ...pickTrend('endpoint_dictionaries_duration'),
        reqs: pickCount('endpoint_dictionaries_reqs'),
        errors: pickCount('endpoint_dictionaries_errors'),
      },
      profile: {
        ...pickTrend('endpoint_profile_duration'),
        reqs: pickCount('endpoint_profile_reqs'),
        errors: pickCount('endpoint_profile_errors'),
      },
      import: {
        ...pickTrend('endpoint_import_duration'),
        reqs: pickCount('endpoint_import_reqs'),
        errors: pickCount('endpoint_import_errors'),
      },
    },
  };
}

function calcStats(values) {
  const sorted = [...values].sort((a, b) => a - b);
  const min = sorted[0];
  const max = sorted[sorted.length - 1];
  const mid = Math.floor(sorted.length / 2);
  const median = sorted.length % 2 !== 0 ? sorted[mid] : (sorted[mid - 1] + sorted[mid]) / 2;
  return { min, median, max, spread: +(max - min).toFixed(4) };
}

async function main() {
  const sha = await getCommitSha();
  console.log(`Starting baseline load tests for SHA: ${sha}`);

  const backend = spawn('node', ['apps/backend/dist/apps/backend/src/main.js'], {
    cwd: ROOT,
    env: { ...process.env, COMMIT_SHA: sha },
    stdio: 'ignore',
  });

  try {
    const versionSha = await waitForBackend(sha);
    console.log(`Backend ready. /version sha=${versionSha}`);

    console.log('Running 10s warmup...');
    await runK6('warmup_10s', null);

    const results = {
      sha,
      backendVersion: readPkgVersion('apps/backend/package.json'),
      frontendVersion: readPkgVersion('apps/frontend/package.json'),
      databaseUrl: DATABASE_URL.replace(/:[^:@]+@/, ':***@'),
      timestamp: new Date().toISOString(),
      scenarios: {},
    };

    for (const mode of SCENARIOS) {
      results.scenarios[mode] = { runs: [], aggregated: {} };
      for (let i = 1; i <= REPEATS; i++) {
        console.log(`\n=== Running ${mode} (repeat ${i}/${REPEATS}) ===`);
        const summaryPath = path.join(PERF_DIR, `k6-${mode}-run${i}.json`);
        const cpuSamples = [];
        const ramSamples = [];
        let prevSample = sampleProcess(backend.pid);
        let prevTime = Date.now();

        const timer = setInterval(() => {
          const cur = sampleProcess(backend.pid);
          const now = Date.now();
          if (cur && prevSample) {
            const dt = (now - prevTime) / 1000;
            if (dt > 0) {
              const cpuPct = ((cur.cpuSec - prevSample.cpuSec) / dt) * 100;
              cpuSamples.push(Math.max(0, cpuPct));
              ramSamples.push(cur.ramMb);
            }
          }
          prevSample = cur;
          prevTime = now;
        }, 1000);

        const t0 = Date.now();
        await runK6(mode, summaryPath);
        const durationMs = Date.now() - t0;
        clearInterval(timer);

        const rawSummary = JSON.parse(fs.readFileSync(summaryPath, 'utf8'));
        const metrics = extractMetrics(rawSummary);
        const cpuAvg = cpuSamples.length
          ? +(cpuSamples.reduce((a, b) => a + b, 0) / cpuSamples.length).toFixed(2)
          : 0;
        const cpuPeak = cpuSamples.length ? +Math.max(...cpuSamples).toFixed(2) : 0;
        const ramAvgMb = ramSamples.length
          ? +(ramSamples.reduce((a, b) => a + b, 0) / ramSamples.length).toFixed(2)
          : 0;
        const ramPeakMb = ramSamples.length ? +Math.max(...ramSamples).toFixed(2) : 0;

        results.scenarios[mode].runs.push({
          repeat: i,
          durationMs,
          cpuAvgPct: cpuAvg,
          cpuPeakPct: cpuPeak,
          ramAvgMb,
          ramPeakMb,
          ...metrics,
        });
      }

      const runs = results.scenarios[mode].runs;
      results.scenarios[mode].aggregated = {
        p50: calcStats(runs.map((r) => r.overall.p50)),
        p95: calcStats(runs.map((r) => r.overall.p95)),
        p99: calcStats(runs.map((r) => r.overall.p99)),
        reqs: calcStats(runs.map((r) => r.overall.reqs)),
        errors: calcStats(runs.map((r) => r.overall.errors)),
      };
    }

    fs.writeFileSync(path.join(PERF_DIR, 'load-summary.json'), JSON.stringify(results, null, 2));
    console.log('\nSaved scripts/perf/load-summary.json');
  } finally {
    backend.kill();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
