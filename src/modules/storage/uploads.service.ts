import { randomUUID } from 'node:crypto';
import { Injectable } from '@nestjs/common';
import { Prisma, UploadPurpose } from '@prisma/client';
import { AppException } from '../../common/errors/app.exception';
import { ErrorCode } from '../../common/errors/error-code';
import { Clock } from '../../common/time/clock';
import { STORAGE_CONFIG, UPLOAD_CONTENT_TYPES } from '../../config/storage';
import { PrismaService } from '../../prisma/prisma.service';
import { PresignResponseDto } from './dto/presign.dto';
import { Storage } from './storage';

type Tx = Prisma.TransactionClient;

const EXTENSIONS: Record<string, string> = {
  'image/png': 'png',
  'image/jpeg': 'jpg',
  'image/webp': 'webp',
  'image/heic': 'heic',
  'application/json': 'json',
};

const COUPLE_PURPOSES = new Set<UploadPurpose>([
  UploadPurpose.DRAWING,
  UploadPurpose.DRAWING_MONO,
  UploadPurpose.STROKES,
  UploadPurpose.PHOTO,
  UploadPurpose.COUPLE_PHOTO,
]);

const FOLDERS: Record<UploadPurpose, string> = {
  DRAWING: 'drawings',
  DRAWING_MONO: 'drawings',
  STROKES: 'strokes',
  PHOTO: 'photos',
  COUPLE_PHOTO: 'couple-photo',
  PROFILE: 'profile',
};

export interface ClaimScope {
  userId: string;
  coupleId?: string;
  purpose: UploadPurpose;
}

/** 키는 추측 불가능한 UUID 경로. 예: couples/{coupleId}/drawings/{uuid}.png */
export function buildUploadKey(
  purpose: UploadPurpose,
  owner: { userId: string; coupleId?: string },
  contentType: string,
): string {
  const suffix = purpose === UploadPurpose.DRAWING_MONO ? '-mono' : '';
  const file = `${randomUUID()}${suffix}.${EXTENSIONS[contentType]}`;
  if (purpose === UploadPurpose.PROFILE) return `users/${owner.userId}/${FOLDERS[purpose]}/${file}`;
  return `couples/${owner.coupleId}/${FOLDERS[purpose]}/${file}`;
}

@Injectable()
export class UploadsService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: Storage,
    private readonly clock: Clock,
  ) {}

  async presign(
    owner: { userId: string; coupleId: string | null },
    purpose: UploadPurpose,
    contentType: string,
  ): Promise<PresignResponseDto> {
    if (!UPLOAD_CONTENT_TYPES[purpose].includes(contentType)) {
      throw new AppException(ErrorCode.UNSUPPORTED_CONTENT_TYPE, {
        allowed: UPLOAD_CONTENT_TYPES[purpose],
      });
    }
    const needsCouple = COUPLE_PURPOSES.has(purpose);
    if (needsCouple && !owner.coupleId) throw new AppException(ErrorCode.COUPLE_NOT_FOUND);
    const coupleId = needsCouple ? (owner.coupleId ?? undefined) : undefined;

    const key = buildUploadKey(purpose, { userId: owner.userId, coupleId }, contentType);
    const ttl = STORAGE_CONFIG.uploadUrlTtlSeconds;
    await this.prisma.upload.create({
      data: {
        key,
        userId: owner.userId,
        coupleId: coupleId ?? null,
        purpose,
        contentType,
        createdAt: this.clock.now(),
      },
    });
    return {
      key,
      uploadUrl: await this.storage.presignPut(key, contentType, ttl),
      expiresAt: new Date(this.clock.now().getTime() + ttl * 1000),
    };
  }

  /**
   * 업로드 키를 리소스에 연결한다. 내가 발급받은 키이고 용도·커플이 맞아야 한다.
   * 다른 사람이나 다른 커플의 키는 INVALID_UPLOAD_KEY.
   */
  async claim(key: string, scope: ClaimScope, tx: Tx = this.prisma): Promise<void> {
    const upload = await tx.upload.findUnique({ where: { key } });
    const valid =
      upload &&
      upload.userId === scope.userId &&
      upload.purpose === scope.purpose &&
      (scope.coupleId === undefined || upload.coupleId === scope.coupleId);
    if (!valid)
      throw new AppException(ErrorCode.INVALID_UPLOAD_KEY, { key, purpose: scope.purpose });
    if (!upload.attachedAt) {
      await tx.upload.update({ where: { key }, data: { attachedAt: this.clock.now() } });
    }
  }
}
