# 알콩 백엔드 명세서 (Backend Spec)

> 이 문서는 알콩 앱의 **백엔드(NestJS + TypeScript)** 를 만들기 위한 단일 기준 문서입니다.
> 모바일 앱(React Native)은 다른 팀원이 이미 만들고 있으므로 이 저장소는 **서버만** 다룹니다.
> 기획 출처: 노션 기능 명세서(Team: open › 알콩 › 기능 명세서), Figma 디자인 파일 `알콩`.
> 마지막 정리: 2026-12-09

---

## 1. 제품 한 줄 요약

**알콩**은 커플이 손그림을 주고받아 서로의 홈 화면·잠금화면 위젯에 띄우고, 매일 같은 주제를 그려 동시 공개하며, 채팅하고, 함께 펫을 키우는 "둘이서 쓰는 그림일기" 앱이다.

- 사용자 단위: **커플(2명)**. 거의 모든 데이터는 `coupleId` 에 묶인다.
- 기본 시간대: `Asia/Seoul`. 날짜 경계(오늘의 주제, 하루 제한, 연속 기록)는 **커플 시간대 기준 자정**.
- 화면(앱 하단 탭): 홈 / 오늘의 주제 / 그림 / 채팅 / 펫. 그 외 온보딩, 알림, 위젯 미리보기, 설정.

## 2. 용어

| 용어 | 뜻 |
|---|---|
| 커플(Couple) | 연결된 사용자 2명의 묶음 |
| 상대(Partner) | 커플 안의 다른 한 명 |
| 애칭(Nickname for partner) | 내가 상대를 부르는 이름. 내 화면·알림·위젯에서 상대 이름 대신 표시. 비우면 상대 프로필 이름 |
| 사귄 날짜(startedAt) | D+N 계산 기준일. 사귄 날 = 1일 |
| 오늘의 주제(Daily Topic) | 매일 커플에게 같은 주제 1개. 둘 다 제출해야 서로 공개 |
| 동시 공개(Reveal) | 둘 다 제출하기 전에는 상대 그림을 절대 내려주지 않음 |
| 연속 기록(Streak) | 둘 다 주제를 완료한 연속 일수 (홈에 🔥 N일) |
| 펫(Pet) | 커플당 1마리. 알 → 아기 → 어른(성체) |
| 펫 종(Species) | `ALKONG`(알콩이·초록 완두콩), `DALKONG`(달콩이·밤하늘 콩, Figma에는 '밤콩'으로 표기 — 이름 미확정), `KONGKONG`(콩콩이·노란 메주콩) |
| 그림(Drawing) | 손그림. 스트로크 JSON + 렌더링 PNG |
| 잠금화면 손글씨 | 상대 잠금화면 위젯/배경화면에 띄우는 짧은 손글씨 그림 ("답장좀" 같은) |

## 3. 기술 스택 (확정)

| 영역 | 선택 | 메모 |
|---|---|---|
| 런타임 | Node.js 22 LTS | |
| 프레임워크 | NestJS 11, TypeScript `strict: true` | 모듈 단위 구조 |
| DB | PostgreSQL 16 | |
| ORM | Prisma | 마이그레이션은 `prisma migrate` |
| 캐시/큐/실시간 확장 | Redis 7 | Socket.IO Redis adapter, BullMQ, 레이트 리밋, presence |
| 실시간 | `@nestjs/websockets` + Socket.IO | 채팅, 같이 그리기, presence, 상태 동기화 |
| 작업 큐/스케줄 | BullMQ (+ `@nestjs/schedule` 는 단순 cron 만) | 커플별 시간대 작업은 BullMQ delayed job |
| 파일 저장 | S3 호환 스토리지 (AWS S3 또는 Cloudflare R2) | Presigned URL 업로드/다운로드 |
| 푸시 | FCM(`firebase-admin`) 기본. iOS 위젯 갱신은 APNs 직접 발송 어댑터 추가 가능하도록 추상화 | |
| 인증 | 소셜 로그인(카카오, 애플, 구글) 서버 검증 → 자체 JWT 발급 | Access 15분, Refresh 30일(회전) |
| 검증 | `class-validator` + `class-transformer`, 전역 `ValidationPipe` (whitelist, forbidNonWhitelisted) | |
| API 문서 | `@nestjs/swagger` (OpenAPI) | `/docs` |
| 설정 | `@nestjs/config` + zod 로 env 검증 | |
| 로깅 | `nestjs-pino` | 요청 ID 포함 |
| 테스트 | Jest(단위), Supertest + Testcontainers(Postgres, Redis) e2e | |
| 로컬 실행 | Docker Compose (postgres, redis, minio) | |

## 4. 도메인 규칙 (꼭 지켜야 하는 것)

### 4.1 사용자 / 인증
- 로그인 수단: **카카오, 애플, 구글**. 클라이언트가 받은 토큰을 서버가 검증한다.
  - 카카오: access token 으로 `https://kapi.kakao.com/v2/user/me` 조회.
  - 애플: identity token(JWT)을 애플 JWKS 로 검증, `aud`=앱 번들 ID.
  - 구글: ID token 검증(`google-auth-library`).
- `(provider, providerUserId)` 유니크. 최초 로그인 시 User 생성.
- 응답: `accessToken`, `refreshToken`, `user`, `onboardingState`.
- Refresh token 은 **해시로 저장**, 사용 시 회전(rotation). 재사용 감지 시 해당 사용자 모든 refresh 폐기.
- 로그아웃: 해당 기기의 refresh token 폐기 + 해당 기기 푸시 토큰 비활성.
- **회원 탈퇴**: 계정과 개인 데이터 즉시 삭제(되돌릴 수 없음). 커플 연결 자동 해제, 상대에게 알림. 앱스토어 필수 요건.
- 앱 잠금(4자리 비밀번호)은 **클라이언트 전용**. 서버에 PIN 저장하지 않는다.

### 4.2 온보딩 상태
`onboardingState` 는 서버가 계산해서 내려준다.
1. `NEED_COUPLE` — 커플 미연결
2. `NEED_COUPLE_INFO` — 연결됐지만 사귄 날짜 미입력
3. `NEED_PET` — 알 미부화 또는 펫 이름 미정
4. `DONE`

### 4.3 커플 연결 (초대 코드)
- 한 명이 코드를 만들고 다른 한 명이 입력하면 연결.
- 코드: **6자리, 대문자+숫자**, 헷갈리는 문자(`0 O 1 I`) 제외. 예: `JWG6ST`.
- 유효기간 **24시간**. 사용자당 활성 코드 1개(새로 만들면 이전 코드 무효).
- 코드 입력 실패: 사용자 기준 **5회 연속 실패 시 1분 잠금**. 응답에 남은 시도 수 포함(Figma: "만료된 코드예요... (1/5)").
- 실패 사유 구분: `CODE_NOT_FOUND`, `CODE_EXPIRED`, `CODE_OWN`(내가 만든 코드), `ALREADY_COUPLED`(상대 또는 내가 이미 연결됨).
- 연결 성공 시 **코드를 만든 사람에게 실시간 이벤트**(`couple:connected`)로 알려 대기 화면에서 바로 다음 단계로 넘긴다.
- 연결은 트랜잭션으로 처리(동시 입력 경쟁 조건 방지).
- 초대 링크(딥링크)는 코드 값을 담은 URL 이면 충분. 서버는 별도 처리 불필요(선택).

### 4.4 커플 정보
- 사귄 날짜(`startedAt`, date): 한 명이 입력하면 둘 다에게 반영. 미래 날짜 불가. 동시 수정은 마지막 값 우선.
- **D+N** = (커플 시간대 오늘 − startedAt) + 1.
- 기념일: 100일 단위(100, 200, …) + 매년(1주년, 2주년…). "다음 기념일" 과 D-day 를 계산해 홈에 제공.
- 애칭: **사용자별로 따로 저장**(내가 상대를 부르는 이름), 최대 10자. 비우면 상대 `name`.
- 홈 "우리 사진": 커플 공용 사진 1장(업로드).
- 커플 시간대 `timezone`: 기본 `Asia/Seoul`.

### 4.5 펫
- 커플당 펫 1마리. 커플 연결 직후 **알** 상태로 생성.
- 부화(`POST /pet/hatch`): 둘 중 누구든 가능. 이때 **종이 정해진다**(디자인 문구: "어떤 콩이 나올지는 깨어나 봐야 알아요").
- 종 배정 방식은 **전략 패턴**으로 구현하고 설정으로 바꿀 수 있게 한다. 기본값은 아래 중 `MET_DATE`.
  - `MET_DATE`(기본): 사귄 날짜의 일(day) % 3 → 0 알콩이, 1 달콩이, 2 콩콩이.
  - `BIRTH_MONTH_SUM`: 두 사람 생월 합 % 3 (생년월일 수집이 필요해서 현재 비활성).
  - `QUIZ`: 커플 성향 질문 3개 응답의 다수결, 동점이면 `MET_DATE`. (현재 디자인에 화면 없음, 비활성)
  - `RANDOM`
- 펫 이름: 최대 8자. 한 명이 정하면 둘 다 반영. 이름이 정해지면 온보딩 완료.
- 성장 단계: `EGG` → `BABY`(Lv.1~4) → `ADULT`(Lv.5 이상). Figma: "Lv.5가 되면 어른으로 자라요".
- 레벨: 레벨당 필요 경험치 **100**(설정값). 경험치는 레벨업 시 초과분 이월.
- 상태값 (0~100 정수, 퍼센트로 표시)
  - 배고픔 `hunger`: 시간이 지나면 증가(기본 +4/시간). 밥 주기 1회 −25.
  - 애정도 `affection`: 쓰다듬기 1회 +5. 시간이 지나면 천천히 감소(기본 −1/시간).
  - 값은 **조회 시점에 마지막 갱신 시각 기준으로 계산**(lazy). 별도 주기 배치로 깎지 않는다.
- 하루 행동 제한(커플 공용, 커플 시간대 자정 리셋): **밥 주기 3회, 쓰다듬기 5회**. (홈/펫 화면: `0/3`, `0/5`)
- 배고픔 70% 이상이 되면 "펫이 배고파요" 푸시(설정 켠 사용자, 하루 최대 1회).
- 펫 방 꾸미기: 아이템 카탈로그(예: 동그란 러그, 버섯 조명, 작은 소파). 커플이 보유/배치 상태 관리. 아이템 해금 조건은 레벨(설정값).
- **펫 방 액자**: 둘 다 완료한 오늘의 주제 그림이 최근 것부터 액자에 걸림. 레벨이 오르면 액자 수 증가(설정값). 서버는 "최근 완료 주제 N개" 를 내려주면 된다.

### 4.6 경험치 (Figma "경험치 얻는 법" 기준)
커플 공용 경험치. **하루 획득 상한 150**(커플 시간대 기준).

| 행동 | 경험치 | 제한 |
|---|---|---|
| 오늘의 주제 둘 다 완료 | +30 | 하루 1회 |
| 연속 완료 보너스 | 연속 일수 × +5 (하루당) | 상한 내에서 |
| 그림 보내기(자유 그림/같이 그리기 보내기) | +10 | 상한 내에서 |
| 채팅 | +2 | 하루 5번까지 |
| 밥 주기 / 쓰다듬기 | +2 / +1 (**값 미확정, 설정값**) | 행동 제한과 동일 |
| 둘 다 같은 날 활동 | +10 (**값 미확정, 설정값**) | 하루 1회 |

- 모든 수치는 `config/xp.ts` 같은 한 곳에서 관리.
- 경험치 지급은 **멱등**하게: `XpEvent(coupleId, kind, refId, localDate)` 유니크 제약으로 중복 지급 방지.
- 연속 기록이 끊겨도 펫은 퇴화하지 않는다. 연속 일수만 0으로.

### 4.7 오늘의 주제
- 매일 **커플 시간대 자정**에 커플마다 주제 1개 배정. 같은 커플에게 과거 주제 재출제 금지(주제 풀 소진 시 가장 오래된 것부터 재사용).
- **마감 = 같은 날 자정**(Figma: "3시간 43분 남음"). 응답에 `deadlineAt` 포함.
- 각자 따로 그리고 제출. **제출 후 수정 불가**.
- **동시 공개 규칙(보안상 중요)**: 둘 다 제출하기 전에는 상대 그림의 URL·스트로크를 **어떤 API·소켓 이벤트에서도 내려주지 않는다**. 상대가 제출했는지 여부(`partnerSubmitted: true`)와 제출 시각만 알려준다.
- 상태 값: `NOT_STARTED` / `MINE_ONLY`(나만 제출) / `PARTNER_ONLY`(상대만 제출) / `BOTH`(공개) / `EXPIRED_ONE`(마감, 한 명만) / `EXPIRED_NONE`.
- 마감 후 한 명만 제출한 경우: 제출된 그림은 기록에 남고 **둘 다 볼 수 있다**(기본값, 변경 가능).
- 상대가 캔버스에 들어오면 "○○가 그리는 중…" 표시(소켓 presence) + 푸시(10분에 한 번).
- 둘 다 제출 → `topic:revealed` 이벤트 + 푸시 "서로의 그림이 공개됐어요" + 경험치 +30 + 연속 기록 갱신.
- 주제 유형: 일반(각자 그리기). 선택 기능으로 `HALF_SPLIT`(반쪽씩 같이 그리기) 유형을 추가할 수 있게 enum 만 열어둔다.
- 주제 기록: 월별 달력 조회. 날짜별 상태 `BOTH`(둘 다 완료) / `ONE`(한 명만) / `NONE`. 날짜 상세에 주제 + 두 그림. ("한 장으로 합쳐 저장" 은 클라이언트에서 처리)
- 오늘의 주제 알림: 사용자별 알림 시간(기본 오전 09:00, 사용자 시간대 기준).
- 마감 2시간 전까지 미제출이면 1회 알림.

### 4.8 그림
그림 종류 `DrawingKind`:
- `FREE`: 그림 탭에서 보낸 그림 / 같이 그리기 결과. **상대의 홈 "○○의 그림"과 홈 화면 위젯에 최신 그림으로 표시**.
- `TOPIC`: 오늘의 주제 제출 그림.
- `LOCKSCREEN`: 잠금화면 손글씨 메시지(§4.10).
- `CHAT`: 채팅에 보낸 그림(기존 그림 재사용 시 새로 만들지 않고 참조).

저장 방식:
- 클라이언트가 PNG 를 렌더링해 **presigned URL 로 직접 업로드**, 서버엔 메타데이터 + 스트로크 JSON 저장.
- 잠금화면용은 클라이언트가 **흰색 단색 PNG(`monoKey`)** 를 추가로 업로드(iOS 잠금화면은 흑백만 표시).
- 이미지 조회는 짧은 만료의 presigned GET URL 로 내려준다.
- 그림 보내기 → 상대에게 `drawing:received` 이벤트 + 푸시(위젯 갱신 트리거) + 경험치 +10.
- 그림 기록: 커서 페이지네이션, 필터 `from=partner|me`.

### 4.9 같이 그리기 (실시간 공동 캔버스)
- 커플당 진행 중 세션 최대 1개. 소켓 방 `couple:{coupleId}:canvas`.
- 클라이언트는 좌표를 **30~50ms 단위로 묶어** `canvas:points` 로 보내고, 서버는 **상대에게 그대로 중계**(저장하지 않음).
- 선 하나를 다 그리면 `canvas:stroke_end` 로 완성된 스트로크를 보내고 서버가 **저장**(늦게 들어온 사람도 복원 가능).
- 입장 시 `canvas:snapshot` 으로 지금까지 스트로크 전체 전달.
- 실행 취소는 **내 스트로크만**(`canvas:undo`), 전체 지우기(`canvas:clear`)는 둘 다에게 반영.
- 상대 펜 위치 표시: `canvas:cursor`(저장 안 함, 레이트 리밋).
- "보내기" 하면 결과 PNG 를 `FREE` 그림으로 저장 → 상대 홈/위젯 표시, 경험치 +10.
- presence: 상대가 캔버스에 있는지(`접속 중`).

### 4.10 위젯 / 잠금화면
앱 위젯과 잠금화면 기능이 서버에서 필요한 것은 **스냅샷 조회 API 하나와 푸시 트리거**다.

`GET /widgets/snapshot` 이 한 번에 내려줄 것:
- D+N, 다음 기념일
- 상대가 보낸 최신 `FREE` 그림(컬러 URL) 또는 없음(빈 상태)
- 상대가 보낸 최신 `LOCKSCREEN` 그림(흰색 단색 URL + 컬러 URL)
- 오늘의 주제 상태(주제명, 내/상대 제출 여부, 공개 시 상대 그림 URL)
- 펫 이름·종·단계·배고픔(잠금화면 위젯: "콩떡 배고픔 35%", "♥ D+97 · 콩떡 잘 지내요")
- 상대 표시 이름(애칭 반영)

잠금화면 손글씨:
- **iOS**: 앱이 배경화면을 바꿀 수 없으므로 시계 아래 잠금화면 위젯 칸에 흰색 단색으로 표시. 갱신은 푸시 기반(실시간 아님).
- **Android**: 앱이 잠금화면 배경화면 자체를 교체(클라이언트 네이티브). 서버는 컬러 PNG 제공.
- **잠금화면 미리보기 캔버스**: 보내는 사람이 상대 잠금화면 모양 위에 그리도록, 서버는 상대 기기의 `platform`, 화면 크기/비율을 제공(`GET /couple/partner-device`).
- 그림 도착 시 상대 기기에 푸시 → 클라이언트가 위젯 타임라인 갱신. iOS 위젯 전용 APNs 푸시가 필요해지면 `PushProvider` 에 APNs 어댑터를 추가한다.

### 4.11 채팅
- 1:1(커플) 채팅방 1개. 메시지 타입: `TEXT`, `PHOTO`, `DRAWING`(그림 참조), `STICKER`.
- 스티커 8종(알콩 스티커): `LOVE_YOU`(사랑해), `MISS_YOU`(보고싶어), `HUG`(꼬옥), `ATE_YET`(밥 먹었어?), `GOOD_NIGHT`(잘 자), `SORRY`(미안해), `HOORAY`(만세!), `POKE`(콕!). 이미지 자원은 앱에 내장, 서버는 코드만 저장.
- 실시간 전송: 소켓 `chat:send` → 저장 → `chat:message` 로 둘 다에게. REST 로도 전송 가능(오프라인 재전송용), **클라이언트 생성 `clientMessageId` 로 멱등 처리**.
- 읽음 표시: `chat:read`(마지막으로 읽은 메시지 ID). 안 읽은 메시지에 1 표시.
- 상대가 앱 밖이면 푸시(채팅 알림 설정 켠 경우). 연속 메시지는 클라이언트/OS 쪽에서 묶음.
- 메시지 반응(하트 등)은 선택 기능 — 스키마만 열어둔다.
- 기록: 커서 기반 무한 스크롤(최신→과거).
- presence: "접속 중".

### 4.12 오늘 기분
- 사용자별 하루 1개(수정 가능). 값: `GOOD`(좋아), `FLUTTER`(설레), `CALM`(평온), `TIRED`(피곤), `SAD`(슬퍼), `ANGRY`(화나).
- 설정 즉시 상대에게 `mood:updated` 이벤트("자기에게도 바로 보여요").
- 홈에 "나 · 아직 / 상대 기분" 표시.

### 4.13 알림
- 두 가지: **푸시**(FCM/APNs) + **앱 내 알림 목록**(Figma "알림" 화면).
- 알림 종류(`NotificationType`)와 사용자 설정 토글(Figma 설정 화면 기준):

| 설정 토글 | 알림 종류 | 문구 예 |
|---|---|---|
| 그림 도착 | `DRAWING_RECEIVED`, `LOCKSCREEN_RECEIVED` | 자기가 그림을 보냈어요 / 눌러서 그림 보기 |
| 채팅 | `CHAT_MESSAGE` | 자기: 오늘 뭐해? |
| 오늘의 주제 | `TOPIC_ARRIVED`, `TOPIC_PARTNER_SUBMITTED`, `TOPIC_DEADLINE_SOON`, `TOPIC_REVEALED` | 오늘의 주제가 도착했어요 / 자기가 오늘의 주제를 그렸어요 |
| 그리는 중 | `PARTNER_DRAWING` | 자기가 그림을 그리는 중이에요 (10분에 한 번) |
| 펫 | `PET_HUNGRY` | 콩떡이 배고파요 |
| 기념일 | `ANNIVERSARY` | 오늘은 100일이에요 |
| 커플 연결 | `COUPLE_CONNECTED`, `COUPLE_DISCONNECTED`, `PARTNER_DELETED` | |

- 오늘의 주제 알림 시간: 사용자 설정(기본 09:00).
- 알림 목록: 최신순, 읽음 처리, 누르면 이동할 `deeplink` 포함.
- 푸시 문구의 상대 이름은 **받는 사람이 정한 애칭**으로 치환.
- 푸시 실패(무효 토큰)는 토큰 비활성 처리.

### 4.14 커플 연결 해제
- 확인 후 해제. 해제하면 둘 다 펫·그림·채팅을 볼 수 없다(Figma 문구).
- 데이터는 **30일 보관 후 삭제**(설정값). 같은 두 사람이 30일 안에 다시 연결하면 복구(선택 기능, 우선 보관만 구현).
- 상대에게 알림 `COUPLE_DISCONNECTED`. 둘 다 온보딩 `NEED_COUPLE` 로.

### 4.15 개인정보 / 보안
- 모든 커플 리소스 접근은 **"요청자가 이 커플의 구성원인가"** 를 가드에서 검사(`CoupleMemberGuard`). 다른 커플 데이터 접근 = 404.
- 파일 키는 추측 불가능한 UUID 경로(`couples/{coupleId}/drawings/{uuid}.png`). 버킷은 비공개, presigned URL 만 사용.
- 레이트 리밋: 로그인, 초대 코드 입력, 채팅 전송, 소켓 이벤트.
- 로그에 토큰·메시지 본문·이미지 URL 남기지 않기.
- 생년월일은 현재 수집하지 않는다.

## 5. 데이터 모델 (Prisma 초안)

> 필드명·관계는 구현 중 다듬어도 되지만, 규칙(유니크 제약, 멱등성)은 유지할 것.

```prisma
enum AuthProvider { KAKAO APPLE GOOGLE }
enum Platform { IOS ANDROID }
enum PetSpecies { ALKONG DALKONG KONGKONG }
enum PetStage { EGG BABY ADULT }
enum DrawingKind { FREE TOPIC LOCKSCREEN CHAT }
enum TopicType { SOLO HALF_SPLIT }
enum MessageType { TEXT PHOTO DRAWING STICKER }
enum Mood { GOOD FLUTTER CALM TIRED SAD ANGRY }
enum CoupleStatus { ACTIVE DISCONNECTED }

model User {
  id               String   @id @default(uuid())
  name             String              // 프로필 이름
  profileImageKey  String?
  timezone         String   @default("Asia/Seoul")
  topicAlarmTime   String   @default("09:00") // HH:mm, 사용자 시간대
  createdAt        DateTime @default(now())
  deletedAt        DateTime?
  identities       AuthIdentity[]
  devices          Device[]
  refreshTokens    RefreshToken[]
  notificationPref NotificationPref?
  memberships      CoupleMember[]
}

model AuthIdentity {
  id             String       @id @default(uuid())
  userId         String
  provider       AuthProvider
  providerUserId String
  email          String?
  user           User @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@unique([provider, providerUserId])
}

model RefreshToken {
  id         String   @id @default(uuid())
  userId     String
  deviceId   String?
  tokenHash  String   @unique
  expiresAt  DateTime
  revokedAt  DateTime?
  replacedBy String?
  user       User @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model Device {
  id              String   @id @default(uuid())
  userId          String
  platform        Platform
  pushToken       String?  // FCM
  widgetPushToken String?  // iOS 위젯 전용 APNs 토큰(선택)
  screenWidth     Int?     // 잠금화면 미리보기용
  screenHeight    Int?
  osVersion       String?
  appVersion      String?
  active          Boolean  @default(true)
  lastSeenAt      DateTime @default(now())
  user            User @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model NotificationPref {
  userId          String  @id
  drawing         Boolean @default(true)
  chat            Boolean @default(true)
  topic           Boolean @default(true)
  partnerDrawing  Boolean @default(true)
  pet             Boolean @default(true)
  anniversary     Boolean @default(true)
  coupleEvents    Boolean @default(true)
  user            User @relation(fields: [userId], references: [id], onDelete: Cascade)
}

model InviteCode {
  code       String   @id      // 6자리
  creatorId  String
  expiresAt  DateTime
  usedAt     DateTime?
  createdAt  DateTime @default(now())
}

model Couple {
  id             String       @id @default(uuid())
  status         CoupleStatus @default(ACTIVE)
  startedAt      DateTime?    @db.Date
  timezone       String       @default("Asia/Seoul")
  photoKey       String?      // 홈 "우리 사진"
  streak         Int          @default(0)
  lastStreakDate DateTime?    @db.Date
  disconnectedAt DateTime?
  purgeAfter     DateTime?
  createdAt      DateTime     @default(now())
  members        CoupleMember[]
  pet            Pet?
}

model CoupleMember {
  coupleId          String
  userId            String
  nicknameForPartner String?  // 최대 10자
  lastReadMessageId String?
  joinedAt          DateTime @default(now())
  couple            Couple @relation(fields: [coupleId], references: [id], onDelete: Cascade)
  user              User   @relation(fields: [userId], references: [id], onDelete: Cascade)
  @@id([coupleId, userId])
  // 한 사용자는 ACTIVE 커플 1개만: 서비스 로직 + 부분 유니크 인덱스(raw SQL 마이그레이션)
}

model Pet {
  id            String     @id @default(uuid())
  coupleId      String     @unique
  species       PetSpecies?          // 부화 전 null
  stage         PetStage   @default(EGG)
  name          String?              // 최대 8자
  level         Int        @default(1)
  exp           Int        @default(0)
  hunger        Int        @default(20)
  affection     Int        @default(50)
  statsUpdatedAt DateTime  @default(now())
  hatchedAt     DateTime?
  couple        Couple @relation(fields: [coupleId], references: [id], onDelete: Cascade)
}

model PetDailyAction {        // 하루 행동 제한
  coupleId  String
  localDate DateTime @db.Date
  feeds     Int @default(0)   // 최대 3
  pets      Int @default(0)   // 최대 5
  xpEarned  Int @default(0)   // 하루 상한 150
  chatXpCount Int @default(0) // 최대 5
  @@id([coupleId, localDate])
}

model XpEvent {               // 경험치 지급 기록(멱등)
  id        String   @id @default(uuid())
  coupleId  String
  kind      String   // TOPIC_BOTH, STREAK_BONUS, DRAWING_SENT, CHAT, FEED, PET, BOTH_ACTIVE
  refId     String?  // 관련 리소스 ID
  localDate DateTime @db.Date
  amount    Int
  createdAt DateTime @default(now())
  @@unique([coupleId, kind, refId, localDate])
}

model RoomItem {              // 펫 방 꾸미기 카탈로그
  id           String @id     // e.g. ROUND_RUG, MUSHROOM_LAMP, SMALL_SOFA
  name         String
  unlockLevel  Int    @default(1)
}

model CoupleRoomItem {
  coupleId  String
  itemId    String
  placed    Boolean @default(false)
  @@id([coupleId, itemId])
}

model Drawing {
  id          String      @id @default(uuid())
  coupleId    String
  authorId    String
  kind        DrawingKind
  imageKey    String      // 컬러 PNG
  monoKey     String?     // 잠금화면용 흰색 단색 PNG
  strokesKey  String?     // 스트로크 JSON (S3)
  width       Int?
  height      Int?
  topicEntryId String?    @unique
  createdAt   DateTime    @default(now())
  @@index([coupleId, kind, createdAt])
}

model Topic {                 // 주제 풀
  id      String    @id @default(uuid())
  title   String    // "내 책상 위", "바다", "미래의 우리 집"
  type    TopicType @default(SOLO)
  active  Boolean   @default(true)
}

model CoupleTopic {           // 커플의 하루 주제
  id          String   @id @default(uuid())
  coupleId    String
  topicId     String
  localDate   DateTime @db.Date
  deadlineAt  DateTime
  revealedAt  DateTime?
  @@unique([coupleId, localDate])
  @@unique([coupleId, topicId])  // 재출제 방지(풀 소진 시 정책에 따라 완화)
}

model TopicEntry {            // 각자의 제출
  id            String   @id @default(uuid())
  coupleTopicId String
  userId        String
  drawingId     String   @unique
  submittedAt   DateTime @default(now())
  @@unique([coupleTopicId, userId])  // 제출 1회, 수정 불가
}

model CanvasSession {
  id        String   @id @default(uuid())
  coupleId  String
  active    Boolean  @default(true)
  createdAt DateTime @default(now())
  strokes   CanvasStroke[]
}

model CanvasStroke {
  id        String   @id // 클라이언트 생성 UUID(멱등)
  sessionId String
  authorId  String
  data      Json     // { color, width, points: [[x,y,t],...] }
  undone    Boolean  @default(false)
  createdAt DateTime @default(now())
  session   CanvasSession @relation(fields: [sessionId], references: [id], onDelete: Cascade)
}

model Message {
  id              String      @id @default(uuid())
  coupleId        String
  senderId        String
  clientMessageId String
  type            MessageType
  text            String?
  photoKey        String?
  drawingId       String?
  sticker         String?
  createdAt       DateTime    @default(now())
  @@unique([senderId, clientMessageId])
  @@index([coupleId, createdAt])
}

model MoodEntry {
  userId    String
  localDate DateTime @db.Date
  mood      Mood
  updatedAt DateTime @updatedAt
  @@id([userId, localDate])
}

model Notification {
  id        String   @id @default(uuid())
  userId    String
  type      String
  title     String
  body      String
  deeplink  String?
  readAt    DateTime?
  createdAt DateTime @default(now())
  @@index([userId, createdAt])
}
```

## 6. REST API

공통
- 기본 경로 `/v1`. 인증은 `Authorization: Bearer <accessToken>`.
- 에러 형식: `{ "error": { "code": "CODE_EXPIRED", "message": "...", "details": {...} } }`. 에러 코드는 enum 으로 관리.
- 목록은 커서 페이지네이션: `?cursor=<id>&limit=20` → `{ items, nextCursor }`.
- 시간은 ISO 8601(UTC), 날짜(local date)는 `YYYY-MM-DD`.

### Auth
| Method | Path | 설명 |
|---|---|---|
| POST | `/auth/login` | `{ provider, token, device: {platform, pushToken?, screenWidth?, screenHeight?, osVersion?, appVersion?} }` → 토큰 + user + onboardingState |
| POST | `/auth/refresh` | `{ refreshToken }` → 새 토큰 쌍(회전) |
| POST | `/auth/logout` | 현재 기기 refresh 폐기 |
| DELETE | `/me` | 회원 탈퇴 |

### Me / Device / Settings
| Method | Path | 설명 |
|---|---|---|
| GET | `/me` | 프로필 + onboardingState + 커플 요약 |
| PATCH | `/me` | `name`, `profileImageKey`, `timezone`, `topicAlarmTime` |
| PUT | `/me/devices/current` | 푸시 토큰·화면 크기 갱신 |
| GET/PATCH | `/me/notification-prefs` | 알림 토글 |

### Couple
| Method | Path | 설명 |
|---|---|---|
| POST | `/couple/invite-codes` | 내 코드 생성(기존 코드 무효) → `{ code, expiresAt }` |
| GET | `/couple/invite-codes/current` | 내 활성 코드 |
| POST | `/couple/join` | `{ code }` → 연결. 실패 시 남은 시도 수 |
| GET | `/couple` | 커플 정보: 상대(애칭 반영), startedAt, D+N, 다음 기념일, 사진, streak |
| PATCH | `/couple` | `startedAt`, `photoKey` |
| PATCH | `/couple/me` | `nicknameForPartner` |
| GET | `/couple/partner-device` | 상대 플랫폼·화면 크기(잠금화면 미리보기용) |
| DELETE | `/couple` | 연결 해제 |

### Home
| Method | Path | 설명 |
|---|---|---|
| GET | `/home` | 홈 화면 한 번에: 날짜, 이름들, D+N, streak, 오늘의 주제 요약/남은 시간, 펫 요약+오늘 행동 횟수, 오늘 기분(나/상대), 상대 최신 그림, 다음 기념일, 우리 사진, 최근 채팅 1개 |

### Pet
| Method | Path | 설명 |
|---|---|---|
| GET | `/pet` | 펫 상태(lazy 계산), 오늘 행동 횟수, 오늘 획득 XP/150, 다음 단계 조건 |
| POST | `/pet/hatch` | 부화 → species 결정. 둘에게 `pet:updated` |
| PATCH | `/pet` | `{ name }` |
| POST | `/pet/feed` | 하루 3회 |
| POST | `/pet/pet` | 쓰다듬기, 하루 5회 |
| GET | `/pet/room` | 방 아이템 보유/배치 + 액자에 걸 그림(최근 둘 다 완료 주제) |
| PATCH | `/pet/room/items/:itemId` | `{ placed: boolean }` |
| GET | `/pet/xp-rules` | 경험치 규칙 표(설정값을 그대로 내려줌) |

### Daily Topic
| Method | Path | 설명 |
|---|---|---|
| GET | `/topics/today` | 주제, deadlineAt, 상태, 내 그림, 상대 제출 여부, (BOTH면) 상대 그림 |
| POST | `/topics/today/entries` | `{ drawing: { imageKey, strokesKey } }` 제출(1회). 둘 다면 공개 처리 |
| GET | `/topics/week` | 이번 주 요일별 완료 상태(오늘의 주제 화면 상단 요일 표시) |
| GET | `/topics/history?month=YYYY-MM` | 날짜별 상태 |
| GET | `/topics/history/:localDate` | 날짜 상세(주제 + 두 그림) |

### Drawings / Uploads
| Method | Path | 설명 |
|---|---|---|
| POST | `/uploads/presign` | `{ purpose: DRAWING|DRAWING_MONO|STROKES|PHOTO|PROFILE|COUPLE_PHOTO, contentType }` → `{ key, uploadUrl, expiresAt }` |
| POST | `/drawings` | `{ kind: FREE|LOCKSCREEN, imageKey, monoKey?, strokesKey?, width, height }` → 상대 푸시·이벤트, XP |
| GET | `/drawings?from=partner|me&kind=FREE` | 그림 기록(커서) |
| GET | `/drawings/:id` | 상세(presigned URL) |

### Canvas (같이 그리기)
| Method | Path | 설명 |
|---|---|---|
| POST | `/canvas/session` | 활성 세션 가져오기 또는 생성 |
| POST | `/canvas/session/send` | `{ imageKey, strokesKey }` → FREE 그림 생성, 세션 종료 |

### Chat
| Method | Path | 설명 |
|---|---|---|
| GET | `/chat/messages?cursor=&limit=` | 과거 메시지 |
| POST | `/chat/messages` | `{ clientMessageId, type, text?, photoKey?, drawingId?, sticker? }` (소켓과 동일 로직) |
| POST | `/chat/read` | `{ lastReadMessageId }` |

### Mood
| Method | Path | 설명 |
|---|---|---|
| PUT | `/moods/today` | `{ mood }` |

### Notifications
| Method | Path | 설명 |
|---|---|---|
| GET | `/notifications?cursor=` | 알림 목록 |
| POST | `/notifications/read` | `{ ids? }` 없으면 전체 읽음 |

### Widgets
| Method | Path | 설명 |
|---|---|---|
| GET | `/widgets/snapshot` | §4.10 내용 한 번에. 캐시 헤더 짧게 |

### Admin (내부용, 선택)
- 주제 풀 CRUD, 방 아이템 카탈로그 CRUD. 별도 관리자 키로 보호.

## 7. 실시간 (Socket.IO)

- 네임스페이스 `/rt`. 연결 시 `auth.token` 으로 access token 검증. 실패하면 연결 거부.
- 연결되면 서버가 자동으로 `couple:{coupleId}` 방에 넣는다. 캔버스는 `couple:{coupleId}:canvas` 에 `canvas:join` 으로 입장.
- Redis adapter 로 다중 인스턴스 지원.
- 모든 클라이언트 → 서버 이벤트는 ack 콜백으로 `{ ok, error? }` 응답.

| 방향 | 이벤트 | payload | 비고 |
|---|---|---|---|
| S→C | `couple:connected` | couple 요약 | 초대 코드 만든 사람의 대기 화면 해제 |
| S→C | `couple:updated` | 변경 필드 | 사귄 날짜, 사진 등 |
| S→C | `couple:disconnected` | | |
| S→C | `presence:update` | `{ userId, online, inCanvas, inTopicCanvas }` | "접속 중", "그리는 중…" |
| C→S | `presence:topic_canvas` | `{ inCanvas: boolean }` | 상대에게 그리는 중 표시 + (10분 1회) 푸시 |
| S→C | `pet:updated` | 펫 상태 | 부화, 이름, 밥, 쓰다듬기, 레벨업 |
| S→C | `xp:gained` | `{ kind, amount, todayTotal }` | |
| S→C | `topic:partner_submitted` | `{ submittedAt }` | **그림 데이터 절대 포함 금지** |
| S→C | `topic:revealed` | 두 그림 | |
| S→C | `drawing:received` | 그림 메타 | |
| S→C | `mood:updated` | `{ userId, mood }` | |
| C→S | `chat:send` | 메시지 | 멱등(clientMessageId) |
| S→C | `chat:message` | 메시지 | 둘 다에게 |
| C→S | `chat:read` | `{ lastReadMessageId }` | |
| S→C | `chat:read` | `{ userId, lastReadMessageId }` | |
| C→S | `chat:typing` | | 선택 |
| C→S | `canvas:join` / `canvas:leave` | | |
| S→C | `canvas:snapshot` | 저장된 스트로크 전체 | 입장 시 |
| C→S | `canvas:points` | `{ strokeId, points:[[x,y,t]...], color, width }` | **중계만**, 레이트 리밋 |
| S→C | `canvas:points` | 동일 | 상대에게 |
| C→S | `canvas:stroke_end` | 완성 스트로크 | 저장 후 상대에게 |
| C→S | `canvas:undo` | `{ strokeId }` | 내 스트로크만 |
| C→S | `canvas:clear` | | |
| C→S | `canvas:cursor` | `{ x, y }` | 중계만, 저장 안 함 |

## 8. 예약 작업 (BullMQ)

| 작업 | 시점 | 내용 |
|---|---|---|
| 주제 배정 | 커플 시간대 매일 00:00 | `CoupleTopic` 생성, 전날 마감 처리(EXPIRED 상태 확정, 연속 기록 끊김 판정) |
| 주제 알림 | 사용자별 `topicAlarmTime` | `TOPIC_ARRIVED` 푸시 |
| 마감 임박 알림 | 마감 2시간 전 | 미제출자에게 `TOPIC_DEADLINE_SOON` |
| 기념일 알림 | 기념일 당일 09:00(커플 시간대) | `ANNIVERSARY` |
| 펫 배고픔 확인 | 1시간마다 | 배고픔 70% 이상 & 오늘 미발송이면 `PET_HUNGRY` |
| 해제 커플 정리 | 매일 | `purgeAfter` 지난 커플 데이터와 파일 삭제 |
| 초대 코드 정리 | 매시간 | 만료 코드 삭제 |
| 고아 업로드 정리 | 매일 | DB에 연결 안 된 S3 객체 삭제 |

- 작업은 **멱등**해야 한다(재시도·중복 실행 안전). 예: 주제 배정은 `(coupleId, localDate)` 유니크로 보호.
- 시간대 처리: `date-fns-tz` 또는 `Luxon`. 서버 시간대에 의존하지 말 것.

## 9. 환경 변수 (예시)

```
NODE_ENV, PORT
DATABASE_URL
REDIS_URL
JWT_ACCESS_SECRET, JWT_ACCESS_TTL=15m
JWT_REFRESH_SECRET, JWT_REFRESH_TTL=30d
KAKAO_REST_API_KEY
APPLE_BUNDLE_ID, APPLE_TEAM_ID
GOOGLE_CLIENT_IDS (쉼표 구분: iOS/Android/Web)
S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY
FIREBASE_SERVICE_ACCOUNT_JSON
APNS_KEY_ID, APNS_TEAM_ID, APNS_PRIVATE_KEY (선택)
ADMIN_API_KEY
PET_SPECIES_STRATEGY=MET_DATE
```

## 10. 개발 단계 (마일스톤)

각 단계는 **e2e 테스트가 통과해야 완료**.

1. **M0 기반**: 프로젝트 생성, Docker Compose(postgres/redis/minio), Prisma, config 검증, 로깅, 에러 형식, Swagger, health check, CI(lint+test).
2. **M1 인증**: 소셜 로그인 3종(검증 로직은 어댑터로 분리, 테스트에선 가짜 어댑터), JWT/Refresh 회전, 기기 등록, `/me`, 탈퇴.
3. **M2 커플**: 초대 코드 생성/입력(실패 제한, 경쟁 조건), 소켓 연결 + `couple:connected`, 커플 정보/애칭/D+N/기념일, 연결 해제.
4. **M3 업로드 & 그림**: presign, `/drawings`, 그림 기록, 상대 푸시(PushService 추상화 + 가짜 구현), `/home` 1차.
5. **M4 펫 & 경험치**: 알/부화/종 전략/이름, lazy 상태 계산, 밥·쓰다듬기 제한, XP 엔진(상한·멱등), 레벨·단계, 방 꾸미기.
6. **M5 오늘의 주제**: 배정 작업, 제출, **동시 공개 보안 테스트**, 상태 머신, 연속 기록, 기록 달력, 관련 알림 작업.
7. **M6 실시간**: 같이 그리기(중계/저장/스냅샷/undo/clear/cursor), presence, 채팅(소켓+REST 멱등, 읽음), 기분.
8. **M7 알림 & 위젯**: 앱 내 알림 목록, 설정 토글 반영, 애칭 치환, `/widgets/snapshot`, 잠금화면 손글씨(`LOCKSCREEN` + mono), 상대 기기 정보.
9. **M8 운영 준비**: 정리 작업들, 레이트 리밋, 보안 점검, 부하 테스트(소켓), 배포 문서.

## 11. 정해지지 않은 것 (구현은 설정값/기본값으로 진행, 기획 확정 시 교체)

- 보라색 펫 이름: `달콩이` vs `밤콩` (Figma 는 밤콩). enum 은 `DALKONG` 유지, 표시명은 앱이 관리.
- 펫 종 배정 방식 최종 결정(기본 `MET_DATE`).
- 밥 주기/쓰다듬기/둘 다 같은 날 활동의 경험치 수치.
- 배고픔·애정도 증감 속도.
- 마감 후 한 명만 제출한 그림을 상대가 볼 수 있는지(기본: 볼 수 있음).
- 연결 해제 후 데이터 보관 기간과 재연결 복구 여부(기본: 30일 보관, 복구는 미구현).
- 방 꾸미기 아이템 목록과 해금 레벨.
- 주제 풀 초기 데이터(최소 60개 시드 필요). 예: 내 책상 위, 바다, 미래의 우리 집, 내가 닮은 동물, 데이트 코스, 오늘 먹은 것, 비 오는 날.
