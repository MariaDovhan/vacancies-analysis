/* global fetch, setTimeout, setInterval, clearInterval */
import { execFileSync, spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { performance } from 'node:perf_hooks';

const ROOT = process.cwd();
const PERF_DIR = path.join(ROOT, 'scripts', 'perf');
const BASE_URL = process.env.BASE_URL || 'http://localhost:3000';
const SCENARIOS = ['smoke_1vu_1m', 'load_5vu_5m', 'stress_5_to_10vu'];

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

async function waitForBackend() {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(`${BASE_URL}/version`);
      if (res.ok) return;
    } catch {
      // retry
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

function runK6(mode) {
  return new Promise((resolve, reject) => {
    const child = spawn(
      'k6',
      [
        'run',
        '-e',
        `BASE_URL=${BASE_URL}`,
        '-e',
        `MODE=${mode}`,
        path.join(PERF_DIR, 'k6-scenarios.js'),
      ],
      { stdio: 'inherit' },
    );
    child.on('exit', (code) => {
      if (code === 0 || code === 99) resolve(code);
      else reject(new Error(`k6 exited with code ${code}`));
    });
  });
}

function summarizeCpuProfile(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const nodes = new Map();
  for (const n of data.nodes || []) {
    nodes.set(n.id, n);
  }
  const hitCounts = new Map();
  for (const id of data.samples || []) {
    hitCounts.set(id, (hitCounts.get(id) || 0) + 1);
  }
  const totalHits = (data.samples || []).length || 1;
  const byFunc = new Map();
  for (const [id, hits] of hitCounts.entries()) {
    const node = nodes.get(id);
    if (!node) continue;
    const cf = node.callFrame || {};
    const key = `${cf.functionName || '(anonymous)'} (${cf.url ? path.basename(cf.url) : 'native'}:${cf.lineNumber ?? 0})`;
    byFunc.set(key, (byFunc.get(key) || 0) + hits);
  }
  return [...byFunc.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([fn, hits]) => ({
      function: fn,
      hits,
      pct: +((hits / totalHits) * 100).toFixed(2),
    }));
}

function summarizeHeapProfile(filePath) {
  const data = JSON.parse(fs.readFileSync(filePath, 'utf8'));
  const byFunc = new Map();
  function walk(node) {
    if (!node) return;
    const cf = node.callFrame || {};
    if (node.selfSize > 0) {
      const key = `${cf.functionName || '(anonymous)'} (${cf.url ? path.basename(cf.url) : 'native'}:${cf.lineNumber ?? 0})`;
      byFunc.set(key, (byFunc.get(key) || 0) + node.selfSize);
    }
    for (const child of node.children || []) walk(child);
  }
  walk(data.head);
  return [...byFunc.entries()]
    .sort((a, b) => b[1] - a[1])
    .slice(0, 10)
    .map(([fn, bytes]) => ({
      function: fn,
      selfBytes: bytes,
      selfKb: +(bytes / 1024).toFixed(2),
    }));
}

async function main() {
  const sha = await getCommitSha();
  const summary = {
    sha,
    timestamp: new Date().toISOString(),
    scenarios: {},
  };

  for (const mode of SCENARIOS) {
    console.log(`\n=== Profiling ${mode} ===`);
    const cpuName = `profile-${mode}.cpuprofile`;
    const heapName = `profile-${mode}.heapprofile`;

    const backend = spawn(
      'node',
      [
        '--cpu-prof',
        `--cpu-prof-dir=${PERF_DIR}`,
        `--cpu-prof-name=${cpuName}`,
        '--heap-prof',
        `--heap-prof-dir=${PERF_DIR}`,
        `--heap-prof-name=${heapName}`,
        'apps/backend/dist/apps/backend/src/main.js',
      ],
      {
        cwd: ROOT,
        env: { ...process.env, COMMIT_SHA: sha },
        stdio: 'ignore',
      },
    );

    const cpuSamples = [];
    const ramSamples = [];
    let cpuTimeStart;
    let cpuTimeEnd = 0;
    let durationMs;

    try {
      await waitForBackend();
      const startSample = sampleProcess(backend.pid);
      cpuTimeStart = startSample ? startSample.cpuSec : 0;
      let prevSample = startSample;
      let prevTime = Date.now();

      const timer = setInterval(() => {
        const cur = sampleProcess(backend.pid);
        const now = Date.now();
        if (cur && prevSample) {
          const dt = (now - prevTime) / 1000;
          if (dt > 0) {
            cpuSamples.push(Math.max(0, ((cur.cpuSec - prevSample.cpuSec) / dt) * 100));
            ramSamples.push(cur.ramMb);
          }
          cpuTimeEnd = cur.cpuSec;
        }
        prevSample = cur;
        prevTime = now;
      }, 1000);

      const t0 = Date.now();
      await runK6(mode);
      durationMs = Date.now() - t0;
      clearInterval(timer);
    } finally {
      backend.kill('SIGINT');
      await new Promise((r) => setTimeout(r, 2000));
    }

    const cpuPath = path.join(PERF_DIR, cpuName);
    const heapPath = path.join(PERF_DIR, heapName);
    const cpuTimeSec = +(cpuTimeEnd - cpuTimeStart).toFixed(2);
    const durationSec = +(durationMs / 1000).toFixed(2);
    const ioWaitSec = +Math.max(0, durationSec - cpuTimeSec).toFixed(2);
    const ioWaitPct = durationSec > 0 ? +((ioWaitSec / durationSec) * 100).toFixed(2) : 0;

    summary.scenarios[mode] = {
      durationMs,
      durationSec,
      cpuTimeSec,
      ioWaitSec,
      ioWaitPct,
      cpuAvgPct: cpuSamples.length
        ? +(cpuSamples.reduce((a, b) => a + b, 0) / cpuSamples.length).toFixed(2)
        : 0,
      cpuPeakPct: cpuSamples.length ? +Math.max(...cpuSamples).toFixed(2) : 0,
      ramAvgMb: ramSamples.length
        ? +(ramSamples.reduce((a, b) => a + b, 0) / ramSamples.length).toFixed(2)
        : 0,
      ramPeakMb: ramSamples.length ? +Math.max(...ramSamples).toFixed(2) : 0,
      cpuProfileFile: `scripts/perf/${cpuName}`,
      heapProfileFile: `scripts/perf/${heapName}`,
      topCpuFunctions: fs.existsSync(cpuPath) ? summarizeCpuProfile(cpuPath) : [],
      topHeapFunctions: fs.existsSync(heapPath) ? summarizeHeapProfile(heapPath) : [],
    };
  }

  summary.ioBreakdown = await measureIoBreakdown();

  fs.writeFileSync(path.join(PERF_DIR, 'profile-summary.json'), JSON.stringify(summary, null, 2));
  console.log('\nSaved scripts/perf/profile-summary.json');
}

async function measureIoBreakdown() {
  const feedUrl = process.env.JOBICO_FEED_URL || 'https://jobico.com/feed.xml';
  const result = { feedFetchMs: null, dbQueriesMs: {} };

  try {
    const t0 = performance.now();
    const res = await fetch(feedUrl);
    await res.text();
    result.feedFetchMs = +(performance.now() - t0).toFixed(2);
  } catch (err) {
    result.feedFetchError = err.message;
  }

  const dbEndpoints = [
    ['analytics', `${BASE_URL}/api/analytics`],
    ['dictionaries', `${BASE_URL}/api/market/dictionaries`],
    ['profile', `${BASE_URL}/api/market/profiles/1/1`],
  ];

  const backend = spawn('node', ['apps/backend/dist/apps/backend/src/main.js'], {
    cwd: ROOT,
    env: process.env,
    stdio: 'ignore',
  });

  try {
    await waitForBackend();
    for (const [name, url] of dbEndpoints) {
      const t0 = performance.now();
      await fetch(url);
      result.dbQueriesMs[name] = +(performance.now() - t0).toFixed(2);
    }
  } catch (err) {
    result.dbQueryError = err.message;
  } finally {
    backend.kill('SIGINT');
    await new Promise((r) => setTimeout(r, 1000));
  }

  return result;
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
