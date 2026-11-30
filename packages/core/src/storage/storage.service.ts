import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';

/**
 * Public-asset storage (logos, QR codes, invoice PDFs).
 * `local` writes to disk and is served by the API at /api/uploads; `s3` writes to an S3 bucket
 * fronted by CloudFront (S3_PUBLIC_URL).
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private readonly driver: 'local' | 's3';
  private readonly s3?: S3Client;

  constructor(private readonly config: ConfigService) {
    this.driver = config.get('STORAGE_DRIVER') ?? 'local';
    if (this.driver === 's3') this.s3 = new S3Client({ region: config.get('AWS_REGION') });
  }

  get localDir(): string {
    return resolve(this.config.get<string>('STORAGE_LOCAL_DIR') ?? './uploads');
  }

  async put(key: string, body: Buffer, contentType: string): Promise<string> {
    const safeKey = key.replace(/\.\.+/g, '').replace(/^\/+/, '');
    if (this.driver === 's3') {
      await this.s3!.send(
        new PutObjectCommand({
          Bucket: this.config.getOrThrow('S3_BUCKET'),
          Key: safeKey,
          Body: body,
          ContentType: contentType,
          CacheControl: 'public, max-age=31536000, immutable',
        }),
      );
      return `${this.config.getOrThrow<string>('S3_PUBLIC_URL').replace(/\/$/, '')}/${safeKey}`;
    }
    const path = join(this.localDir, safeKey);
    await mkdir(dirname(path), { recursive: true });
    await writeFile(path, body);
    this.logger.debug(`Stored ${safeKey} locally`);
    return `${this.config.get<string>('API_URL')}/api/uploads/${safeKey}`;
  }
}
