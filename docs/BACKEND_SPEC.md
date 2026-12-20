# 알콩 백엔드 명세서 (Backend Spec)

> 이 문서는 알콩 앱의 **백엔드(NestJS + TypeScript)** 를 만들기 위한 단일 기준 문서입니다.
> 모바일 앱(React Native)과 웹은 다른 팀원이 만들고, 이 저장소는 **서버만** 다룹니다.
> 기획 출처: 노션 기능 명세서, Figma 디자인 파일 `알콩`, 기획 개편 트래킹 이슈 #41.
> 마지막 정리: 2026-12-20 (그림일기 → 데이트 기록 앱으로 개편)

---

## 1. 제품 한 줄 요약

**알콩**은 커플이 데이트를 시작할 때 버튼을 누르면 러닝 앱처럼 이동 경로와 머문 곳을 기록하고, 데이트 중 찍은 사진(기본 카메라 포함)을 시간·위치와 함께 모아 지도에 보여 주며, 한 달 단위의 낭만적인 수첩 **'우리들의 만남'** 에 남겨 주는 커플 데이트 기록 앱이다. 채팅과 기념일 같은 커플 기본 기능은 그대로 둔다.

- 사용자 단위: **커플(2명)**. 거의 모든 데이터는 `coupleId` 에 묶인다.
- 기본 시간대: `Asia/Seoul`. 날짜 경계(오늘, 월, 데이트 날짜)는 **커플 시간대 기준**.
- 화면(앱): 홈 / 데이트(시작·진행·지도) / 수첩 / 채팅 / 설정. 앱을 안내하는 **마스코트 캐릭터**가 곳곳에 나온다(클라이언트 전용).

### 개편으로 빠진 기능
그림 보내기, 잠금화면 손글씨, 오늘의 주제(동시 공개), 같이 그리기, 펫·경험치·방 꾸미기, 연속 기록(streak). 관련 테이블·API·소켓 이벤트·예약 작업은 모두 제거한다.

## 2. 용어

| 용어 | 뜻 |
|---|---|
| 커플(Couple) | 연결된 사용자 2명의 묶음 |
| 상대(Partner) | 커플 안의 다른 한 명 |
| 애칭(Nickname for partner) | 내가 상대를 부르는 이름. 내 화면·알림·위젯에서 상대 이름 대신 표시. 비우면 상대 프로필 이름 |
| 사귄 날짜(startedAt) | D+N 계산 기준일. 사귄 날 = 1일 |
| 데이트(Date session) | '데이트 시작'부터 '종료'까지 하나의 기록 단위. 경로·머문 곳·사진·수첩 페이지가 여기에 묶인다 |
| 위치 포인트(Location point) | 앱이 백그라운드에서 기록한 좌표 1개 |
| 트랙(Track) | 한 사용자가 한 데이트에서 올린 위치 포인트 묶음 |
| 경로(Route) | 지도에 그리는 단순화한 폴리라인 |
| 머문 곳(Stay) | 일정 반경 안에 일정 시간 이상 머문 구간. 장소 이름·체류 시간을 가진다 |
| 데이트 사진(Date photo) | 데이트 시간 안에 찍힌 사진. 촬영 시각·위치를 가진다 |
| 수첩 '우리들의 만남'(Journal) | 월 단위로 묶어 보는 데이트 기록 수첩. 데이트 1개 = 페이지 1장 |
| 마스코트(Mascot) | 앱을 상징하고 안내하는 캐릭터. 서버 데이터 없음 |

## 3. 기술 스택 (확정)

| 영역 | 선택 | 메모 |
|---|---|---|
| 런타임 | Node.js 22 LTS | |
| 프레임워크 | NestJS 11, TypeScript `strict: true` | 모듈 단위 구조 |
| DB | PostgreSQL 16 | |
| ORM | Prisma | 마이그레이션은 `prisma migrate` |
| 캐시/큐/실시간 확장 | Redis 7 | Socket.IO Redis adapter, BullMQ, 레이트 리밋, presence, 역지오코딩 캐시 |
| 실시간 | `@nestjs/websockets` + Socket.IO | 채팅, presence, 데이트 상태 동기화 |
| 작업 큐/스케줄 | BullMQ | 데이트 요약, 사진 썸네일, 정리 작업 |
| 파일 저장 | S3 호환 스토리지 | Presigned URL 업로드/다운로드 |
| 이미지 처리 | `sharp` | 썸네일·표시용 이미지 생성, EXIF 제거 |
| 역지오코딩 | 카카오 로컬 API | 어댑터로 감싸고 테스트는 Fake |
| 푸시 | FCM(`firebase-admin`) | iOS 도 FCM 토큰 사용 |
| 인증 | 소셜 로그인(카카오, 애플, 구글) 서버 검증 → 자체 JWT 발급 | Access 15분, Refresh 30일(회전) |
| 검증 | `class-validator` + `class-transformer`, 전역 `ValidationPipe` (whitelist, forbidNonWhitelisted) | |
| API 문서 | `@nestjs/swagger` (OpenAPI) | `/docs` |
| 설정 | `@nestjs/config` + zod 로 env 검증 | |
| 로깅 | `nestjs-pino` | 요청 ID 포함 |
| 테스트 | Jest(단위), Supertest + Testcontainers(Postgres, Redis) e2e | |

## 4. 도메인 규칙 (꼭 지켜야 하는 것)

### 4.1 사용자 / 인증
- 로그인 수단: **카카오, 애플, 구글**. 클라이언트가 받은 토큰을 서버가 검증한다.
  - 카카오: access token 의 `app_id` 가 `KAKAO_APP_ID` 와 같은지 확인 후 `/v2/user/me` 조회.
  - 애플: identity token(JWT)을 애플 JWKS 로 검증, `aud`=앱 번들 ID.
  - 구글: ID token 검증(`google-auth-library`).
- `(provider, providerUserId)` 유니크. 최초 로그인 시 User 생성.
- Refresh token 은 **해시로 저장**, 사용 시 회전. 재사용 감지 시 해당 사용자 모든 refresh 폐기.
- 로그아웃: 해당 기기의 refresh token 폐기 + 해당 기기 푸시 토큰 비활성.
- **회원 탈퇴**: 계정과 개인 데이터 즉시 삭제. 커플 연결 자동 해제, 상대에게 알림.
- 앱 잠금(4자리 비밀번호)은 **클라이언트 전용**.

### 4.2 온보딩 상태
1. `NEED_COUPLE` — 커플 미연결
2. `NEED_COUPLE_INFO` — 연결됐지만 사귄 날짜 미입력
3. `DONE`

(개편 전의 `NEED_PET` 은 없어졌다.)

### 4.3 커플 연결 (초대 코드)
- 코드: **6자리, 대문자+숫자**, 헷갈리는 문자(`0 O 1 I`) 제외. 유효기간 **24시간**. 사용자당 활성 코드 1개.
- 코드 입력 실패: **5회 연속 실패 시 1분 잠금**, 응답에 남은 시도 수.
- 실패 사유: `CODE_NOT_FOUND`, `CODE_EXPIRED`, `CODE_OWN`, `ALREADY_COUPLED`.
- 연결 성공 시 코드를 만든 사람에게 `couple:connected` 이벤트.
- 연결은 트랜잭션으로 처리(동시 입력 경쟁 조건 방지).

### 4.4 커플 정보
- 사귄 날짜(`startedAt`): 한 명이 입력하면 둘 다에게 반영. 미래 날짜 불가.
- **D+N** = (커플 시간대 오늘 − startedAt) + 1.
- 기념일: 100일 단위 + 매년. "다음 기념일" 과 D-day 를 홈·위젯에 제공.
- 애칭: 사용자별로 따로 저장, 최대 10자.
- 홈 "우리 사진": 커플 공용 사진 1장.
- 커플 시간대 `timezone`: 기본 `Asia/Seoul`.

### 4.5 데이트 세션
- 커플당 **진행 중(ACTIVE) 데이트는 최대 1개**. DB 부분 유니크 인덱스로 보장한다.
- `POST /dates` 로 시작. 이미 진행 중인 데이트가 있으면 새로 만들지 않고 **그 데이트를 반환**한다(상대가 먼저 시작했으면 합류). 둘이 거의 동시에 시작해도 1개만 생긴다.
- 둘 중 누구나 종료할 수 있다. 종료하면 상대에게 `date:ended` 이벤트.
- 시작 시 상대에게 `date:started` 이벤트 + `DATE_STARTED` 푸시.
- 데이트 날짜(`localDate`)는 **시작 시각의 커플 시간대 날짜**.
- 최대 진행 시간(기본 **12시간**, 설정값)을 넘긴 데이트는 정리 작업이 자동 종료한다. 종료 시각은 마지막 위치 포인트 시각(없으면 시작 + 최대 시간).
- 종료 직후 **요약 작업**(§4.7)을 큐에 넣는다. 요약 상태: `PENDING` → `READY` | `FAILED`.
- 종료할 때 같은 트랜잭션에서 수첩 페이지(§4.11)를 빈 초안으로 만든다.
- 삭제: 둘 중 누구나 가능. 경로·머문 곳·사진·수첩 페이지와 파일까지 함께 삭제. 상대에게 `date:deleted`.

### 4.6 이동 경로 (위치 포인트)
- 앱이 백그라운드에서 모은 포인트를 **배치로** 올린다(`POST /dates/:id/locations`, 한 번에 최대 **500개**).
- 포인트: `clientPointId`(UUID), `lat`, `lng`, `accuracy`(m), `speed?`(m/s), `recordedAt`.
- **멱등**: `clientPointId` DB 유니크. 같은 배치를 다시 올려도 한 번만 저장된다. 응답은 `{ accepted, duplicated, rejected }`.
- 거르는 포인트(`rejected`): 정확도가 기준(기본 **100m**)보다 나쁨, 좌표 범위 밖, 데이트 시작 전 또는 종료 후(종료 후 여유 **10분**까지는 받음).
- 진행 중이거나 종료 후 여유 시간 안의 데이트에만 업로드할 수 있다. 그 밖에는 `DATE_NOT_ACTIVE`.
- 포인트는 **사용자별 트랙**으로 저장한다(둘이 각자 기록 가능).
- 좌표는 로그에 남기지 않는다. 레이트 리밋 적용.

### 4.7 경로 요약과 머문 곳
- 종료 후 BullMQ 작업이 계산한다. 작업은 멱등(다시 실행하면 같은 결과로 덮어씀).
- **대표 트랙**: 두 사람 트랙 중 포인트가 더 많은 트랙. 지도·거리·머문 곳은 대표 트랙 기준.
- 총 거리: 대표 트랙의 연속 포인트 사이 거리 합(haversine). 한 구간 속도가 비정상(기본 **50m/s** 초과)이면 GPS 튐으로 보고 제외.
- 총 시간 = 종료 − 시작. 이동 시간 = 총 시간 − 머문 곳 체류 시간 합.
- 경로: Douglas-Peucker 단순화(허용 오차 기본 **10m**)한 `[lat, lng]` 배열.
- **머문 곳**: 시간순 포인트를 훑으며 첫 포인트 기준 반경(기본 **100m**) 안에 계속 있는 구간을 찾고, 그 구간이 최소 체류 시간(기본 **10분**) 이상이면 머문 곳 1개. 중심 좌표는 구간 포인트 평균. 도착·출발 시각, 체류 시간을 가진다. 반경 밖으로 튄 포인트가 **1개뿐**이면 구간을 끊지 않는다.
- 요약 완료 시 둘에게 `date:summary_ready` 이벤트 + `DATE_SUMMARY_READY` 푸시.
- 요약 전 조회 응답은 `summaryStatus: PENDING` 이고 경로·머문 곳은 빈 배열.

### 4.8 장소 이름 (역지오코딩)
- 머문 곳마다 카카오 로컬 API 로 **근처 장소 이름**(카테고리 검색: 카페·음식점·관광명소·문화시설 등, 반경 기본 50m, 가장 가까운 곳)과 **주소**를 붙인다.
- `GeocodingProvider` 인터페이스 + 카카오 어댑터 + Fake. `KAKAO_REST_API_KEY` 가 없으면 이름 없이 진행한다.
- 결과는 좌표(소수 4자리) 단위로 Redis 에 캐시(기본 30일).
- 역지오코딩이 실패해도 요약은 `READY` 로 끝나고 이름만 비운다.
- 사용자가 머문 곳 이름을 직접 바꿀 수 있다(`PATCH /dates/:id/stays/:stayId`). 직접 바꾼 이름은 요약을 다시 돌려도 유지한다.

### 4.9 데이트 사진
- 앱이 기기 사진 보관함에서 **데이트 시간대에 찍힌 사진**을 찾아(앱 밖 기본 카메라로 찍은 것도 포함) 사용자가 고른 것만 올린다.
- 업로드: `POST /uploads/presign`(purpose `DATE_PHOTO`, JPEG/PNG/WebP) → PUT → `POST /dates/:id/photos` 로 등록.
- 등록 필드: `clientAssetId`(기기 사진 ID), `key`, `takenAt`, `lat?`, `lng?`(EXIF), `width?`, `height?`.
- **중복 방지**: `(uploaderId, clientAssetId)` 유니크. 같은 사진을 다시 등록하면 기존 사진을 반환.
- 촬영 시각이 데이트 시간(시작 − 30분 ~ 종료 + 30분, 설정값) 밖이면 `PHOTO_OUT_OF_DATE_RANGE`.
- **위치 정하기**: EXIF 위치가 있으면 그대로(`locationSource: EXIF`). 없으면 촬영 시각에 가장 가까운 내 트랙(없으면 상대 트랙) 포인트 위치로 추정(`ROUTE`). 가장 가까운 포인트와 시간 차가 기본 **10분**을 넘으면 위치 없음(`NONE`).
- 진행 중 데이트에도 사진을 올릴 수 있다. 올리면 상대에게 `date:photos_added`.
- 사진 삭제는 올린 사람만. 파일도 삭제.
- 썸네일: 등록 후 BullMQ 작업이 **썸네일(긴 변 512px)** 과 **표시용 이미지(긴 변 1600px)** 를 JPEG 로 만든다. 이때 **EXIF(위치 포함)를 모두 제거**하고 회전은 EXIF 방향대로 적용한다. 실패하면 재시도, 끝까지 실패하면 `thumbStatus: FAILED`.
- 응답에는 썸네일·표시용 presigned URL 만 준다. **원본 URL 은 내려주지 않는다**(원본에는 위치 EXIF 가 남아 있다). 썸네일이 아직 없으면 URL 은 null.

### 4.10 데이트 기록 조회
- 상세(`GET /dates/:id`): 요약(거리·시간·이동 시간), 경로, 머문 곳(이름·주소·체류 시간), 사진(좌표·썸네일·표시용 URL), 시간순 타임라인(머문 곳과 사진을 시간 순서로 섞은 목록).
- 목록(`GET /dates?month=YYYY-MM`): 커서 페이지네이션, 최신순. 항목: 날짜, 상태, 대표 사진 썸네일, 장소 이름 최대 3개, 거리, 시간, 사진 수. `month` 는 커플 시간대 기준 `localDate` 의 월.
- 진행 중 데이트(`GET /dates/active`): `{ date }`, 없으면 `{ date: null }`.

### 4.11 수첩 '우리들의 만남'
- 데이트 1개당 수첩 페이지 1장(`JournalEntry`). 데이트가 끝나면 빈 초안이 생긴다.
- 페이지 내용: 제목(최대 40자), 대표 사진, 사진 배치(사진 ID 순서 목록), **두 사람이 각자 남기는 한마디**(최대 500자), 손그림·스티커 꾸미기.
- 제목·대표 사진·사진 배치 수정은 **낙관적 잠금**: 요청의 `version` 이 현재와 다르면 `JOURNAL_VERSION_CONFLICT`(409). 성공하면 `version` +1.
- 한마디는 사용자별로 따로 저장해서 충돌이 없다. 한마디를 쓰면 상대에게 `journal:updated` + `JOURNAL_UPDATED` 푸시.
- 월간 수첩(`GET /journal?month=YYYY-MM`): 그 달의 데이트 수, 총 거리, 사진 수, 표지 사진(그 달 첫 페이지 대표 사진) + 페이지 목록(날짜 오름차순).
- 꾸미기(`JournalAttachment`): `DRAWING`(손그림 이미지, 업로드 purpose `DRAWING`) 또는 `STICKER`(스티커 코드). 배치: `x`, `y`(0~1 상대 좌표), `rotation`(도), `scale`(0.2~5), `z`. 페이지당 최대 30개.
- 스티커 코드 목록은 `src/config/journal.ts` 한 곳에서 관리하고 `GET /journal/stickers` 로 내려준다. 이미지 자원은 앱에 내장.

### 4.12 마스코트
- 펫 대신 앱을 안내하는 마스코트 캐릭터. 문구·애니메이션은 **클라이언트 전용**이라 서버 데이터·API 는 없다.

### 4.13 위젯
`GET /widgets/snapshot` 이 한 번에 내려줄 것:
- D+N, 다음 기념일, 상대 표시 이름(애칭 반영)
- 진행 중 데이트(`id`, `startedAt`) 또는 null
- 최근 끝난 데이트: `id`, `localDate`, 대표 사진 썸네일 URL, 장소 이름 최대 3개 — 없으면 null

잠금화면 손글씨는 그림 기능과 함께 없어졌다.

### 4.14 채팅 (개편 전과 같음)
- 1:1(커플) 채팅방 1개. 메시지 타입: `TEXT`, `PHOTO`, `DRAWING`, `STICKER`.
  - `DRAWING` 은 손그림 이미지를 `photoKey`(업로드 purpose `DRAWING`)로 보낸다. (개편 전의 `drawingId` 참조는 그림 기능과 함께 없어졌다.)
- 스티커 8종: `LOVE_YOU`, `MISS_YOU`, `HUG`, `ATE_YET`, `GOOD_NIGHT`, `SORRY`, `HOORAY`, `POKE`.
- 소켓 `chat:send` 또는 REST 로 전송, **`clientMessageId` 로 멱등**. 읽음 표시 `chat:read`.
- 상대가 앱 밖이면 푸시(채팅 알림 설정 켠 경우).
- 기록: 커서 기반 무한 스크롤. presence: "접속 중".

### 4.15 오늘 기분 (개편 전과 같음)
- 사용자별 하루 1개(수정 가능). `GOOD`, `FLUTTER`, `CALM`, `TIRED`, `SAD`, `ANGRY`. 설정 즉시 상대에게 `mood:updated`.

### 4.16 알림
- **푸시**(FCM) + **앱 내 알림 목록**.

| 설정 토글 | 알림 종류 | 문구 예 | deeplink |
|---|---|---|---|
| 데이트 `date` | `DATE_STARTED` | 자기가 데이트 기록을 시작했어요 | `alcong://dates/active` |
| 데이트 `date` | `DATE_SUMMARY_READY` | 오늘 데이트 기록이 정리됐어요 | `alcong://dates/{dateId}` |
| 수첩 `journal` | `JOURNAL_UPDATED` | 자기가 수첩에 한마디 남겼어요 | `alcong://journal/{dateId}` |
| 채팅 `chat` | `CHAT_MESSAGE` | 자기: 오늘 뭐해? | `alcong://chat` |
| 기념일 `anniversary` | `ANNIVERSARY` | 오늘은 100일이에요 | `alcong://home` |
| 커플 연결 `coupleEvents` | `COUPLE_CONNECTED`, `COUPLE_DISCONNECTED`, `PARTNER_DELETED` | | `alcong://home`, `alcong://onboarding` |

- 푸시 `data`: `type`, `deeplink` + 종류별 ID(`dateId` 등). 모든 값은 문자열.
- 알림 목록: 최신순, 읽음 처리.
- 푸시 문구의 상대 이름은 **받는 사람이 정한 애칭**.
- 무효 토큰은 비활성 처리.

### 4.17 커플 연결 해제
- 해제하면 둘 다 데이트 기록·수첩·채팅을 볼 수 없다.
- 데이터는 **30일 보관 후 삭제**(설정값). 데이트·위치·사진·수첩과 파일 모두 삭제.
- 상대에게 `COUPLE_DISCONNECTED`. 둘 다 `NEED_COUPLE` 로.

### 4.18 개인정보 / 보안
- 모든 커플 리소스는 `CoupleMemberGuard` 를 거친다. 다른 커플 데이터 = **404**.
- 파일 키는 추측 불가능한 UUID 경로(`couples/{coupleId}/date-photos/{uuid}.jpg`). 버킷 비공개, presigned URL 만.
- **위치 데이터**:
  - 원본 위치 포인트는 데이트 종료 **30일 후** 삭제(설정값). 지도는 단순화한 경로로 계속 보여 준다.
  - 좌표·사진 URL·토큰·메시지 본문은 로그에 남기지 않는다.
  - 내려주는 이미지는 EXIF 를 제거한 썸네일·표시용뿐.
- 레이트 리밋: 로그인, 초대 코드 입력, 채팅 전송, 위치 업로드, 사진 등록, 소켓 이벤트.
- 위치정보법: 위치기반서비스사업 신고, 위치정보 이용약관 동의는 서비스 운영 측(앱·웹·운영) 과제. 서버는 동의 시각 저장이 필요해지면 추가한다.

## 5. 데이터 모델 (Prisma)

> 인증·커플·업로드·채팅·기분·알림 모델은 개편 전과 같다(`prisma/schema.prisma`). 아래는 바뀌거나 새로 생긴 부분.

```prisma
enum DateStatus { ACTIVE ENDED }
enum SummaryStatus { PENDING READY FAILED }
enum PhotoLocationSource { EXIF ROUTE NONE }
enum ImageStatus { PENDING READY FAILED }
enum JournalAttachmentKind { DRAWING STICKER }
enum UploadPurpose { DRAWING PHOTO PROFILE COUPLE_PHOTO DATE_PHOTO }

model NotificationPref {
  userId       String  @id
  chat         Boolean @default(true)
  date         Boolean @default(true)
  journal      Boolean @default(true)
  anniversary  Boolean @default(true)
  coupleEvents Boolean @default(true)
}

model DateSession {
  id            String        @id @default(uuid())
  coupleId      String
  startedById   String
  endedById     String?
  status        DateStatus    @default(ACTIVE)
  startedAt     DateTime
  endedAt       DateTime?
  localDate     DateTime      @db.Date        // 시작 시각의 커플 시간대 날짜
  summaryStatus SummaryStatus @default(PENDING)
  distanceM     Int?
  durationSec   Int?
  movingSec     Int?
  route         Json?                         // [[lat, lng], ...] 단순화한 경로
  rawPurgedAt   DateTime?                     // 원본 포인트 삭제 시각
  // 커플당 ACTIVE 1개: 부분 유니크 인덱스(raw SQL)
  @@index([coupleId, localDate])
}

model DateLocation {
  id            String   @id @default(uuid())
  sessionId     String
  userId        String
  clientPointId String   @unique
  lat           Float
  lng           Float
  accuracy      Float
  speed         Float?
  recordedAt    DateTime
  @@index([sessionId, userId, recordedAt])
}

model DateStay {
  id            String   @id @default(uuid())
  sessionId     String
  seq           Int                          // 시간순 번호
  lat           Float
  lng           Float
  arrivedAt     DateTime
  leftAt        DateTime
  durationSec   Int
  placeName     String?
  address       String?
  nameEdited    Boolean  @default(false)     // 사용자가 직접 바꾼 이름
  @@unique([sessionId, seq])
}

model DatePhoto {
  id             String              @id @default(uuid())
  sessionId      String
  coupleId       String
  uploaderId     String
  clientAssetId  String
  originalKey    String
  thumbKey       String?
  displayKey     String?
  imageStatus    ImageStatus         @default(PENDING)
  takenAt        DateTime
  lat            Float?
  lng            Float?
  locationSource PhotoLocationSource
  width          Int?
  height         Int?
  @@unique([uploaderId, clientAssetId])
  @@index([sessionId, takenAt])
}

model JournalEntry {
  id           String   @id @default(uuid())
  coupleId     String
  sessionId    String   @unique
  localDate    DateTime @db.Date             // 데이트 날짜(월 조회용)
  title        String?
  coverPhotoId String?
  photoOrder   String[]                      // 사진 배치(사진 ID 순서)
  version      Int      @default(1)
  @@index([coupleId, localDate])
}

model JournalNote {
  entryId   String
  userId    String
  text      String
  updatedAt DateTime
  @@id([entryId, userId])
}

model JournalAttachment {
  id          String                @id @default(uuid())
  entryId     String
  createdById String
  kind        JournalAttachmentKind
  imageKey    String?
  sticker     String?
  x           Float
  y           Float
  rotation    Float   @default(0)
  scale       Float   @default(1)
  z           Int     @default(0)
}
```

- 제거: `Drawing`, `Pet`, `PetDailyAction`, `XpEvent`, `RoomItem`, `CoupleRoomItem`, `Topic`, `CoupleTopic`, `TopicEntry`, `CanvasSession`, `CanvasStroke`, `Couple.streak/lastStreakDate`, `User.topicAlarmTime`, `Message.drawingId`.

## 6. REST API

공통
- 기본 경로 `/v1`. 인증은 `Authorization: Bearer <accessToken>`.
- 에러 형식: `{ "error": { "code": "...", "message": "...", "details": {...} } }`.
- 목록은 커서 페이지네이션: `?cursor=&limit=20` → `{ items, nextCursor }`.
- 시간은 ISO 8601(UTC), 날짜(local date)는 `YYYY-MM-DD`, 월은 `YYYY-MM`.

### Auth / Me (개편 전과 같음)
| Method | Path | 설명 |
|---|---|---|
| POST | `/auth/login` | 소셜 로그인 |
| POST | `/auth/refresh` | 토큰 회전 |
| POST | `/auth/logout` | 현재 기기 로그아웃 |
| GET/PATCH | `/me` | 프로필 (`name`, `profileImageKey`, `timezone`) |
| DELETE | `/me` | 탈퇴 |
| PUT | `/me/devices/current` | 푸시 토큰 등 갱신 |
| GET/PATCH | `/me/notification-prefs` | `chat`, `date`, `journal`, `anniversary`, `coupleEvents` |

### Couple
| Method | Path | 설명 |
|---|---|---|
| POST | `/couple/invite-codes` | 코드 생성 |
| GET | `/couple/invite-codes/current` | 내 활성 코드 |
| POST | `/couple/join` | 연결 |
| GET | `/couple` | 커플 정보: 상대(애칭 반영), startedAt, D+N, 다음 기념일, 사진 |
| PATCH | `/couple` | `startedAt`, `photoKey` |
| PATCH | `/couple/me` | `nicknameForPartner` |
| DELETE | `/couple` | 연결 해제 |

### Home
| Method | Path | 설명 |
|---|---|---|
| GET | `/home` | 날짜, 이름들, D+N, 다음 기념일, 우리 사진, 오늘 기분(나/상대), 진행 중 데이트, 이번 달 데이트 수, 최근 데이트 3개, 최근 채팅 |

### Uploads
| Method | Path | 설명 |
|---|---|---|
| POST | `/uploads/presign` | `{ purpose, contentType }` → `{ key, uploadUrl, expiresAt }` |

### Dates
| Method | Path | 설명 |
|---|---|---|
| POST | `/dates` | 데이트 시작(진행 중이면 그 데이트 반환). 새로 만들면 201, 기존이면 200 |
| GET | `/dates/active` | `{ date }` (진행 중 데이트, 없으면 `null`) |
| POST | `/dates/:id/end` | 종료 |
| GET | `/dates?month=&cursor=&limit=` | 목록 |
| GET | `/dates/:id` | 상세(요약·경로·머문 곳·사진·타임라인) |
| DELETE | `/dates/:id` | 삭제 |
| POST | `/dates/:id/locations` | `{ points: [...] }` → `{ accepted, duplicated, rejected }` |
| PATCH | `/dates/:id/stays/:stayId` | `{ placeName }` |
| POST | `/dates/:id/photos` | 사진 등록 |
| DELETE | `/dates/:id/photos/:photoId` | 사진 삭제(올린 사람만) |

### Journal
| Method | Path | 설명 |
|---|---|---|
| GET | `/journal?month=YYYY-MM` | 월간 수첩(요약 + 페이지 목록) |
| GET | `/journal/stickers` | 스티커 코드 목록 |
| GET | `/journal/:dateId` | 페이지 상세 |
| PATCH | `/journal/:dateId` | `{ version, title?, coverPhotoId?, photoOrder? }` |
| PUT | `/journal/:dateId/note` | `{ text }` 내 한마디 |
| DELETE | `/journal/:dateId/note` | 내 한마디 지우기 |
| POST | `/journal/:dateId/attachments` | 손그림·스티커 추가 |
| PATCH | `/journal/:dateId/attachments/:attachmentId` | 배치 변경 |
| DELETE | `/journal/:dateId/attachments/:attachmentId` | 삭제 |

### Chat / Mood / Notifications / Widgets
| Method | Path | 설명 |
|---|---|---|
| GET | `/chat/messages` | 과거 메시지 |
| POST | `/chat/messages` | `{ clientMessageId, type, text?, photoKey?, sticker? }` |
| POST | `/chat/read` | 읽음 |
| PUT | `/moods/today` | 오늘 기분 |
| GET | `/notifications` | 알림 목록 |
| POST | `/notifications/read` | 읽음 |
| GET | `/widgets/snapshot` | §4.13 |

## 7. 실시간 (Socket.IO)

- 네임스페이스 `/rt`. 연결 시 `auth.token` 으로 access token 검증.
- 연결되면 `user:{userId}`, `couple:{coupleId}` 방에 자동 입장. Redis adapter 로 다중 인스턴스 지원.
- 클라이언트 → 서버 이벤트는 ack 콜백 `{ ok, error? }`.

| 방향 | 이벤트 | payload | 비고 |
|---|---|---|---|
| S→C | `couple:connected` / `couple:updated` / `couple:disconnected` | | |
| S→C | `presence:update` | `{ userId, online }` | |
| S→C | `mood:updated` | `{ userId, mood }` | |
| S→C | `date:started` | 데이트 요약 | 상대에게 |
| S→C | `date:ended` | 데이트 요약 | 둘 다 |
| S→C | `date:summary_ready` | `{ dateId }` | 둘 다 |
| S→C | `date:photos_added` | `{ dateId, photoIds }` | 상대에게 |
| S→C | `date:deleted` | `{ dateId }` | 상대에게 |
| S→C | `journal:updated` | `{ dateId, userId, part }` | 상대에게. part: `page`, `note`, `attachments` |
| C→S | `chat:send` / `chat:read` / `chat:typing` | | 개편 전과 같음 |
| S→C | `chat:message` / `chat:read` | | |

## 8. 예약 작업 (BullMQ)

| 작업 | 시점 | 내용 |
|---|---|---|
| 데이트 요약 | 데이트 종료 직후 | 거리·경로·머문 곳·장소 이름 계산, 알림 |
| 사진 이미지 | 사진 등록 직후 | 썸네일·표시용 이미지 생성(EXIF 제거) |
| 오래된 데이트 자동 종료 | 10분마다 | 최대 진행 시간 넘긴 ACTIVE 데이트 종료 |
| 원본 위치 정리 | 매일 | 종료 30일 지난 데이트의 원본 포인트 삭제 |
| 기념일 알림 | 기념일 당일 09:00(커플 시간대) | `ANNIVERSARY` |
| 해제 커플 정리 | 매일 | `purgeAfter` 지난 커플 데이터와 파일 삭제 |
| 초대 코드 정리 | 매시간 | 만료 코드 삭제 |
| 고아 업로드 정리 | 매일 | 리소스에 연결 안 된 업로드 파일 삭제 |
| 알림 정리 | 매일 | 90일 지난 알림 삭제 |

- 작업은 **멱등**해야 한다(재시도·중복 실행 안전).

## 9. 환경 변수

```
NODE_ENV, PORT, LOG_LEVEL
DATABASE_URL, REDIS_URL
JWT_ACCESS_SECRET, JWT_ACCESS_TTL=15m
JWT_REFRESH_SECRET, JWT_REFRESH_TTL=30d
KAKAO_APP_ID
KAKAO_REST_API_KEY            # 역지오코딩(선택, 없으면 장소 이름 없음)
APPLE_BUNDLE_ID, APPLE_TEAM_ID
GOOGLE_CLIENT_IDS
S3_ENDPOINT, S3_REGION, S3_BUCKET, S3_ACCESS_KEY, S3_SECRET_KEY, S3_FORCE_PATH_STYLE
FIREBASE_SERVICE_ACCOUNT_JSON
TRUST_PROXY_HOPS, SWAGGER_ENABLED, JOBS_ENABLED
```

## 10. 개발 단계 (마일스톤)

M0~M8(개편 전)은 완료. 개편 작업은 아래 순서로 진행하고 각 단계는 **e2e 테스트가 통과해야 완료**.

- **M9 정리**: 빠지는 기능 제거, 알림 종류·설정 정리, 채팅 `DRAWING` 을 이미지 키 방식으로.
- **M10 데이트 세션 & 경로**: 시작·종료·자동 종료, 위치 배치 업로드(멱등).
- **M11 요약 & 머문 곳**: 거리·경로 단순화, 머문 곳 감지, 역지오코딩 어댑터.
- **M12 데이트 사진**: 사진 등록, 위치 추정, 썸네일·EXIF 제거.
- **M13 조회**: 데이트 상세(지도·타임라인), 월별 목록, 삭제.
- **M14 수첩**: 월간 수첩, 페이지 편집(낙관적 잠금), 한마디, 손그림·스티커.
- **M15 알림 & 홈 & 위젯**: 데이트·수첩 이벤트와 푸시, `/home`, `/widgets/snapshot`.
- **M16 운영 준비**: 위치 데이터 보관 정책, 정리 작업, 위치 업로드 부하 테스트.

## 11. 정해지지 않은 것 (기본값으로 진행, 기획 확정 시 교체)

- 위젯에 보여 줄 내용(기본: §4.13).
- 기분 기능 유지 여부(기본: 유지).
- 대표 트랙 고르는 방법(기본: 포인트가 많은 쪽).
- 머문 곳 반경·최소 시간, 원본 위치 보관 기간(기본: 100m, 10분, 30일).
- 스티커 목록(기본: `src/config/journal.ts`).
- 위치정보 이용 동의 기록을 서버에 남길지.
