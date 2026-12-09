import { Injectable } from '@nestjs/common';
import { STORAGE_CONFIG } from '../../config/storage';
import { Storage } from './storage';

/** 응답에 넣을 짧은 만료의 presigned GET URL */
@Injectable()
export class StorageUrls {
  constructor(private readonly storage: Storage) {}

  async get(key: string | null | undefined): Promise<string | null> {
    if (!key) return null;
    return this.storage.presignGet(key, STORAGE_CONFIG.downloadUrlTtlSeconds);
  }
}
