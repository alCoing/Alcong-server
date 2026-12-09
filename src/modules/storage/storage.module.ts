import { Global, Module } from '@nestjs/common';
import { S3Storage } from './s3.storage';
import { Storage } from './storage';
import { StorageUrls } from './storage-urls.service';
import { UploadsController } from './uploads.controller';
import { UploadsService } from './uploads.service';

@Global()
@Module({
  controllers: [UploadsController],
  providers: [{ provide: Storage, useClass: S3Storage }, StorageUrls, UploadsService],
  exports: [Storage, StorageUrls, UploadsService],
})
export class StorageModule {}
