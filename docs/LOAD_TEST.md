# 소켓 부하 테스트

## 실행

```bash
pnpm build && PORT=3100 JOBS_ENABLED=false node dist/main.js   # 다른 터미널
set -a; . ./.env; set +a
LOAD_TARGET=http://localhost:3100 pnpm load:socket --couples 50 --seconds 20 --interval 40
```

- 스크립트: `scripts/load/socket-load.ts`
- 가짜 커플 N 쌍을 DB 에 직접 만들고, 서버와 같은 `JWT_ACCESS_SECRET` 로 토큰을 서명해 접속한다. 끝나면 만든 데이터를 지운다. **운영 DB 에서 실행하지 말 것.**
- 커플마다 둘 다 `canvas:join`, 한 명이 `--interval` ms 마다 `canvas:points` 를 보내고 상대가 받는 지연을 잰다(`points[0][2]` 에 보낸 시각). 커플당 분당 `--chat` 개 채팅도 보낸다.

## 결과 (2026-12-10, 로컬 1 인스턴스)

환경: Apple Silicon 노트북, 서버·Postgres·Redis·부하 클라이언트가 한 기기. 같이 그리기 묶음 간격 40ms.

| 커플 | 소켓 | points/초 | 수신률 | 지연 p50 | p95   | p99   | max   | 오류 |
| ---- | ---- | --------- | ------ | -------- | ----- | ----- | ----- | ---- |
| 50   | 100  | 1,228     | 100%   | 5ms      | 10ms  | 13ms  | 28ms  | 0    |
| 200  | 400  | 4,982     | 100%   | 36ms     | 104ms | 152ms | 305ms | 0    |

## 발견하고 고친 것

- 처음 측정(50쌍)에서 p50 79ms, p95 257ms. `canvas:points`·`canvas:cursor` 가 이벤트마다 DB 로 커플을 확인한 것이 원인.
- 중계만 하는 이 두 이벤트는 소켓이 들어 있는 캔버스 방(`couple:{id}:canvas`)으로 커플을 판정하도록 변경(커플 해제 시 서버가 방에서 내보내므로 안전). 같은 조건에서 p50 5ms, p95 10ms.

## 참고

- 운영 규모 판단은 실제 인프라(분리된 DB/Redis, 다중 인스턴스)에서 다시 측정한다.
- 저장이 필요한 `canvas:stroke_end`, 채팅은 이벤트마다 DB 를 쓴다. 이 측정의 채팅 비율(커플당 분당 5개)에서는 오류 없음.
