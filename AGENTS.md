# AGENTS.md — 알콩 백엔드 작업 지침

> 이 파일은 이 저장소에서 일하는 AI 코딩 에이전트를 위한 하네스 지침입니다.
> Claude Code 를 쓴다면 같은 내용을 `CLAUDE.md` 로 복사하거나 `CLAUDE.md` 에서 이 파일을 참조하세요.

## 0. 먼저 읽을 것
1. `docs/BACKEND_SPEC.md` — 제품 규칙, 데이터 모델, API, 소켓 이벤트, 예약 작업, 마일스톤. **모든 구현의 기준.**
2. 이 파일 — 작업 방식, 규칙, 완료 기준.

명세와 코드가 다르면 **명세가 우선**. 명세가 모호하거나 빠진 부분은 추측해서 크게 만들지 말고, 가장 단순한 기본값으로 구현한 뒤 `docs/DECISIONS.md` 에 "무엇을, 왜 그렇게 정했는지" 한 줄로 남긴다.

## 1. 프로젝트 개요
- 알콩: 커플이 손그림을 주고받아 위젯·잠금화면에 띄우고, 매일 같은 주제를 그려 동시 공개하며, 채팅하고, 함께 펫을 키우는 앱의 **백엔드만**.
- 모바일 앱(React Native)은 다른 팀원이 만든다. 이 저장소는 API·실시간·작업 큐·푸시를 책임진다.
- 스택: NestJS 11, TypeScript(strict), PostgreSQL + Prisma, Redis, Socket.IO, BullMQ, S3 호환 스토리지, FCM.

## 2. 폴더 구조 (목표)

```
src/
  main.ts
  app.module.ts
  config/            # env 스키마(zod), 경험치·펫 수치 등 게임 설정(xp.ts, pet.ts)
  common/            # 에러 코드, 필터, 가드(JwtAuthGuard, CoupleMemberGuard), 인터셉터, 데코레이터, 페이지네이션, 시간대 유틸
  prisma/            # PrismaService
  modules/
    auth/            # 소셜 검증 어댑터(kakao/apple/google), JWT, refresh 회전
    users/           # /me, devices, notification-prefs
    couples/         # 초대 코드, 연결/해제, 커플 정보, D+N, 기념일
    home/            # /home 집계
    pets/            # 펫, 종 배정 전략, 상태 계산, 행동, 방 꾸미기
    xp/              # 경험치 엔진(멱등, 하루 상한)
    topics/          # 오늘의 주제, 제출, 동시 공개, 기록, 연속 기록
    drawings/        # 그림, 업로드 presign
    canvas/          # 같이 그리기 세션 + 게이트웨이
    chat/            # 메시지 REST + 게이트웨이
    moods/
    notifications/   # 앱 내 알림 + PushService(FCM/APNs/Fake)
    widgets/         # /widgets/snapshot
    realtime/        # 소켓 인증, 방 관리, presence, Redis adapter
    jobs/            # BullMQ 큐·프로세서(주제 배정, 알림, 정리)
    storage/         # S3 래퍼(presign, delete)
prisma/
  schema.prisma
  migrations/
  seed.ts            # 주제 풀, 방 아이템 카탈로그
test/
  e2e/               # 기능별 e2e
  utils/             # 테스트 앱 부트스트랩, 팩토리(사용자/커플 만들기), 가짜 소켓 클라이언트
docs/
  BACKEND_SPEC.md
  DECISIONS.md
```

## 3. 명령어 (M0에서 이 명령들이 동작하도록 만들 것)

```bash
docker compose up -d          # postgres, redis, minio
pnpm install
pnpm prisma migrate dev
pnpm prisma db seed
pnpm start:dev
pnpm lint                     # eslint + prettier 체크
pnpm typecheck                # tsc --noEmit
pnpm test                     # 단위 테스트
pnpm test:e2e                 # Testcontainers 기반 e2e
```

패키지 매니저는 pnpm. 새 의존성을 추가하면 이유를 PR/커밋 메시지에 적는다.

## 4. 작업 방식 (루프)

기능 하나마다 아래 순서를 지킨다.
1. 명세에서 해당 절을 다시 읽는다.
2. **e2e 테스트부터** 쓴다(성공 경로 + 명세에 적힌 실패·제한 규칙).
3. 구현한다.
4. `pnpm lint && pnpm typecheck && pnpm test && pnpm test:e2e` 가 모두 통과할 때까지 고친다.
5. Swagger 데코레이터와 DTO 예시를 채운다.
6. 마일스톤 체크리스트(아래 §8)를 갱신한다.

한 번에 하나의 마일스톤만 진행한다. 다음 마일스톤으로 넘어가기 전에 이전 마일스톤의 테스트가 전부 초록이어야 한다.

## 5. 반드시 지킬 규칙

### 보안 / 데이터 접근
- 커플 리소스는 전부 `CoupleMemberGuard` 를 거친다. 다른 커플의 리소스 요청은 **404** 로 응답(존재 여부도 숨김).
- **오늘의 주제 동시 공개**: 둘 다 제출하기 전에는 상대 그림의 URL/키/스트로크를 어떤 응답·소켓 이벤트에도 넣지 않는다. 이 규칙을 검증하는 e2e 테스트를 반드시 둔다(상대만 제출한 상태에서 `/topics/today`, `/home`, `/widgets/snapshot`, 소켓 이벤트 payload 모두 검사).
- 토큰, 메시지 본문, presigned URL 은 로그에 남기지 않는다.
- 버킷은 비공개. 클라이언트에는 짧은 만료의 presigned URL 만.
- 앱 잠금 PIN 은 서버에 저장하지 않는다.

### 멱등성 / 동시성
- 경험치 지급, 주제 배정, 채팅 전송(clientMessageId), 캔버스 스트로크(클라이언트 UUID)는 **DB 유니크 제약으로 멱등** 보장.
- 초대 코드 연결, 주제 제출(둘이 거의 동시에 제출), 펫 행동 횟수 증가는 트랜잭션 + 행 잠금 또는 원자적 업데이트로 처리하고, 동시 요청 테스트를 둔다.

### 시간
- 서버 시간대에 의존하지 않는다. "오늘", "자정", "하루 제한" 은 항상 **커플 시간대**(기본 Asia/Seoul) 기준 local date 로 계산하는 유틸 하나를 통해서만.
- 테스트에서 시간은 주입 가능한 `Clock` 서비스로 고정한다(`Date.now()` 직접 호출 금지).

### 게임 수치
- 경험치, 하루 제한, 레벨당 경험치, 배고픔·애정도 속도, 액자 수 등 수치는 `src/config/` 한 곳에만 둔다. 코드에 숫자 하드코딩 금지.

### 외부 연동
- 카카오/애플/구글 검증, S3, FCM/APNs 는 **인터페이스 + 어댑터**로 감싸고, 테스트에서는 가짜(Fake) 구현을 주입한다. 테스트가 외부 네트워크에 의존하면 안 된다.
- 푸시 문구의 상대 이름은 받는 사람이 정한 애칭으로 치환한다.

### 코드 스타일
- TypeScript `strict`, `any` 금지(불가피하면 이유 주석).
- 컨트롤러는 얇게, 비즈니스 규칙은 서비스에. Prisma 호출은 서비스(또는 repository)에서만.
- DTO 는 class-validator 로 검증, 응답은 명시적 Response DTO 로(엔티티 그대로 반환 금지).
- 에러는 `AppException(ErrorCode.X)` 형태로 던지고 전역 필터가 `{ error: { code, message, details } }` 로 변환.
- 사용자에게 보여줄 문구(푸시 등)는 한국어, 코드·로그·에러 코드는 영어.

## 6. 테스트 기준
- e2e 는 Testcontainers 로 실제 Postgres/Redis 를 띄운다. S3 는 MinIO 컨테이너 또는 가짜 스토리지.
- 테스트 유틸: `createUser()`, `createCouple()`(연결까지 완료된 두 사용자 + 토큰), `socketClient(token)`.
- 각 마일스톤에서 최소 포함할 테스트
  - 커플: 코드 만료, 내 코드 입력, 5회 실패 잠금, 이미 연결된 사용자, 동시에 두 명이 같은 코드 입력
  - 펫: 하루 3/5 제한, 자정 리셋(Clock 이동), 레벨업 이월, 단계 변화(Lv.5 → ADULT), 종 배정 전략
  - XP: 하루 150 상한, 채팅 XP 하루 5회, 같은 이벤트 중복 지급 없음
  - 주제: 동시 공개 비노출, 둘 다 제출 시 공개·XP·연속 기록, 마감 후 상태, 제출 수정 불가, 동시 제출
  - 실시간: 캔버스 중계는 저장 안 됨, stroke_end 는 저장됨, 늦게 입장 시 snapshot, undo 는 내 것만
  - 채팅: clientMessageId 중복 전송 시 한 개만 저장
  - 위젯: snapshot 이 명세 필드를 모두 포함

## 7. 하지 말 것
- 명세에 없는 큰 기능(결제, 관리자 웹, 소셜 피드 등)을 임의로 추가하지 않는다.
- 클라이언트(React Native) 코드를 이 저장소에 만들지 않는다.
- 마이그레이션 파일을 수정·삭제하지 않는다(새 마이그레이션 추가).
- 실패하는 테스트를 건너뛰거나(`skip`) 지워서 통과시키지 않는다.
- 비밀 값(.env, 키 파일)을 커밋하지 않는다. `.env.example` 만 커밋.

## 8. 마일스톤 체크리스트
진행하면서 체크한다. 상세 범위는 `docs/BACKEND_SPEC.md` §10.

- [x] M0 기반 (compose, prisma, config, 로깅, 에러, swagger, health, CI)
- [x] M1 인증 (소셜 3종, JWT/refresh 회전, 기기, /me, 탈퇴)
- [x] M2 커플 (초대 코드, 연결 이벤트, 커플 정보/애칭/D+N/기념일, 해제)
- [x] M3 업로드 & 그림 (presign, drawings, 그림 기록, 푸시 추상화, /home 1차)
- [x] M4 펫 & 경험치 (부화, 종 전략, 상태, 행동 제한, XP 엔진, 방 꾸미기)
- [x] M5 오늘의 주제 (배정 작업, 제출, 동시 공개, 연속 기록, 기록, 알림)
- [x] M6 실시간 (같이 그리기, presence, 채팅, 기분)
- [x] M7 알림 & 위젯 (알림 목록, 설정 토글, 위젯 snapshot, 잠금화면 손글씨)
- [x] M8 운영 준비 (정리 작업, 레이트 리밋, 보안 점검, 부하 테스트)

## 9. 완료 기준 (Definition of Done)
- 명세의 해당 규칙이 모두 구현되고 테스트로 증명됨.
- lint, typecheck, unit, e2e 모두 통과.
- Swagger 에 엔드포인트·DTO·에러 코드가 보임.
- 새로 정한 기본값/해석은 `docs/DECISIONS.md` 에 기록됨.
- 앱 팀이 바로 붙일 수 있게, 변경된 API·소켓 이벤트를 `docs/CHANGELOG_API.md` 에 한 줄씩 남김.
