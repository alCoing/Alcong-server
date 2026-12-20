# AGENTS.md — 알콩 백엔드 작업 지침

> 이 파일은 이 저장소에서 일하는 AI 코딩 에이전트를 위한 하네스 지침입니다.
> Claude Code 를 쓴다면 같은 내용을 `CLAUDE.md` 로 복사하거나 `CLAUDE.md` 에서 이 파일을 참조하세요.

## 0. 먼저 읽을 것
1. `docs/BACKEND_SPEC.md` — 제품 규칙, 데이터 모델, API, 소켓 이벤트, 예약 작업, 마일스톤. **모든 구현의 기준.**
2. 이 파일 — 작업 방식, 규칙, 완료 기준.

명세와 코드가 다르면 **명세가 우선**. 명세가 모호하거나 빠진 부분은 추측해서 크게 만들지 말고, 가장 단순한 기본값으로 구현한 뒤 `docs/DECISIONS.md` 에 "무엇을, 왜 그렇게 정했는지" 한 줄로 남긴다.

## 1. 프로젝트 개요
- 알콩: 커플이 데이트를 시작하면 러닝 앱처럼 이동 경로·머문 곳을 기록하고, 데이트 중 찍은 사진을 시간·위치와 함께 모아 지도에 보여 주며, 월간 수첩 '우리들의 만남'에 남기는 앱의 **백엔드만**. 채팅은 개편 전 그대로.
- 모바일 앱(React Native)은 다른 팀원이 만든다. 이 저장소는 API·실시간·작업 큐·푸시를 책임진다.
- 스택: NestJS 11, TypeScript(strict), PostgreSQL + Prisma, Redis, Socket.IO, BullMQ, S3 호환 스토리지, sharp, 카카오 로컬 API, FCM.

## 2. 폴더 구조 (목표)

```
src/
  main.ts
  app.module.ts
  config/            # env 스키마(zod), 데이트·수첩 수치 등 설정(date.ts, journal.ts)
  common/            # 에러 코드, 필터, 가드(JwtAuthGuard, CoupleMemberGuard), 인터셉터, 데코레이터, 페이지네이션, 시간대 유틸
  prisma/            # PrismaService
  modules/
    auth/            # 소셜 검증 어댑터(kakao/apple/google), JWT, refresh 회전
    users/           # /me, devices, notification-prefs
    couples/         # 초대 코드, 연결/해제, 커플 정보, D+N, 기념일
    home/            # /home 집계
    dates/           # 데이트 세션, 위치 업로드, 요약·머문 곳, 사진, 조회
    geocoding/       # 역지오코딩 어댑터(kakao/fake)
    journal/         # 월간 수첩, 페이지·한마디·꾸미기
    chat/            # 메시지 REST + 게이트웨이
    moods/
    notifications/   # 앱 내 알림 + PushService(FCM/Fake)
    widgets/         # /widgets/snapshot
    realtime/        # 소켓 인증, 방 관리, presence, Redis adapter
    jobs/            # BullMQ 큐·프로세서(데이트 요약, 사진 이미지, 정리)
    storage/         # S3 래퍼(presign, get/put, delete)
prisma/
  schema.prisma
  migrations/
  seed.ts            # (개편 후 시드 데이터 없음)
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
- **위치·사진**: 좌표는 로그에 남기지 않는다. 클라이언트에는 EXIF 를 제거한 썸네일·표시용 이미지 URL 만 주고, 원본 URL 은 내려주지 않는다.
- 토큰, 메시지 본문, presigned URL 은 로그에 남기지 않는다.
- 버킷은 비공개. 클라이언트에는 짧은 만료의 presigned URL 만.
- 앱 잠금 PIN 은 서버에 저장하지 않는다.

### 멱등성 / 동시성
- 위치 포인트(clientPointId), 데이트 사진(uploaderId + clientAssetId), 채팅 전송(clientMessageId)은 **DB 유니크 제약으로 멱등** 보장.
- 초대 코드 연결, 데이트 시작(둘이 거의 동시에 시작해도 진행 중 데이트 1개), 수첩 페이지 수정(낙관적 잠금)은 트랜잭션 + 제약 또는 원자적 업데이트로 처리하고, 동시 요청 테스트를 둔다.

### 시간
- 서버 시간대에 의존하지 않는다. "오늘", "데이트 날짜", "월" 은 항상 **커플 시간대**(기본 Asia/Seoul) 기준 local date 로 계산하는 유틸 하나를 통해서만.
- 테스트에서 시간은 주입 가능한 `Clock` 서비스로 고정한다(`Date.now()` 직접 호출 금지).

### 게임 수치
- 머문 곳 반경·최소 시간, 경로 단순화 오차, 배치 크기, 보관 기간, 썸네일 크기 등 수치는 `src/config/` 한 곳에만 둔다. 코드에 숫자 하드코딩 금지.

### 외부 연동
- 카카오/애플/구글 검증, S3, FCM, 역지오코딩은 **인터페이스 + 어댑터**로 감싸고, 테스트에서는 가짜(Fake) 구현을 주입한다. 테스트가 외부 네트워크에 의존하면 안 된다.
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
  - 데이트: 동시에 시작해도 1개, 상대 합류, 종료 권한, 자동 종료(Clock 이동), 다른 커플 404
  - 위치: 같은 배치 재업로드 시 한 번만 저장, 거르는 포인트, 종료 후 여유 시간
  - 요약: 거리·단순화·머문 곳 감지(고정 샘플), 역지오코딩 실패해도 READY
  - 사진: EXIF 위치 있음/없음(경로로 추정), 시간 범위 밖 거절, 중복 등록, 썸네일에 EXIF 없음
  - 수첩: 낙관적 잠금 충돌, 한마디 알림, 꾸미기 개수 제한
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

개편(데이트 기록 앱, #41)
- [ ] M9 정리 (빠지는 기능 제거, 알림 종류 정리)
- [ ] M10 데이트 세션 & 경로 (시작·종료·자동 종료, 위치 배치 업로드)
- [ ] M11 요약 & 머문 곳 (거리·경로 단순화, 머문 곳, 역지오코딩)
- [ ] M12 데이트 사진 (등록, 위치 추정, 썸네일·EXIF 제거)
- [ ] M13 조회 (상세·타임라인, 월별 목록, 삭제)
- [ ] M14 수첩 (월간 수첩, 페이지 편집, 한마디, 꾸미기)
- [ ] M15 알림 & 홈 & 위젯
- [ ] M16 운영 준비 (위치 보관 정책, 정리 작업, 부하 테스트)

## 9. 완료 기준 (Definition of Done)
- 명세의 해당 규칙이 모두 구현되고 테스트로 증명됨.
- lint, typecheck, unit, e2e 모두 통과.
- Swagger 에 엔드포인트·DTO·에러 코드가 보임.
- 새로 정한 기본값/해석은 `docs/DECISIONS.md` 에 기록됨.
- 앱 팀이 바로 붙일 수 있게, 변경된 API·소켓 이벤트를 `docs/CHANGELOG_API.md` 에 한 줄씩 남김.
