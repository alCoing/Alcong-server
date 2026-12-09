import { PrismaClient } from '@prisma/client';
import { ROOM_ITEMS } from '../src/config/pet';
import { TOPIC_SEEDS } from '../src/config/topic';

/** 카탈로그 시드 (여러 번 실행해도 안전) */
export async function seed(prisma: PrismaClient): Promise<void> {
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

if (require.main === module) {
  const prisma = new PrismaClient();
  seed(prisma)
    .then(() => console.log('seed done'))
    .catch((e: unknown) => {
      console.error(e);
      process.exitCode = 1;
    })
    .finally(() => void prisma.$disconnect());
}
