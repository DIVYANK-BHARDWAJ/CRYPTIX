import { ConfigService } from '@nestjs/config';
import { EnvConfig } from '../config/env.validation';
import { EvidenceStorageService } from './evidence-storage.service';
import { S3StorageService } from './s3-storage.service';

describe('EvidenceStorageService', () => {
  const mockConfig = {
    get: (key: keyof EnvConfig) => {
      if (key === 'MAX_EVIDENCE_FILE_BYTES') return 5 * 1024 * 1024;
      if (key === 'SIGNED_URL_TTL_SECONDS') return 60;
      return undefined;
    },
  } as unknown as ConfigService<EnvConfig, true>;

  const mockS3 = {} as unknown as S3StorageService;
  const service = new EvidenceStorageService(mockConfig, mockS3);

  it('rejects path traversal and prohibited extensions', () => {
    expect(() => service.sanitizeFileName('../secret.pdf')).toThrow();
    expect(() => service.sanitizeFileName('dir/file.pdf')).toThrow();
    expect(() =>
      service.validateEvidenceBuffer({
        originalFileName: 'audio.wav',
        mimeType: 'audio/wav',
        buffer: Buffer.from('RIFF....WAVE'),
      }),
    ).toThrow();
    expect(() =>
      service.validateEvidenceBuffer({
        originalFileName: 'bad.svg',
        mimeType: 'image/svg+xml',
        buffer: Buffer.from('<svg></svg>'),
      }),
    ).toThrow();
  });

  it('validates PDF and PNG magic signatures and computes SHA-256', () => {
    const pdf = Buffer.from('%PDF-1.4\n%test');
    const validated = service.validateEvidenceBuffer({
      originalFileName: 'Financial_Report.pdf',
      mimeType: 'application/pdf',
      buffer: pdf,
    });
    expect(validated.safeFileName).toBe('Financial_Report.pdf');
    expect(validated.sha256Checksum).toHaveLength(64);

    expect(() =>
      service.validateEvidenceBuffer({
        originalFileName: 'Fake.pdf',
        mimeType: 'application/pdf',
        buffer: Buffer.from('NOT_A_PDF'),
      }),
    ).toThrow();
  });

  it('rejects macro-enabled XLSX payloads and builds opaque storage keys', () => {
    const fakeMacroXlsx = Buffer.concat([
      Buffer.from('PK\x03\x04'),
      Buffer.from('xl/vbaProject.bin'),
    ]);
    expect(() =>
      service.validateEvidenceBuffer({
        originalFileName: 'Book.xlsx',
        mimeType: 'application/vnd.openxmlformats-officedocument.spreadsheetml.sheet',
        buffer: fakeMacroXlsx,
      }),
    ).toThrow();

    const key = service.buildOpaqueStorageKey('evt-1', 'var-1', 'Financial_Report.pdf');
    expect(key).toMatch(/^evidence\/evt-1\/var-1\/[0-9a-f-]+\.pdf$/);
  });
});
