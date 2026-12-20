import { josa, subject } from '../../common/text/josa';

export enum NotificationType {
  DATE_STARTED = 'DATE_STARTED',
  DATE_SUMMARY_READY = 'DATE_SUMMARY_READY',
  JOURNAL_UPDATED = 'JOURNAL_UPDATED',
  CHAT_MESSAGE = 'CHAT_MESSAGE',
  ANNIVERSARY = 'ANNIVERSARY',
  COUPLE_CONNECTED = 'COUPLE_CONNECTED',
  COUPLE_DISCONNECTED = 'COUPLE_DISCONNECTED',
  PARTNER_DELETED = 'PARTNER_DELETED',
}

/** 알림 종류 → 사용자 설정 토글 (명세 §4.16) */
export const PREF_BY_TYPE = {
  DATE_STARTED: 'date',
  DATE_SUMMARY_READY: 'date',
  JOURNAL_UPDATED: 'journal',
  CHAT_MESSAGE: 'chat',
  ANNIVERSARY: 'anniversary',
  COUPLE_CONNECTED: 'coupleEvents',
  COUPLE_DISCONNECTED: 'coupleEvents',
  PARTNER_DELETED: 'coupleEvents',
} as const satisfies Record<NotificationType, string>;

/** 앱 내 알림 목록에 남기지 않는 종류 (지금은 없음) */
export const PUSH_ONLY_TYPES: ReadonlySet<NotificationType> = new Set<NotificationType>();

export type PrefKey = (typeof PREF_BY_TYPE)[NotificationType];

export interface TemplateParams {
  /** 받는 사람이 정한 상대 애칭(없으면 상대 이름) */
  partner: string;
  /** 채팅 미리보기 */
  preview?: string;
  /** 기념일 표시 (예: 100일, 1주년) */
  anniversaryLabel?: string;
}

interface Template {
  title: (p: TemplateParams) => string;
  body: (p: TemplateParams) => string;
  deeplink: string;
}

/** 사용자에게 보이는 문구는 한국어 */
export const TEMPLATES: Record<NotificationType, Template> = {
  DATE_STARTED: {
    title: (p) => `${subject(p.partner)} 데이트 기록을 시작했어요`,
    body: () => '눌러서 함께 기록하기',
    deeplink: 'alcong://dates/active',
  },
  DATE_SUMMARY_READY: {
    title: () => '오늘 데이트 기록이 정리됐어요',
    body: () => '지도에서 우리가 다녀간 곳을 확인해보세요',
    deeplink: 'alcong://dates',
  },
  JOURNAL_UPDATED: {
    title: (p) => `${subject(p.partner)} 수첩에 한마디 남겼어요`,
    body: () => '우리들의 만남에서 확인해보세요',
    deeplink: 'alcong://journal',
  },
  CHAT_MESSAGE: {
    title: (p) => p.partner,
    body: (p) => p.preview ?? '메시지를 보냈어요',
    deeplink: 'alcong://chat',
  },
  ANNIVERSARY: {
    title: (p) => `오늘은 ${p.anniversaryLabel ?? '기념일'}이에요`,
    body: (p) => `${josa(p.partner, '과', '와')} 함께한 날을 축하해요`,
    deeplink: 'alcong://home',
  },
  COUPLE_CONNECTED: {
    title: (p) => `${josa(p.partner, '과', '와')} 연결됐어요`,
    body: () => '이제 함께 데이트를 기록해요',
    deeplink: 'alcong://home',
  },
  COUPLE_DISCONNECTED: {
    title: () => '커플 연결이 해제됐어요',
    body: () => '더 이상 데이트 기록·수첩·채팅을 볼 수 없어요',
    deeplink: 'alcong://onboarding',
  },
  PARTNER_DELETED: {
    title: () => '상대가 탈퇴해 연결이 해제됐어요',
    body: () => '더 이상 데이트 기록·수첩·채팅을 볼 수 없어요',
    deeplink: 'alcong://onboarding',
  },
};
