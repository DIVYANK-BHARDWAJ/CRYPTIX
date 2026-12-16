import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import * as crypto from 'crypto';
import { EnvConfig } from '../config/env.validation';

// Unambiguous 32-character Crockford-like alphabet (no 0/O, 1/I)
const INVITE_ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const INVITE_CODE_LENGTH = 8;

@Injectable()
export class InvitationCodeService {
  private readonly hmacSecret: string;
  private readonly cipherKey: Buffer;

  constructor(private readonly configService: ConfigService<EnvConfig, true>) {
    this.hmacSecret = this.configService.get('SESSION_SECRET', { infer: true });
    this.cipherKey = crypto
      .createHash('sha256')
      .update(`cryptix-invite-cipher:${this.hmacSecret}`, 'utf8')
      .digest();
  }

  normalize(raw: string): string {
    return raw.trim().toUpperCase();
  }

  generateRawCode(): string {
    let suffix = '';
    for (let i = 0; i < INVITE_CODE_LENGTH; i++) {
      suffix += INVITE_ALPHABET[crypto.randomInt(0, INVITE_ALPHABET.length)];
    }
    return `CRX-${suffix}`;
  }

  hashCode(rawCode: string): string {
    const normalized = this.normalize(rawCode);
    return crypto
      .createHmac('sha256', this.hmacSecret)
      .update(`invite:${normalized}`, 'utf8')
      .digest('hex');
  }

  encryptCode(rawCode: string): string {
    const normalized = this.normalize(rawCode);
    const iv = crypto.randomBytes(12);
    const cipher = crypto.createCipheriv('aes-256-gcm', this.cipherKey, iv);
    const encrypted = Buffer.concat([cipher.update(normalized, 'utf8'), cipher.final()]);
    const tag = cipher.getAuthTag();
    return `${iv.toString('hex')}:${tag.toString('hex')}:${encrypted.toString('hex')}`;
  }

  decryptCode(ciphertext: string | null | undefined): string | null {
    if (!ciphertext) return null;
    try {
      const parts = ciphertext.split(':');
      if (parts.length !== 3) return null;
      const [ivHex, tagHex, dataHex] = parts;
      const decipher = crypto.createDecipheriv(
        'aes-256-gcm',
        this.cipherKey,
        Buffer.from(ivHex, 'hex'),
      );
      decipher.setAuthTag(Buffer.from(tagHex, 'hex'));
      const decrypted = Buffer.concat([
        decipher.update(Buffer.from(dataHex, 'hex')),
        decipher.final(),
      ]);
      return decrypted.toString('utf8');
    } catch {
      return null;
    }
  }
}
