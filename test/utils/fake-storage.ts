import { Storage } from '../../src/modules/storage/storage';

/** 네트워크 없이 URL 형태만 흉내내는 가짜 스토리지 */
export class FakeStorage extends Storage {
  readonly objects = new Set<string>();
  readonly deleted: string[] = [];

  async presignPut(key: string, contentType: string, ttlSeconds: number): Promise<string> {
    this.objects.add(key);
    return `https://storage.test/${key}?op=put&type=${encodeURIComponent(contentType)}&ttl=${ttlSeconds}`;
  }

  async presignGet(key: string, ttlSeconds: number): Promise<string> {
    return `https://storage.test/${key}?op=get&ttl=${ttlSeconds}`;
  }

  async delete(keys: string[]): Promise<void> {
    for (const key of keys) {
      this.objects.delete(key);
      this.deleted.push(key);
    }
  }

  async list(prefix: string): Promise<string[]> {
    return [...this.objects].filter((k) => k.startsWith(prefix));
  }
}
