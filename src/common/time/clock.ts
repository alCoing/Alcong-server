import { Injectable } from '@nestjs/common';

/**
 * 현재 시각 공급자. Date.now() 직접 호출 대신 이걸 주입받는다.
 * 테스트에서는 TestClock 으로 교체해 시간을 고정/이동한다.
 */
export abstract class Clock {
  abstract now(): Date;
}

@Injectable()
export class SystemClock extends Clock {
  now(): Date {
    return new Date();
  }
}
