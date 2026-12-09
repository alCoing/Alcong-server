/** S3 호환 스토리지 추상화. 테스트에서는 가짜 구현을 주입한다 */
export abstract class Storage {
  /** 업로드용 presigned PUT URL */
  abstract presignPut(key: string, contentType: string, ttlSeconds: number): Promise<string>;

  /** 조회용 presigned GET URL */
  abstract presignGet(key: string, ttlSeconds: number): Promise<string>;

  abstract delete(keys: string[]): Promise<void>;

  /** prefix 아래 객체 키 목록 */
  abstract list(prefix: string): Promise<string[]>;
}
