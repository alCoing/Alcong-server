/** 한국어 조사 선택: 마지막 글자 받침 유무에 따라 '이/가', '을/를' 등 */
export function josa(word: string, withFinal: string, withoutFinal: string): string {
  const last = word.charCodeAt(word.length - 1);
  const isHangul = last >= 0xac00 && last <= 0xd7a3;
  if (!isHangul) return `${word}${withoutFinal}`;
  const hasFinal = (last - 0xac00) % 28 !== 0;
  return `${word}${hasFinal ? withFinal : withoutFinal}`;
}

/** 이름 뒤 주격 조사 (민우가, 콩떡이) */
export const subject = (name: string): string => josa(name, '이', '가');
