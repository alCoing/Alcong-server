import { josa, subject } from './josa';

describe('josa', () => {
  it('picks particles by final consonant', () => {
    expect(subject('자기')).toBe('자기가');
    expect(subject('콩떡')).toBe('콩떡이');
    expect(josa('민우', '과', '와')).toBe('민우와');
    expect(josa('지연', '과', '와')).toBe('지연과');
  });

  it('falls back for non-Hangul names', () => {
    expect(subject('Amy')).toBe('Amy가');
  });
});
