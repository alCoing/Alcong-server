import { josa, subject } from '../../common/text/josa';

export enum NotificationType {
  DRAWING_RECEIVED = 'DRAWING_RECEIVED',
  LOCKSCREEN_RECEIVED = 'LOCKSCREEN_RECEIVED',
  CHAT_MESSAGE = 'CHAT_MESSAGE',
  TOPIC_ARRIVED = 'TOPIC_ARRIVED',
  TOPIC_PARTNER_SUBMITTED = 'TOPIC_PARTNER_SUBMITTED',
  TOPIC_DEADLINE_SOON = 'TOPIC_DEADLINE_SOON',
  TOPIC_REVEALED = 'TOPIC_REVEALED',
  PARTNER_DRAWING = 'PARTNER_DRAWING',
  PET_HUNGRY = 'PET_HUNGRY',
  ANNIVERSARY = 'ANNIVERSARY',
  COUPLE_CONNECTED = 'COUPLE_CONNECTED',
  COUPLE_DISCONNECTED = 'COUPLE_DISCONNECTED',
  PARTNER_DELETED = 'PARTNER_DELETED',
}

/** 알림 종류 → 사용자 설정 토글 (명세 §4.13) */
export const PREF_BY_TYPE = {
  DRAWING_RECEIVED: 'drawing',
  LOCKSCREEN_RECEIVED: 'drawing',
  CHAT_MESSAGE: 'chat',
  TOPIC_ARRIVED: 'topic',
  TOPIC_PARTNER_SUBMITTED: 'topic',
  TOPIC_DEADLINE_SOON: 'topic',
  TOPIC_REVEALED: 'topic',
  PARTNER_DRAWING: 'partnerDrawing',
  PET_HUNGRY: 'pet',
  ANNIVERSARY: 'anniversary',
  COUPLE_CONNECTED: 'coupleEvents',
  COUPLE_DISCONNECTED: 'coupleEvents',
  PARTNER_DELETED: 'coupleEvents',
} as const satisfies Record<NotificationType, string>;

/**
 * 앱 내 알림 목록에 남기지 않는 종류. 채팅은 채팅방 안 읽음 표시가 있고,
 * "그리는 중" 은 그 순간에만 의미가 있다.
 */
export const PUSH_ONLY_TYPES: ReadonlySet<NotificationType> = new Set([
  NotificationType.CHAT_MESSAGE,
  NotificationType.PARTNER_DRAWING,
]);

export type PrefKey = (typeof PREF_BY_TYPE)[NotificationType];

export interface TemplateParams {
  /** 받는 사람이 정한 상대 애칭(없으면 상대 이름) */
  partner: string;
  petName?: string;
  topicTitle?: string;
  /** 채팅 미리보기 */
  preview?: string;
  /** 기념일 표시 (예: 100일, 1주년) */
  anniversaryLabel?: string;
  hoursLeft?: number;
}

interface Template {
  title: (p: TemplateParams) => string;
  body: (p: TemplateParams) => string;
  deeplink: string;
}

/** 사용자에게 보이는 문구는 한국어 */
export const TEMPLATES: Record<NotificationType, Template> = {
  DRAWING_RECEIVED: {
    title: (p) => `${subject(p.partner)} 그림을 보냈어요`,
    body: () => '눌러서 그림 보기',
    deeplink: 'alcong://drawings',
  },
  LOCKSCREEN_RECEIVED: {
    title: (p) => `${subject(p.partner)} 잠금화면에 손글씨를 남겼어요`,
    body: () => '눌러서 확인하기',
    deeplink: 'alcong://drawings',
  },
  CHAT_MESSAGE: {
    title: (p) => p.partner,
    body: (p) => p.preview ?? '메시지를 보냈어요',
    deeplink: 'alcong://chat',
  },
  TOPIC_ARRIVED: {
    title: () => '오늘의 주제가 도착했어요',
    body: (p) => (p.topicTitle ? `오늘의 주제: ${p.topicTitle}` : '오늘의 주제를 그려보세요'),
    deeplink: 'alcong://topics/today',
  },
  TOPIC_PARTNER_SUBMITTED: {
    title: (p) => `${subject(p.partner)} 오늘의 주제를 그렸어요`,
    body: () => '나도 그리면 서로의 그림이 공개돼요',
    deeplink: 'alcong://topics/today',
  },
  TOPIC_DEADLINE_SOON: {
    title: (p) => `오늘의 주제 마감까지 ${p.hoursLeft ?? 2}시간 남았어요`,
    body: (p) => (p.topicTitle ? `오늘의 주제: ${p.topicTitle}` : '잊지 말고 그려주세요'),
    deeplink: 'alcong://topics/today',
  },
  TOPIC_REVEALED: {
    title: () => '서로의 그림이 공개됐어요',
    body: (p) => `${josa(p.partner, '과', '와')} 그린 오늘의 주제를 확인해보세요`,
    deeplink: 'alcong://topics/today',
  },
  PARTNER_DRAWING: {
    title: (p) => `${subject(p.partner)} 그림을 그리는 중이에요`,
    body: () => '어떤 그림일까요?',
    deeplink: 'alcong://topics/today',
  },
  PET_HUNGRY: {
    title: (p) => `${subject(p.petName ?? '펫')} 배고파요`,
    body: () => '밥을 주러 가볼까요?',
    deeplink: 'alcong://pet',
  },
  ANNIVERSARY: {
    title: (p) => `오늘은 ${p.anniversaryLabel ?? '기념일'}이에요`,
    body: (p) => `${josa(p.partner, '과', '와')} 함께한 날을 축하해요`,
    deeplink: 'alcong://home',
  },
  COUPLE_CONNECTED: {
    title: (p) => `${josa(p.partner, '과', '와')} 연결됐어요`,
    body: () => '이제 함께 그림일기를 시작해요',
    deeplink: 'alcong://home',
  },
  COUPLE_DISCONNECTED: {
    title: () => '커플 연결이 해제됐어요',
    body: () => '더 이상 펫·그림·채팅을 볼 수 없어요',
    deeplink: 'alcong://onboarding',
  },
  PARTNER_DELETED: {
    title: () => '상대가 탈퇴해 연결이 해제됐어요',
    body: () => '더 이상 펫·그림·채팅을 볼 수 없어요',
    deeplink: 'alcong://onboarding',
  },
};
