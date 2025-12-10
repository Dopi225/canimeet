import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '2m', target: 100 },  // Montée à 100 req/s
    { duration: '5m', target: 100 },  // Maintien à 100 req/s
    { duration: '2m', target: 500 },  // Montée à 500 req/s
    { duration: '2m', target: 500 },  // Maintien à 500 req/s
    { duration: '1m', target: 1000 }, // Pic à 1000 req/s
    { duration: '2m', target: 0 },    // Descente
  ],
  thresholds: {
    http_req_duration: ['p(95)<500', 'p(99)<1000'],
    http_req_failed: ['rate<0.01'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:8000';
const AUTH_TOKEN = __ENV.AUTH_TOKEN || '';

export default function () {
  const headers = {
    'Content-Type': 'application/json',
    'Authorization': `Bearer ${AUTH_TOKEN}`,
  };

  // Test endpoint potential matches
  const matchesResponse = http.get(`${BASE_URL}/api/matches/potential?limit=20`, {
    headers: headers,
  });

  check(matchesResponse, {
    'matches status is 200': (r) => r.status === 200,
    'matches response time < 500ms': (r) => r.timings.duration < 500,
  });

  // Test endpoint prefetch
  const prefetchResponse = http.get(`${BASE_URL}/api/matches/potential/prefetch?limit=20&buffer=10`, {
    headers: headers,
  });

  check(prefetchResponse, {
    'prefetch status is 200': (r) => r.status === 200,
    'prefetch response time < 300ms': (r) => r.timings.duration < 300,
  });

  sleep(1);
}

