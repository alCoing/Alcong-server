import { Logger } from '@nestjs/common';
import { ClassConstructor, plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';
import { AppException } from '../../common/errors/app.exception';
import { ERROR_DEFINITIONS, ErrorCode } from '../../common/errors/error-code';
import { describeError } from '../../common/logging/describe-error';

export interface WsAck {
  ok: boolean;
  error?: { code: ErrorCode; message: string; details: Record<string, unknown> };
}

const logger = new Logger('WsAck');

/**
 * 클라이언트 → 서버 이벤트의 ack. 성공은 { ok: true, ...결과 }, 실패는 { ok: false, error }
 */
export async function wsAck<T extends object>(
  handler: () => Promise<T | void>,
): Promise<WsAck & Partial<T>> {
  try {
    const result = await handler();
    return { ok: true, ...(result ?? {}) } as WsAck & Partial<T>;
  } catch (e) {
    // 실패 응답에는 결과 필드가 없다 (Partial<T> 이므로 안전)
    return failure(e) as WsAck & Partial<T>;
  }
}

function failure(e: unknown): WsAck {
  if (e instanceof AppException) {
    return { ok: false, error: { code: e.code, message: e.errorMessage, details: e.details } };
  }
  logger.error(describeError(e));
  return {
    ok: false,
    error: {
      code: ErrorCode.INTERNAL_ERROR,
      message: ERROR_DEFINITIONS[ErrorCode.INTERNAL_ERROR].message,
      details: {},
    },
  };
}

/** HTTP ValidationPipe 와 같은 규칙(whitelist, forbidNonWhitelisted)으로 소켓 payload 검증 */
export async function validatePayload<T extends object>(
  cls: ClassConstructor<T>,
  payload: unknown,
): Promise<T> {
  if (typeof payload !== 'object' || payload === null) {
    throw new AppException(ErrorCode.VALIDATION_FAILED, { errors: ['payload must be an object'] });
  }
  const instance = plainToInstance(cls, payload);
  const errors = await validate(instance, { whitelist: true, forbidNonWhitelisted: true });
  if (errors.length > 0) {
    const messages = errors.flatMap((err) => Object.values(err.constraints ?? {}));
    throw new AppException(ErrorCode.VALIDATION_FAILED, { errors: messages });
  }
  return instance;
}
