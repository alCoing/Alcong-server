import { PrismaClient } from '@prisma/client';
import { ROOM_ITEMS } from '../config/pet';
import { TOPIC_SEEDS } from '../config/topic';

/** 카탈로그 시드: 방 아이템, 주제 풀 (여러 번 실행해도 안전) */
export async function seedCatalog(prisma: PrismaClient): Promise<void> {
  for (const item of ROOM_ITEMS) {
    await prisma.roomItem.upsert({
      where: { id: item.id },
      create: item,
      update: { name: item.name, unlockLevel: item.unlockLevel },
    });
  }
  for (const title of TOPIC_SEEDS) {
    await prisma.topic.upsert({ where: { title }, create: { title }, update: {} });
  }
}

/** 운영 이미지에서 `node dist/prisma/catalog-seed.js` 로 실행 (배포 전 명령) */
if (require.main === module) {
  const prisma = new PrismaClient();
  seedCatalog(prisma)
    .then(() => console.log('seed done'))
    .catch((e: unknown) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
}
