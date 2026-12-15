import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { EnvConfig } from '../config/env.validation';

@Injectable()
export class S3StorageService {
  private readonly logger = new Logger(S3StorageService.name);
  private readonly endpoint: string;
  private readonly region: string;
  private readonly bucket: string;
  private readonly accessKey: string;
  private readonly secretKey: string;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.endpoint = this.configService.get('S3_ENDPOINT', { infer: true }).replace(/\/$/, '');
    this.region = this.configService.get('S3_REGION', { infer: true });
    this.bucket = this.configService.get('S3_BUCKET', { infer: true });
    this.accessKey = this.configService.get('S3_ACCESS_KEY_ID', { infer: true });
    this.secretKey = this.configService.get('S3_SECRET_ACCESS_KEY', { infer: true });
  }

  private sha256Hex(data: Buffer | string): string {
    return crypto.createHash('sha256').update(data).digest('hex');
  }

  private hmac(key: Buffer | string, data: string): Buffer {
    return crypto.createHmac('sha256', key).update(data, 'utf8').digest();
  }

  private getSignatureKey(dateStamp: string): Buffer {
    const kDate = this.hmac(`AWS4${this.secretKey}`, dateStamp);
    const kRegion = this.hmac(kDate, this.region);
    const kService = this.hmac(kRegion, 's3');
    return this.hmac(kService, 'aws4_request');
  }

  private async signedRequest(
    method: 'HEAD' | 'GET' | 'PUT' | 'DELETE',
    storageKey: string,
    body?: Buffer,
    contentType?: string,
  ): Promise<Response> {
    const cleanKey = storageKey.replace(/^\/+/, '');
    const url = new URL(`${this.endpoint}/${this.bucket}/${cleanKey}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const payloadHash = this.sha256Hex(body ?? '');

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

    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      scope,
      this.sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = this.getSignatureKey(dateStamp);
    const signature = crypto
      .createHmac('sha256', signingKey)
      .update(stringToSign, 'utf8')
      .digest('hex');

    const authorization =
      `AWS4-HMAC-SHA256 Credential=${this.accessKey}/${scope}, ` +
      `SignedHeaders=${signedHeaders}, Signature=${signature}`;

    return fetch(url.toString(), {
      method,
      headers: {
        'x-amz-content-sha256': payloadHash,
        'x-amz-date': amzDate,
        Authorization: authorization,
        ...(contentType ? { 'Content-Type': contentType } : {}),
      },
      body: body ? new Uint8Array(body) : undefined,
      signal: AbortSignal.timeout(10000),
    });
  }

  async objectExists(storageKey: string): Promise<boolean> {
    try {
      const res = await this.signedRequest('HEAD', storageKey);
      return res.status === 200;
    } catch (err) {
      this.logger.warn(
        `S3 HEAD check failed for key "${storageKey}": ${err instanceof Error ? err.message : 'unknown'}`,
      );
      return false;
    }
  }

  async getObjectInfo(
    storageKey: string,
  ): Promise<{ exists: boolean; contentLength?: number; contentType?: string }> {
    try {
      const res = await this.signedRequest('HEAD', storageKey);
      if (res.status !== 200) {
        return { exists: false };
      }
      const lenHeader = res.headers.get('content-length');
      const ctHeader = res.headers.get('content-type') ?? undefined;
      return {
        exists: true,
        contentLength: lenHeader ? Number(lenHeader) : undefined,
        contentType: ctHeader,
      };
    } catch (err) {
      this.logger.warn(
        `S3 HEAD info failed for key "${storageKey}": ${err instanceof Error ? err.message : 'unknown'}`,
      );
      return { exists: false };
    }
  }

  async getObjectBuffer(storageKey: string): Promise<Buffer> {
    const res = await this.signedRequest('GET', storageKey);
    if (!res.ok) {
      throw new Error(`S3 GET failed (${res.status}) for key "${storageKey}"`);
    }
    const arrayBuf = await res.arrayBuffer();
    return Buffer.from(arrayBuf);
  }

  generatePresignedDownloadUrl(params: {
    storageKey: string;
    downloadFileName: string;
    mimeType: string;
    expiresInSeconds: number;
  }): string {
    const cleanKey = params.storageKey.replace(/^\/+/, '');
    const url = new URL(`${this.endpoint}/${this.bucket}/${cleanKey}`);
    const now = new Date();
    const amzDate = now.toISOString().replace(/[:-]|\.\d{3}/g, '');
    const dateStamp = amzDate.slice(0, 8);
    const scope = `${dateStamp}/${this.region}/s3/aws4_request`;
    const safeFileName = params.downloadFileName.replace(/["\\\r\n]/g, '_');

    const queryPairs: Array<[string, string]> = [
      ['X-Amz-Algorithm', 'AWS4-HMAC-SHA256'],
      ['X-Amz-Credential', `${this.accessKey}/${scope}`],
      ['X-Amz-Date', amzDate],
      ['X-Amz-Expires', String(params.expiresInSeconds)],
      ['X-Amz-SignedHeaders', 'host'],
      ['response-content-disposition', `attachment; filename="${safeFileName}"`],
      ['response-content-type', params.mimeType],
    ];

    queryPairs.sort((a, b) => (a[0] < b[0] ? -1 : a[0] > b[0] ? 1 : 0));
    const rfc3986 = (s: string) =>
      encodeURIComponent(s).replace(/[!'()*]/g, (c) => `%${c.charCodeAt(0).toString(16).toUpperCase()}`);
    const canonicalQuery = queryPairs
      .map(([k, v]) => `${rfc3986(k)}=${rfc3986(v)}`)
      .join('&');

    const canonicalHeaders = `host:${url.host}\n`;
    const canonicalRequest = [
      'GET',
      url.pathname,
      canonicalQuery,
      canonicalHeaders,
      'host',
      'UNSIGNED-PAYLOAD',
    ].join('\n');

    const stringToSign = [
      'AWS4-HMAC-SHA256',
      amzDate,
      scope,
      this.sha256Hex(canonicalRequest),
    ].join('\n');

    const signingKey = this.getSignatureKey(dateStamp);
    const signature = crypto
      .createHmac('sha256', signingKey)
      .update(stringToSign, 'utf8')
      .digest('hex');

    return `${url.origin}${url.pathname}?${canonicalQuery}&X-Amz-Signature=${signature}`;
  }

  async putObject(storageKey: string, content: Buffer, contentType = 'application/octet-stream'): Promise<void> {
    const res = await this.signedRequest('PUT', storageKey, content, contentType);
    if (!res.ok) {
      throw new Error(`S3 PUT failed (${res.status}) for key "${storageKey}"`);
    }
  }

  async deleteObject(storageKey: string): Promise<void> {
    await this.signedRequest('DELETE', storageKey).catch(() => undefined);
  }
}
