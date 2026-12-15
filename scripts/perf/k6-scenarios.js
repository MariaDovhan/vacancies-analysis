/* global __ENV, __ITER, __VU */
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3000';
const PROFESSION_ID = __ENV.PROFESSION_ID || '1';
const EXPERIENCE_ID = __ENV.EXPERIENCE_ID || '1';
const MODE = __ENV.MODE || 'smoke_1vu_1m';

const scenariosByMode = {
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
};

export default function () {
  const analyticsRes = http.get(`${BASE_URL}/api/analytics`);
  check(analyticsRes, { 'analytics 200': (r) => r.status === 200 });

  const dictRes = http.get(`${BASE_URL}/api/market/dictionaries`);
  check(dictRes, { 'dictionaries 200': (r) => r.status === 200 });

  const profileRes = http.get(`${BASE_URL}/api/market/profiles/${PROFESSION_ID}/${EXPERIENCE_ID}`);
  check(profileRes, { 'profile 200': (r) => r.status === 200 });

  if (__ITER % 20 === 0 && __VU === 1) {
    const importRes = http.post(
      `${BASE_URL}/api/ingestion/import`,
      JSON.stringify({ source: 'jobico' }),
      { headers: { 'Content-Type': 'application/json' } },
    );
    check(importRes, { 'import 200/201': (r) => r.status === 200 || r.status === 201 });
  }

  sleep(0.5);
}
