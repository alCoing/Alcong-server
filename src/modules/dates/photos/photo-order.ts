import { DatePhoto } from '@prisma/client';

/** 배치 순서: photoOrder 에 있는 사진 먼저, 나머지는 촬영 시각순 */
export function orderPhotos<T extends Pick<DatePhoto, 'id'>>(photos: T[], order: string[]): T[] {
  const byId = new Map(photos.map((p) => [p.id, p]));
  const placed = order.flatMap((id) => {
    const photo = byId.get(id);
    return photo ? [photo] : [];
  });
  const placedIds = new Set(placed.map((p) => p.id));
  return [...placed, ...photos.filter((p) => !placedIds.has(p.id))];
}

/** 대표 사진: 정한 사진이 남아 있으면 그것, 아니면 배치 첫 사진 */
export function coverOf<T extends Pick<DatePhoto, 'id'>>(
  ordered: T[],
  coverPhotoId: string | null,
): T | null {
  return ordered.find((p) => p.id === coverPhotoId) ?? ordered[0] ?? null;
}
