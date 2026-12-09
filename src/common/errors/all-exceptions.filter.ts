import {
  ArgumentsHost,
  Catch,
  ExceptionFilter,
  HttpException,
  HttpStatus,
  Logger,
} from '@nestjs/common';
import { Response } from 'express';
import { AppException } from './app.exception';
import { ERROR_DEFINITIONS, ErrorCode } from './error-code';
import { describeError } from '../logging/describe-error';

interface ErrorBody {
  code: ErrorCode;
  message: string;
  details: Record<string, unknown>;
}

const STATUS_TO_CODE: Partial<Record<number, ErrorCode>> = {
  [HttpStatus.BAD_REQUEST]: ErrorCode.VALIDATION_FAILED,
  [HttpStatus.UNAUTHORIZED]: ErrorCode.UNAUTHORIZED,
  [HttpStatus.FORBIDDEN]: ErrorCode.FORBIDDEN,
  [HttpStatus.NOT_FOUND]: ErrorCode.NOT_FOUND,
  [HttpStatus.CONFLICT]: ErrorCode.CONFLICT,
  [HttpStatus.TOO_MANY_REQUESTS]: ErrorCode.TOO_MANY_REQUESTS,
};

/** 모든 에러를 { error: { code, message, details } } 로 변환 */
@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger(AllExceptionsFilter.name);

  catch(exception: unknown, host: ArgumentsHost): void {
    if (host.getType() !== 'http') {
      throw exception;
    }
    const res = host.switchToHttp().getResponse<Response>();
    const { status, body } = this.toBody(exception);
    if (status >= 500) {
      this.logger.error(describeError(exception));
    }
    const retryAfter = body.details.retryAfterSeconds;
    if (typeof retryAfter === 'number') res.setHeader('Retry-After', String(retryAfter));
    res.status(status).json({ error: body });
  }

  toBody(exception: unknown): { status: number; body: ErrorBody } {
    if (exception instanceof AppException) {
      return {
        status: exception.getStatus(),
        body: {
          code: exception.code,
          message: exception.errorMessage,
          details: exception.details,
        },
      };
    }
    if (exception instanceof HttpException) {
      const status = exception.getStatus();
      const code = STATUS_TO_CODE[status] ?? ErrorCode.INTERNAL_ERROR;
      const response = exception.getResponse();
      const details: Record<string, unknown> = {};
      if (typeof response === 'object' && response !== null && 'message' in response) {
        const message = response.message;
        if (Array.isArray(message)) details.errors = message;
      }
      return {
        status,
        body: { code, message: ERROR_DEFINITIONS[code].message, details },
      };
    }
    const code = ErrorCode.INTERNAL_ERROR;
    return {
      status: HttpStatus.INTERNAL_SERVER_ERROR,
      body: { code, message: ERROR_DEFINITIONS[code].message, details: {} },
    };
  }
}
