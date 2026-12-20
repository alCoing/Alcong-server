import { UploadPurpose } from '@prisma/client';

/** 업로드·조회 URL 수치 */
export const STORAGE_CONFIG = {
  /** presigned PUT 만료 */
  uploadUrlTtlSeconds: 600,
  /** presigned GET 만료 (짧게) */
  downloadUrlTtlSeconds: 900,
  /** 리소스에 연결되지 않은 업로드를 지우기까지 */
  orphanUploadTtlHours: 24,
} as const;

const IMAGE_TYPES = ['image/png', 'image/jpeg', 'image/webp', 'image/heic'];

/** 용도별 허용 content type */
export const UPLOAD_CONTENT_TYPES: Record<UploadPurpose, readonly string[]> = {
  DRAWING: ['image/png'],
  PHOTO: IMAGE_TYPES,
  PROFILE: IMAGE_TYPES,
  COUPLE_PHOTO: IMAGE_TYPES,
  /** sharp 기본 빌드가 HEIC 을 못 읽어 앱이 JPEG 로 바꿔 올린다 */
  DATE_PHOTO: ['image/jpeg', 'image/png', 'image/webp'],
};
