import http from 'k6/http';
import { check, sleep } from 'k6';

export const options = {
  stages: [
    { duration: '30s', target: 100 },
    { duration: '1m', target: 250 },
    { duration: '1m', target: 500 },
    { duration: '30s', target: 0 },
  ],
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
  },
};

const BASE_URL = __ENV.BASE_URL || 'http://localhost:3001/api/v1';

export default function () {
  const statusRes = http.get(`${BASE_URL}/event/status`);
  check(statusRes, {
    'event status 200': (r) => r.status === 200,
  });

  const liveRes = http.get(`${BASE_URL}/health/live`);
  check(liveRes, {
    'health live 200': (r) => r.status === 200,
  });

  sleep(1);
}
