import { Injectable, Logger } from '@nestjs/common';
import { ImageStatus } from '@prisma/client';
import sharp from 'sharp';
import { DATE_CONFIG } from '../../../config/date';
import { PrismaService } from '../../../prisma/prisma.service';
import { Storage } from '../../storage/storage';

/** 원본 키에서 파생 키 만들기: a/b/uuid.jpg → a/b/uuid_thumb.jpg */
export function derivedKey(originalKey: string, suffix: 'thumb' | 'display'): string {
  const base = originalKey.replace(/\.[^./]+$/, '');
  return `${base}_${suffix}.jpg`;
}

/**
 * 썸네일·표시용 이미지 생성 (명세 §4.9).
 * EXIF 방향대로 회전한 뒤 메타데이터(위치 포함)를 모두 지운 JPEG 로 저장한다.
 * sharp 는 withMetadata/keepExif 를 부르지 않으면 메타데이터를 쓰지 않는다.
 */
@Injectable()
export class PhotoImageService {
  private readonly logger = new Logger(PhotoImageService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly storage: Storage,
  ) {}

  async generate(photoId: string): Promise<void> {
    const photo = await this.prisma.datePhoto.findUnique({ where: { id: photoId } });
    if (!photo || photo.imageStatus === ImageStatus.READY) return;

    const original = await this.storage.getObject(photo.originalKey);
    const { thumbMaxPx, displayMaxPx } = DATE_CONFIG.photos;
    const [thumb, display] = await Promise.all([
      this.render(original, thumbMaxPx),
      this.render(original, displayMaxPx),
    ]);
    // 앱이 크기를 안 보냈으면 원본(회전 적용) 크기
    const meta = photo.width && photo.height ? null : await sharp(original).metadata();
    const thumbKey = derivedKey(photo.originalKey, 'thumb');
    const displayKey = derivedKey(photo.originalKey, 'display');
    await this.storage.putObject(thumbKey, thumb.data, 'image/jpeg');
    await this.storage.putObject(displayKey, display.data, 'image/jpeg');

    // 사진이 그 사이 지워졌으면 만든 파일도 지운다
    const { count } = await this.prisma.datePhoto.updateMany({
      where: { id: photoId },
      data: {
        thumbKey,
        displayKey,
        imageStatus: ImageStatus.READY,
        width: photo.width ?? meta?.autoOrient.width ?? null,
        height: photo.height ?? meta?.autoOrient.height ?? null,
      },
    });
    if (count === 0) await this.storage.delete([thumbKey, displayKey]);
  }

  async markFailed(photoId: string): Promise<void> {
    await this.prisma.datePhoto.updateMany({
      where: { id: photoId, imageStatus: ImageStatus.PENDING },
      data: { imageStatus: ImageStatus.FAILED },
    });
    this.logger.warn(`photo image failed photoId=${photoId}`);
  }

  private async render(input: Buffer, maxPx: number) {
    const { data, info } = await sharp(input)
      .rotate()
      .resize({ width: maxPx, height: maxPx, fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: DATE_CONFIG.photos.jpegQuality })
      .toBuffer({ resolveWithObject: true });
    return { data, width: info.width, height: info.height };
  }
}
