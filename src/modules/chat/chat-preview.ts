import { MessageType, Sticker } from '@prisma/client';
import { CHAT_CONFIG } from '../../config/chat';

/** 스티커 표시 문구 (명세 §4.11) */
export const STICKER_LABELS: Record<Sticker, string> = {
  LOVE_YOU: '사랑해',
  MISS_YOU: '보고싶어',
  HUG: '꼬옥',
  ATE_YET: '밥 먹었어?',
  GOOD_NIGHT: '잘 자',
  SORRY: '미안해',
  HOORAY: '만세!',
  POKE: '콕!',
};

/** 채팅 푸시 본문 */
export function chatPreview(message: {
  type: MessageType;
  text: string | null;
  sticker: Sticker | null;
}): string {
  switch (message.type) {
    case MessageType.TEXT: {
      const text = message.text ?? '';
      const max = CHAT_CONFIG.pushPreviewMaxLength;
      return text.length > max ? `${text.slice(0, max)}…` : text;
    }
    case MessageType.PHOTO:
      return '사진을 보냈어요';
    case MessageType.DRAWING:
      return '그림을 보냈어요';
    case MessageType.STICKER:
      return message.sticker ? STICKER_LABELS[message.sticker] : '스티커를 보냈어요';
  }
}
