import { Storage } from '../../src/modules/storage/storage';

/** 네트워크 없이 URL 형태만 흉내내는 가짜 스토리지 */
export class FakeStorage extends Storage {
  readonly objects = new Set<string>();
  readonly deleted: string[] = [];
  /** 내용이 있는 객체 (테스트에서 put 으로 넣거나 서버가 putObject 로 쓴 것) */
  readonly bodies = new Map<string, { body: Buffer; contentType: string }>();

  /** 앱이 presigned URL 로 올린 것처럼 내용을 넣는다 */
  put(key: string, body: Buffer, contentType = 'image/jpeg'): void {
    this.objects.add(key);
    this.bodies.set(key, { body, contentType });
  }

  async presignPut(key: string, contentType: string, ttlSeconds: number): Promise<string> {
    this.objects.add(key);
    return `https://storage.test/${key}?op=put&type=${encodeURIComponent(contentType)}&ttl=${ttlSeconds}`;
  }

  async presignGet(key: string, ttlSeconds: number): Promise<string> {
    return `https://storage.test/${key}?op=get&ttl=${ttlSeconds}`;
  }

  async getObject(key: string): Promise<Buffer> {
    const found = this.bodies.get(key);
    if (!found) throw new Error(`no such object: ${key}`);
    return found.body;
  }

  async putObject(key: string, body: Buffer, contentType: string): Promise<void> {
    this.put(key, body, contentType);
  }

  async delete(keys: string[]): Promise<void> {
    for (const key of keys) {
      this.objects.delete(key);
      this.bodies.delete(key);
      this.deleted.push(key);
    }
  }

  async list(prefix: string): Promise<string[]> {
    return [...this.objects].filter((k) => k.startsWith(prefix));
  }
}
