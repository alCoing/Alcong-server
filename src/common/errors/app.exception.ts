import { HttpException } from '@nestjs/common';
import { ERROR_DEFINITIONS, ErrorCode } from './error-code';

export type ErrorDetails = Record<string, unknown>;

export class AppException extends HttpException {
  constructor(
    readonly code: ErrorCode,
    readonly details: ErrorDetails = {},
    message?: string,
  ) {
    const def = ERROR_DEFINITIONS[code];
    super({ code, message: message ?? def.message, details }, def.status);
  }

  get errorMessage(): string {
    return (this.getResponse() as { message: string }).message;
  }
}
