import { Global, Module } from '@nestjs/common';
import { S3StorageService } from './s3-storage.service';
import { EvidenceStorageService } from './evidence-storage.service';

@Global()
@Module({
  providers: [S3StorageService, EvidenceStorageService],
  exports: [S3StorageService, EvidenceStorageService],
})
export class ResourcesModule {}
