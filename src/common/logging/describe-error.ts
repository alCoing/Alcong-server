import { Prisma } from '@prisma/client';

/**
 * 로그용 오류 설명. Prisma 오류 메시지는 호출 인자(메시지 본문, 업로드 키 등)를 그대로 담을 수 있어
 * 종류·코드·모델만 남긴다. 그 밖의 오류는 stack.
 */
export function describeError(e: unknown): string {
  if (
    e instanceof Prisma.PrismaClientKnownRequestError ||
    e instanceof Prisma.PrismaClientValidationError ||
    e instanceof Prisma.PrismaClientUnknownRequestError ||
    e instanceof Prisma.PrismaClientRustPanicError ||
    e instanceof Prisma.PrismaClientInitializationError
  ) {
    const code = 'code' in e ? ` code=${String(e.code)}` : '';
    const model = e instanceof Prisma.PrismaClientKnownRequestError ? e.meta?.modelName : undefined;
    const meta = typeof model === 'string' ? ` model=${model}` : '';
    return `${e.name}${code}${meta}`;
  }
  if (e instanceof Error) return e.stack ?? `${e.name}: ${e.message}`;
  return String(e);
}
