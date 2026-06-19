import { Module } from '@nestjs/common';
import { FilesService } from './files.service';
import { S3Provider } from './providers/s3.provider';
import { R2Provider } from './providers/r2.provider';

@Module({
  providers: [FilesService, S3Provider, R2Provider],
  exports: [FilesService],
})
export class FilesModule {}
