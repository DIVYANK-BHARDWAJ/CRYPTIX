import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';

function loadEnvFile(filePath) {
  if (!fs.existsSync(filePath)) return;
  const content = fs.readFileSync(filePath, 'utf8');
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const eqIndex = trimmed.indexOf('=');
    if (eqIndex === -1) continue;
    const key = trimmed.slice(0, eqIndex).trim();
    const val = trimmed.slice(eqIndex + 1).trim();
    if (!(key in process.env)) {
      process.env[key] = val;
    }
  }
}

loadEnvFile(path.resolve(process.cwd(), '.env'));

const endpoint = (process.env.S3_ENDPOINT || 'http://localhost:9000').replace(/\/$/, '');
const region = process.env.S3_REGION || 'us-east-1';
const bucket = process.env.S3_BUCKET || 'cryptix-evidence';
const accessKey = process.env.S3_ACCESS_KEY_ID || 'cryptix_minio_admin';
const secretKey = process.env.S3_SECRET_ACCESS_KEY || 'cryptix_minio_secret_password';

function sha256Hex(data) {
  return crypto.createHash('sha256').update(data).digest('hex');
}

function hmac(key, data) {
  return crypto.createHmac('sha256', key).update(data).digest();
}

function getSignatureKey(key, dateStamp, regionName, serviceName) {
  const kDate = hmac(`AWS4${key}`, dateStamp);
  const kRegion = hmac(kDate, regionName);
  const kService = hmac(kRegion, serviceName);
  return hmac(kService, 'aws4_request');
}

async function signedS3Request(method, urlPath) {
  const url = new URL(`${endpoint}${urlPath}`);
  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
  const dateStamp = amzDate.slice(0, 8);
  const payloadHash = sha256Hex('');

  const canonicalHeaders =
    `host:${url.host}\n` +
    `x-amz-content-sha256:${payloadHash}\n` +
    `x-amz-date:${amzDate}\n`;
  const signedHeaders = 'host;x-amz-content-sha256;x-amz-date';

  const canonicalRequest = [
    method,
    url.pathname,
    '',
    canonicalHeaders,
    signedHeaders,
    payloadHash,
  ].join('\n');

  const scope = `${dateStamp}/${region}/s3/aws4_request`;
  const stringToSign = [
    'AWS4-HMAC-SHA256',
    amzDate,
    scope,
    sha256Hex(canonicalRequest),
  ].join('\n');

  const signingKey = getSignatureKey(secretKey, dateStamp, region, 's3');
  const signature = crypto.createHmac('sha256', signingKey).update(stringToSign).digest('hex');

  const authorization =
    `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, ` +
    `SignedHeaders=${signedHeaders}, Signature=${signature}`;

  return fetch(url.toString(), {
    method,
    headers: {
      'x-amz-content-sha256': payloadHash,
      'x-amz-date': amzDate,
      Authorization: authorization,
    },
  });
}

async function main() {
  const createRes = await signedS3Request('PUT', `/${bucket}`);
  if (createRes.status === 200 || createRes.status === 409) {
    console.log(`Bucket "${bucket}" ready (HTTP ${createRes.status}).`);
  } else {
    const body = await createRes.text();
    throw new Error(`Failed to create bucket "${bucket}": HTTP ${createRes.status} ${body}`);
  }

  const headRes = await signedS3Request('HEAD', `/${bucket}`);
  if (headRes.status !== 200) {
    throw new Error(`Authenticated HEAD /${bucket} failed: HTTP ${headRes.status}`);
  }

  const anonRes = await fetch(`${endpoint}/${bucket}`);
  if (anonRes.status === 403) {
    console.log(`Privacy check passed: unauthenticated GET /${bucket} returned 403 Forbidden.`);
  } else {
    throw new Error(`Expected 403 for unauthenticated bucket access, got HTTP ${anonRes.status}`);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
