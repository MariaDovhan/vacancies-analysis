/* global __ENV, __ITER, __VU */
import http from 'k6/http';
import { check, sleep } from 'k6';
import { Counter, Trend } from 'k6/metrics';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const PROFESSION_ID = __ENV.PROFESSION_ID || '1';
const EXPERIENCE_ID = __ENV.EXPERIENCE_ID || '1';
const MODE = __ENV.MODE || 'smoke_1vu_1m';

const analyticsDuration = new Trend('endpoint_analytics_duration', true);
const analyticsReqs = new Counter('endpoint_analytics_reqs');
const analyticsErrors = new Counter('endpoint_analytics_errors');

const dictionariesDuration = new Trend('endpoint_dictionaries_duration', true);
const dictionariesReqs = new Counter('endpoint_dictionaries_reqs');
const dictionariesErrors = new Counter('endpoint_dictionaries_errors');

const profileDuration = new Trend('endpoint_profile_duration', true);
const profileReqs = new Counter('endpoint_profile_reqs');
const profileErrors = new Counter('endpoint_profile_errors');

const importDuration = new Trend('endpoint_import_duration', true);
const importReqs = new Counter('endpoint_import_reqs');
const importErrors = new Counter('endpoint_import_errors');

const scenariosByMode = {
  warmup_10s: {
    executor: 'constant-vus',
    vus: 1,
    duration: '10s',
  },
  smoke_1vu_1m: {
    executor: 'constant-vus',
    vus: 1,
    duration: '1m',
  },
  load_5vu_5m: {
    executor: 'constant-vus',
    vus: 5,
    duration: '5m',
  },
  stress_5_to_10vu: {
    executor: 'ramping-vus',
    startVUs: 5,
    stages: [
      { duration: '1m', target: 5 },
      { duration: '2m', target: 8 },
      { duration: '2m', target: 10 },
      { duration: '30s', target: 0 },
    ],
  },
};

export const options = {
  scenarios: {
    mixed_load: scenariosByMode[MODE] || scenariosByMode.smoke_1vu_1m,
  },
  thresholds: {
    http_req_failed: ['rate<0.05'],
  },
  summaryTrendStats: ['avg', 'min', 'med', 'max', 'p(50)', 'p(90)', 'p(95)', 'p(99)'],
};

export default function () {
  const analyticsRes = http.get(`${BASE_URL}/api/analytics`);
  analyticsDuration.add(analyticsRes.timings.duration);
  analyticsReqs.add(1);
  if (!check(analyticsRes, { 'analytics 200': (r) => r.status === 200 })) {
    analyticsErrors.add(1);
  }

  const dictRes = http.get(`${BASE_URL}/api/market/dictionaries`);
  dictionariesDuration.add(dictRes.timings.duration);
  dictionariesReqs.add(1);
  if (!check(dictRes, { 'dictionaries 200': (r) => r.status === 200 })) {
    dictionariesErrors.add(1);
  }

  const profileRes = http.get(`${BASE_URL}/api/market/profiles/${PROFESSION_ID}/${EXPERIENCE_ID}`);
  profileDuration.add(profileRes.timings.duration);
  profileReqs.add(1);
  if (!check(profileRes, { 'profile 200': (r) => r.status === 200 })) {
    profileErrors.add(1);
  }

  if (__ITER % 20 === 0 && __VU === 1) {
    const importRes = http.post(
      `${BASE_URL}/api/ingestion/import`,
      JSON.stringify({ source: 'jobico' }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    importDuration.add(importRes.timings.duration);
    importReqs.add(1);
    if (!check(importRes, { 'import 200/201': (r) => r.status === 200 || r.status === 201 })) {
      importErrors.add(1);
    }
  }

  sleep(0.5);
}
