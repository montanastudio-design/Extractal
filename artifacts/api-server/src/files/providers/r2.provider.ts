import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import {
  StorageProvider,
  UploadOptions,
  UploadResult,
  DeleteOptions,
  GetSignedUrlOptions,
} from './storage-provider.interface';

/**
 * Cloudflare R2 Storage Provider
 * R2 is S3-compatible — uses @aws-sdk/client-s3 with a custom endpoint.
 * Architecture stub — implementation ready for Phase 2.
 */
@Injectable()
export class R2Provider implements StorageProvider {
  private readonly bucket: string;
  private readonly accountId: string;
  private readonly publicDomain: string;

  constructor(private readonly configService: ConfigService) {
    this.bucket = configService.get<string>('R2_BUCKET', '');
    this.accountId = configService.get<string>('R2_ACCOUNT_ID', '');
    this.publicDomain = configService.get<string>('R2_PUBLIC_DOMAIN', '');
  }

  get endpoint(): string {
    return `https://${this.accountId}.r2.cloudflarestorage.com`;
  }

  async upload(_options: UploadOptions): Promise<UploadResult> {
    throw new Error('R2Provider: install @aws-sdk/client-s3 with R2 endpoint and implement upload()');
  }

  async delete(_options: DeleteOptions): Promise<void> {
    throw new Error('R2Provider: install @aws-sdk/client-s3 with R2 endpoint and implement delete()');
  }

  async getSignedUrl(_options: GetSignedUrlOptions): Promise<string> {
    throw new Error('R2Provider: install @aws-sdk/s3-request-presigner and implement getSignedUrl()');
  }

  getPublicUrl(key: string): string {
    return `${this.publicDomain}/${key}`;
  }

  async exists(_key: string): Promise<boolean> {
    throw new Error('R2Provider: install @aws-sdk/client-s3 with R2 endpoint and implement exists()');
  }
}
