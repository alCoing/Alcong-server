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

  // 업로드 / 그림
  INVALID_UPLOAD_KEY = 'INVALID_UPLOAD_KEY',
  UNSUPPORTED_CONTENT_TYPE = 'UNSUPPORTED_CONTENT_TYPE',
  DRAWING_NOT_FOUND = 'DRAWING_NOT_FOUND',

  // 펫
  PET_ALREADY_HATCHED = 'PET_ALREADY_HATCHED',
  PET_NOT_HATCHED = 'PET_NOT_HATCHED',
  COUPLE_INFO_REQUIRED = 'COUPLE_INFO_REQUIRED',
  DAILY_LIMIT_REACHED = 'DAILY_LIMIT_REACHED',
  ROOM_ITEM_NOT_FOUND = 'ROOM_ITEM_NOT_FOUND',
  ROOM_ITEM_LOCKED = 'ROOM_ITEM_LOCKED',

  // 오늘의 주제
  TOPIC_NOT_FOUND = 'TOPIC_NOT_FOUND',
  TOPIC_ALREADY_SUBMITTED = 'TOPIC_ALREADY_SUBMITTED',
  TOPIC_CLOSED = 'TOPIC_CLOSED',

  // 채팅
  MESSAGE_NOT_FOUND = 'MESSAGE_NOT_FOUND',

  // 같이 그리기
  CANVAS_SESSION_NOT_FOUND = 'CANVAS_SESSION_NOT_FOUND',
  CANVAS_NOT_JOINED = 'CANVAS_NOT_JOINED',
  STROKE_NOT_FOUND = 'STROKE_NOT_FOUND',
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
  [ErrorCode.DRAWING_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Drawing not found' },
  [ErrorCode.PET_ALREADY_HATCHED]: { status: HttpStatus.CONFLICT, message: 'Pet already hatched' },
  [ErrorCode.PET_NOT_HATCHED]: { status: HttpStatus.BAD_REQUEST, message: 'Pet is still an egg' },
  [ErrorCode.COUPLE_INFO_REQUIRED]: {
    status: HttpStatus.BAD_REQUEST,
    message: 'Couple start date is required first',
  },
  [ErrorCode.DAILY_LIMIT_REACHED]: {
    status: HttpStatus.TOO_MANY_REQUESTS,
    message: 'Daily limit reached',
  },
  [ErrorCode.ROOM_ITEM_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Room item not found' },
  [ErrorCode.ROOM_ITEM_LOCKED]: {
    status: HttpStatus.FORBIDDEN,
    message: 'Room item is not unlocked yet',
  },
  [ErrorCode.TOPIC_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Topic not found' },
  [ErrorCode.TOPIC_ALREADY_SUBMITTED]: {
    status: HttpStatus.CONFLICT,
    message: 'Already submitted. Submissions cannot be changed',
  },
  [ErrorCode.TOPIC_CLOSED]: { status: HttpStatus.GONE, message: 'Topic deadline has passed' },
  [ErrorCode.MESSAGE_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Message not found' },
  [ErrorCode.CANVAS_SESSION_NOT_FOUND]: {
    status: HttpStatus.NOT_FOUND,
    message: 'No active canvas session',
  },
  [ErrorCode.CANVAS_NOT_JOINED]: {
    status: HttpStatus.CONFLICT,
    message: 'Join the canvas first (canvas:join)',
  },
  [ErrorCode.STROKE_NOT_FOUND]: { status: HttpStatus.NOT_FOUND, message: 'Stroke not found' },
};
