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
 * AWS S3 Storage Provider
 * Install @aws-sdk/client-s3 and @aws-sdk/s3-request-presigner to activate.
 * Architecture stub — implementation ready for Phase 2.
 */
@Injectable()
export class S3Provider implements StorageProvider {
  private readonly bucket: string;
  private readonly region: string;
  private readonly baseUrl: string;

  constructor(private readonly configService: ConfigService) {
    this.bucket = configService.get<string>('AWS_S3_BUCKET', '');
    this.region = configService.get<string>('AWS_REGION', 'us-east-1');
    this.baseUrl = `https://${this.bucket}.s3.${this.region}.amazonaws.com`;
  }

  async upload(_options: UploadOptions): Promise<UploadResult> {
    throw new Error('S3Provider: install @aws-sdk/client-s3 and implement upload()');
  }

  async delete(_options: DeleteOptions): Promise<void> {
    throw new Error('S3Provider: install @aws-sdk/client-s3 and implement delete()');
  }

  async getSignedUrl(_options: GetSignedUrlOptions): Promise<string> {
    throw new Error('S3Provider: install @aws-sdk/s3-request-presigner and implement getSignedUrl()');
  }

  getPublicUrl(key: string): string {
    return `${this.baseUrl}/${key}`;
  }

  async exists(_key: string): Promise<boolean> {
    throw new Error('S3Provider: install @aws-sdk/client-s3 and implement exists()');
  }
}
