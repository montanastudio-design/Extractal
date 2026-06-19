import { Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { StorageProvider } from './providers/storage-provider.interface';
import { S3Provider } from './providers/s3.provider';
import { R2Provider } from './providers/r2.provider';
import { LoggingService } from '../logging/logging.service';

@Injectable()
export class FilesService {
  private readonly provider: StorageProvider;

  constructor(
    private readonly configService: ConfigService,
    private readonly s3Provider: S3Provider,
    private readonly r2Provider: R2Provider,
    private readonly logger: LoggingService,
  ) {
    const providerName = configService.get<string>('STORAGE_PROVIDER', 'local');
    this.provider = providerName === 'r2' ? r2Provider : s3Provider;
    this.logger.log(`Storage provider: ${providerName}`, 'FilesService');
  }

  getProvider(): StorageProvider {
    return this.provider;
  }
}
