// AWS Lambda (Node.js, function URL behind CloudFront) entry point for online rooms.
// Environment: GAMETESTER_S3_BUCKET, GAMETESTER_S3_PREFIX, ORIGIN_SECRET (the
// header CloudFront adds, so the function URL cannot be used directly).
import { timingSafeEqual } from 'node:crypto';
import { handle } from './http.mjs';
import { storeFromEnv } from './store.mjs';

const store = storeFromEnv();

function originOk(headers) {
  const secret = process.env.ORIGIN_SECRET;
  if (!secret) return true;
  const got = Buffer.from(headers['x-origin-verify'] || '');
  const want = Buffer.from(secret);
  return got.length === want.length && timingSafeEqual(got, want);
}

export async function handler(event) {
  const headers = Object.fromEntries(Object.entries(event.headers || {}).map(([k, v]) => [k.toLowerCase(), v]));
  if (!originOk(headers)) return { statusCode: 403, body: 'Forbidden' };
  const body = event.body ? (event.isBase64Encoded ? Buffer.from(event.body, 'base64').toString('utf8') : event.body) : '';
  const res = await handle({ store, now: Date.now, botGapMs: 2500 }, {
    method: event.requestContext?.http?.method || 'GET',
    path: event.rawPath || '/',
    query: event.queryStringParameters || {},
    headers,
    body,
  });
  return { statusCode: res.status, headers: res.headers, body: res.body };
}
