import { createHash, createHmac } from 'node:crypto';

import { publicEnv, serverEnv } from '@/lib/env';

/**
 * Altare U3 object storage (S3-compatible, path-style addressing).
 *
 * A single U3 bucket holds everything the app uploads. Every object key already
 * carries its own prefix (`gallery/…`, `theme-bg/…`, `covers/…`). The bucket is
 * private (Altare currently limits public buckets), so files are served through
 * the app at `/api/media/<key>`, which streams them from U3 with a signed GET.
 * Set U3_PUBLIC_URL to serve straight from a public bucket address instead.
 *
 * Requests are signed with AWS Signature Version 4 using Node's crypto — no SDK
 * dependency is needed for PutObject / DeleteObject.
 */

export type UploadResult = { ok: true; path: string; publicUrl: string } | { ok: false; error: string };

function encodeKey(path: string): string {
  return path
    .split('/')
    .filter((part, index) => part.length > 0 || index === 0)
    .map((part) => encodeURIComponent(part))
    .join('/');
}

export function isStorageConfigured(): boolean {
  return Boolean(
    serverEnv.s3Endpoint &&
      serverEnv.s3Bucket &&
      serverEnv.s3AccessKeyId &&
      serverEnv.s3SecretAccessKey,
  );
}

/** Public base for stored objects, without a trailing slash (app media proxy by default). */
export function publicBaseUrl(): string {
  if (serverEnv.u3PublicBase) return serverEnv.u3PublicBase;
  return `${publicEnv.siteUrl}/api/media`;
}

export function publicUrlFor(path: string): string {
  return `${publicBaseUrl()}/${encodeKey(path)}`;
}

function sha256Hex(data: Buffer | string): string {
  return createHash('sha256').update(data).digest('hex');
}

function hmac(key: Buffer | string, data: string): Buffer {
  return createHmac('sha256', key).update(data).digest();
}

interface SignedRequest {
  url: string;
  headers: Record<string, string>;
}

function signS3Request(
  method: 'GET' | 'PUT' | 'DELETE',
  path: string,
  body: Buffer,
  contentType?: string,
): SignedRequest {
  const endpoint = serverEnv.s3Endpoint;
  const bucket = serverEnv.s3Bucket;
  const region = serverEnv.s3Region || 'auto';
  const accessKey = serverEnv.s3AccessKeyId;
  const secretKey = serverEnv.s3SecretAccessKey;

  const parsed = new URL(endpoint);
  const host = parsed.host;
  const canonicalUri = `/${encodeURIComponent(bucket)}/${encodeKey(path)}`;
  const payloadHash = sha256Hex(body);

  const now = new Date();
  const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, ''); // 20261225T101500Z
  const dateStamp = amzDate.slice(0, 8);

  const canonicalHeaderMap: Record<string, string> = {
    host,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) canonicalHeaderMap['content-type'] = contentType.trim();

  const headerNames = Object.keys(canonicalHeaderMap).sort();
  const canonicalHeaders = headerNames
    .map((name) => `${name}:${canonicalHeaderMap[name]!.trim()}\n`)
    .join('');
  const signedHeaders = headerNames.join(';');

  const canonicalRequest = [
    method,
    canonicalUri,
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

  const kDate = hmac(`AWS4${secretKey}`, dateStamp);
  const kRegion = hmac(kDate, region);
  const kService = hmac(kRegion, 's3');
  const kSigning = hmac(kService, 'aws4_request');
  const signature = hmac(kSigning, stringToSign).toString('hex');

  const headers: Record<string, string> = {
    authorization: `AWS4-HMAC-SHA256 Credential=${accessKey}/${scope}, SignedHeaders=${signedHeaders}, Signature=${signature}`,
    'x-amz-content-sha256': payloadHash,
    'x-amz-date': amzDate,
  };
  if (contentType) headers['content-type'] = contentType;

  return {
    url: `${endpoint}/${bucket}/${encodeKey(path)}`,
    headers,
  };
}

export async function uploadObject(
  path: string,
  bytes: Uint8Array,
  contentType: string,
): Promise<UploadResult> {
  if (!isStorageConfigured()) {
    return { ok: false, error: 'Object storage is not configured. Set S3_ENDPOINT, S3_REGION, S3_BUCKET, AWS_ACCESS_KEY_ID and AWS_SECRET_ACCESS_KEY.' };
  }
  try {
    const body = Buffer.from(bytes);
    const signed = signS3Request('PUT', path, body, contentType);
    const response = await fetch(signed.url, {
      method: 'PUT',
      headers: signed.headers,
      body,
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      const text = await response.text().catch(() => '');
      return { ok: false, error: `Storage upload failed (${response.status}): ${text.slice(0, 160)}` };
    }
    return { ok: true, path, publicUrl: publicUrlFor(path) };
  } catch (error) {
    return { ok: false, error: `Storage upload failed: ${error instanceof Error ? error.message : 'network error'}` };
  }
}

export type DownloadResult =
  | { ok: true; body: ReadableStream<Uint8Array> | null; contentType: string; contentLength: string | null; etag: string | null }
  | { ok: false; status: number };

/** Read an object from U3 (used by the `/api/media/<key>` proxy route). */
export async function getObject(path: string): Promise<DownloadResult> {
  if (!isStorageConfigured()) return { ok: false, status: 503 };
  try {
    const signed = signS3Request('GET', path, Buffer.alloc(0));
    const response = await fetch(signed.url, {
      method: 'GET',
      headers: signed.headers,
      signal: AbortSignal.timeout(60_000),
    });
    if (!response.ok) {
      await response.body?.cancel().catch(() => {});
      return { ok: false, status: response.status === 404 ? 404 : 502 };
    }
    return {
      ok: true,
      body: response.body,
      contentType: response.headers.get('content-type') || 'application/octet-stream',
      contentLength: response.headers.get('content-length'),
      etag: response.headers.get('etag'),
    };
  } catch {
    return { ok: false, status: 502 };
  }
}

export async function deleteObject(path: string): Promise<boolean> {
  if (!isStorageConfigured()) return false;
  try {
    const signed = signS3Request('DELETE', path, Buffer.alloc(0));
    const response = await fetch(signed.url, {
      method: 'DELETE',
      headers: signed.headers,
      signal: AbortSignal.timeout(20_000),
    });
    return response.ok || response.status === 404;
  } catch {
    return false;
  }
}
