import { PrismaClient } from '@prisma/client';
import { seedCatalog } from '../src/prisma/catalog-seed';

/** 로컬·테스트용 진입점: `pnpm prisma db seed` */
const prisma = new PrismaClient();
seedCatalog(prisma)
  .then(() => console.log('seed done'))
  .catch((e: unknown) => {
    console.error(e);
    process.exitCode = 1;
  })
  .finally(() => void prisma.$disconnect());
