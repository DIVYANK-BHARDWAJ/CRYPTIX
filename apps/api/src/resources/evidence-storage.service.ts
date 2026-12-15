import { HttpStatus, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import * as path from 'path';
import { CRYPTIX_ERROR_CODES } from '@cryptix/shared';
import { EnvConfig } from '../config/env.validation';
import { CryptixHttpException } from '../common/exceptions/cryptix.exception';
import { S3StorageService } from './s3-storage.service';

export interface ValidatedEvidenceFile {
  safeFileName: string;
  mimeType: string;
  fileSizeBytes: number;
  sha256Checksum: string;
}

const ALLOWED_EXTENSION_MIME_MAP: Record<string, string[]> = {
  '.pdf': ['application/pdf'],
  '.xlsx': ['application/vnd.openxmlformats-officedocument.spreadsheetml.sheet'],
  '.json': ['application/json', 'text/json'],
  '.png': ['image/png'],
  '.jpg': ['image/jpeg'],
  '.jpeg': ['image/jpeg'],
  '.csv': ['text/csv', 'application/csv', 'text/plain'],
};

@Injectable()
export class EvidenceStorageService {
  private readonly maxBytes: number;
  private readonly signedUrlTtlSeconds: number;

  constructor(
    private readonly configService: ConfigService<EnvConfig, true>,
    private readonly s3Storage: S3StorageService,
  ) {
    this.maxBytes = this.configService.get('MAX_EVIDENCE_FILE_BYTES', { infer: true });
    this.signedUrlTtlSeconds = this.configService.get('SIGNED_URL_TTL_SECONDS', { infer: true });
  }

  sanitizeFileName(rawFileName: string): string {
    if (
      !rawFileName ||
      rawFileName.includes('..') ||
      rawFileName.includes('/') ||
      rawFileName.includes('\\') ||
      rawFileName.includes('\0')
    ) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
        'Invalid evidence filename',
        HttpStatus.BAD_REQUEST,
      );
    }

    const base = path.basename(rawFileName).trim();
    const cleaned = base.replace(/[^a-zA-Z0-9._-]/g, '_');
    if (!cleaned || cleaned.startsWith('.')) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.VALIDATION_ERROR,
        'Invalid evidence filename',
        HttpStatus.BAD_REQUEST,
      );
    }
    return cleaned.slice(0, 200);
  }

  validateEvidenceBuffer(params: {
    originalFileName: string;
    mimeType: string;
    buffer: Buffer;
  }): ValidatedEvidenceFile {
    const safeFileName = this.sanitizeFileName(params.originalFileName);
    const ext = path.extname(safeFileName).toLowerCase();
    const allowedMimes = ALLOWED_EXTENSION_MIME_MAP[ext];

    if (!allowedMimes || !allowedMimes.includes(params.mimeType.toLowerCase())) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
        `Unsupported evidence file type "${ext}" (${params.mimeType})`,
        HttpStatus.UNSUPPORTED_MEDIA_TYPE,
      );
    }

    if (params.buffer.length === 0 || params.buffer.length > this.maxBytes) {
      throw new CryptixHttpException(
        CRYPTIX_ERROR_CODES.FILE_TOO_LARGE,
        `Evidence file size must be between 1 byte and ${this.maxBytes} bytes`,
        HttpStatus.PAYLOAD_TOO_LARGE,
      );
    }

    this.verifyFileSignature(ext, params.buffer);

    return {
      safeFileName,
      mimeType: allowedMimes[0],
      fileSizeBytes: params.buffer.length,
      sha256Checksum: this.computeSha256(params.buffer),
    };
  }

  private verifyFileSignature(ext: string, buffer: Buffer): void {
    switch (ext) {
      case '.pdf': {
        if (buffer.subarray(0, 5).toString('ascii') !== '%PDF-') {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
            'Invalid PDF file signature',
            HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          );
        }
        return;
      }
      case '.png': {
        const pngSig = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        if (!buffer.subarray(0, 8).equals(pngSig)) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
            'Invalid PNG file signature',
            HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          );
        }
        return;
      }
      case '.jpg':
      case '.jpeg': {
        if (buffer.length < 3 || buffer[0] !== 0xff || buffer[1] !== 0xd8 || buffer[2] !== 0xff) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
            'Invalid JPEG file signature',
            HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          );
        }
        return;
      }
      case '.xlsx': {
        if (buffer.subarray(0, 4).toString('binary') !== 'PK\x03\x04') {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
            'Invalid XLSX archive signature',
            HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          );
        }
        if (buffer.includes(Buffer.from('vbaProject.bin', 'ascii'))) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
            'Macro-enabled spreadsheets are prohibited',
            HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          );
        }
        return;
      }
      case '.json': {
        try {
          JSON.parse(buffer.toString('utf8'));
        } catch {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
            'Invalid JSON evidence file',
            HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          );
        }
        return;
      }
      case '.csv': {
        if (buffer.includes(0x00)) {
          throw new CryptixHttpException(
            CRYPTIX_ERROR_CODES.UNSUPPORTED_MEDIA_TYPE,
            'Invalid CSV evidence file',
            HttpStatus.UNSUPPORTED_MEDIA_TYPE,
          );
        }
        return;
      }
    }
  }

  computeSha256(buffer: Buffer): string {
    return crypto.createHash('sha256').update(buffer).digest('hex');
  }

  buildOpaqueStorageKey(eventId: string, ownerScopeId: string, safeFileName: string): string {
    const ext = path.extname(safeFileName).toLowerCase();
    return `evidence/${eventId}/${ownerScopeId}/${crypto.randomUUID()}${ext}`;
  }

  async uploadEvidence(params: {
    eventId: string;
    ownerScopeId: string;
    originalFileName: string;
    mimeType: string;
    buffer: Buffer;
  }): Promise<ValidatedEvidenceFile & { storageKey: string }> {
    const validated = this.validateEvidenceBuffer(params);
    const storageKey = this.buildOpaqueStorageKey(
      params.eventId,
      params.ownerScopeId,
      validated.safeFileName,
    );
    await this.s3Storage.putObject(storageKey, params.buffer, validated.mimeType);
    return {
      ...validated,
      storageKey,
    };
  }

  async verifyStoredObject(params: {
    storageKey: string;
    expectedSizeBytes: number;
    expectedSha256: string;
  }): Promise<{ ok: boolean; actualSizeBytes?: number; actualSha256?: string }> {
    try {
      const buf = await this.s3Storage.getObjectBuffer(params.storageKey);
      const actualSha256 = this.computeSha256(buf);
      const ok =
        buf.length === params.expectedSizeBytes &&
        actualSha256.toLowerCase() === params.expectedSha256.toLowerCase();
      return {
        ok,
        actualSizeBytes: buf.length,
        actualSha256,
      };
    } catch {
      return { ok: false };
    }
  }

  createSignedDownloadUrl(params: {
    storageKey: string;
    downloadFileName: string;
    mimeType: string;
    expiresInSeconds?: number;
  }): { downloadUrl: string; expiresInSeconds: number } {
    const ttl = params.expiresInSeconds ?? this.signedUrlTtlSeconds;
    const downloadUrl = this.s3Storage.generatePresignedDownloadUrl({
      storageKey: params.storageKey,
      downloadFileName: params.downloadFileName,
      mimeType: params.mimeType,
      expiresInSeconds: ttl,
    });
    return { downloadUrl, expiresInSeconds: ttl };
  }
}
