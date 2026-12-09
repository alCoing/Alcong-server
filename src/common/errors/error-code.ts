import { HttpStatus } from '@nestjs/common';

/**
 * 앱 전체 에러 코드. 응답 형식: { error: { code, message, details } }
 * 새 코드는 여기에만 추가한다.
 */
export enum ErrorCode {
  VALIDATION_FAILED = 'VALIDATION_FAILED',
  UNAUTHORIZED = 'UNAUTHORIZED',
  FORBIDDEN = 'FORBIDDEN',
  NOT_FOUND = 'NOT_FOUND',
  CONFLICT = 'CONFLICT',
  TOO_MANY_REQUESTS = 'TOO_MANY_REQUESTS',
  INTERNAL_ERROR = 'INTERNAL_ERROR',
}

interface ErrorDefinition {
  status: HttpStatus;
  message: string;
}

export const ERROR_DEFINITIONS: Record<ErrorCode, ErrorDefinition> = {
  [ErrorCode.VALIDATION_FAILED]: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Request validation failed',
  },
  [ErrorCode.UNAUTHORIZED]: { status: HttpStatus.UNAUTHORIZED, message: 'Authentication required' },
  [ErrorCode.FORBIDDEN]: { status: HttpStatus.FORBIDDEN, message: 'Forbidden' },
  [ErrorCode.NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Resource not found' },
  [ErrorCode.CONFLICT]: { status: HttpStatus.CONFLICT, message: 'Conflict' },
  [ErrorCode.TOO_MANY_REQUESTS]: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: 'Too many requests',
  },
  [ErrorCode.INTERNAL_ERROR]: {
    status: HttpStatus.INTERNAL_SERVER_ERROR,
    message: 'Internal server error',
  },
};
