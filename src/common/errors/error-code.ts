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

  // 인증
  INVALID_SOCIAL_TOKEN = 'INVALID_SOCIAL_TOKEN',
  SOCIAL_PROVIDER_UNAVAILABLE = 'SOCIAL_PROVIDER_UNAVAILABLE',
  INVALID_REFRESH_TOKEN = 'INVALID_REFRESH_TOKEN',
  REFRESH_TOKEN_REUSED = 'REFRESH_TOKEN_REUSED',

  // 커플
  CODE_NOT_FOUND = 'CODE_NOT_FOUND',
  CODE_EXPIRED = 'CODE_EXPIRED',
  CODE_OWN = 'CODE_OWN',
  ALREADY_COUPLED = 'ALREADY_COUPLED',
  INVITE_LOCKED = 'INVITE_LOCKED',
  COUPLE_NOT_FOUND = 'COUPLE_NOT_FOUND',
  INVALID_START_DATE = 'INVALID_START_DATE',

  // 업로드
  INVALID_UPLOAD_KEY = 'INVALID_UPLOAD_KEY',
  UNSUPPORTED_CONTENT_TYPE = 'UNSUPPORTED_CONTENT_TYPE',

  // 채팅
  MESSAGE_NOT_FOUND = 'MESSAGE_NOT_FOUND',

  // 데이트
  DATE_NOT_FOUND = 'DATE_NOT_FOUND',
  DATE_NOT_ACTIVE = 'DATE_NOT_ACTIVE',
  DATE_STAY_NOT_FOUND = 'DATE_STAY_NOT_FOUND',
  DATE_PHOTO_NOT_FOUND = 'DATE_PHOTO_NOT_FOUND',
  PHOTO_OUT_OF_DATE_RANGE = 'PHOTO_OUT_OF_DATE_RANGE',

  // 수첩
  JOURNAL_NOT_FOUND = 'JOURNAL_NOT_FOUND',
  JOURNAL_VERSION_CONFLICT = 'JOURNAL_VERSION_CONFLICT',
  JOURNAL_INVALID_PHOTO = 'JOURNAL_INVALID_PHOTO',
  JOURNAL_ATTACHMENT_NOT_FOUND = 'JOURNAL_ATTACHMENT_NOT_FOUND',
  JOURNAL_ATTACHMENT_LIMIT = 'JOURNAL_ATTACHMENT_LIMIT',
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
  [ErrorCode.INVALID_SOCIAL_TOKEN]: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Social login token is invalid',
  },
  [ErrorCode.SOCIAL_PROVIDER_UNAVAILABLE]: {
    status: HttpStatus.BAD_GATEWAY,
    message: 'Social login provider is unavailable',
  },
  [ErrorCode.INVALID_REFRESH_TOKEN]: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Refresh token is invalid or expired',
  },
  [ErrorCode.REFRESH_TOKEN_REUSED]: {
    status: HttpStatus.UNAUTHORIZED,
    message: 'Refresh token reuse detected. All sessions were revoked',
  },
  [ErrorCode.CODE_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Invite code not found' },
  [ErrorCode.CODE_EXPIRED]: { status: HttpStatus.GONE, message: 'Invite code expired' },
  [ErrorCode.CODE_OWN]: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Cannot use your own invite code',
  },
  [ErrorCode.ALREADY_COUPLED]: { status: HttpStatus.CONFLICT, message: 'Already in a couple' },
  [ErrorCode.INVITE_LOCKED]: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: 'Too many failed attempts. Try again later',
  },
  [ErrorCode.COUPLE_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Couple not found' },
  [ErrorCode.INVALID_START_DATE]: {
    status: HttpStatus.BAD_REQUEST,
    message: 'startedAt cannot be in the future',
  },
  [ErrorCode.INVALID_UPLOAD_KEY]: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Upload key is invalid for this request',
  },
  [ErrorCode.UNSUPPORTED_CONTENT_TYPE]: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Content type is not allowed for this purpose',
  },
  [ErrorCode.DATE_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Date not found' },
  [ErrorCode.DATE_NOT_ACTIVE]: {
    status: HttpStatus.CONFLICT,
    message: 'Date has ended and no longer accepts locations',
  },
  [ErrorCode.DATE_STAY_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Stay not found' },
  [ErrorCode.DATE_PHOTO_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Photo not found' },
  [ErrorCode.PHOTO_OUT_OF_DATE_RANGE]: {
    status: HttpStatus.UNPROCESSABLE_ENTITY,
    message: 'Photo was not taken during the date',
  },
  [ErrorCode.JOURNAL_NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Journal page not found (the date may still be in progress)',
  },
  [ErrorCode.JOURNAL_VERSION_CONFLICT]: {
    status: HttpStatus.CONFLICT,
    message: 'Journal page was changed by someone else',
  },
  [ErrorCode.JOURNAL_INVALID_PHOTO]: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Photo does not belong to this date',
  },
  [ErrorCode.JOURNAL_ATTACHMENT_NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'Attachment not found',
  },
  [ErrorCode.JOURNAL_ATTACHMENT_LIMIT]: {
    status: HttpStatus.CONFLICT,
    message: 'Too many attachments on this page',
  },
  [ErrorCode.MESSAGE_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Message not found' },
};
