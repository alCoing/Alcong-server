# API 변경 기록

앱 팀이 바로 붙일 수 있도록 변경된 REST API·소켓 이벤트를 한 줄씩 남긴다. 최신이 위.

## M16 운영 준비

- `POST /v1/dates/:id/photos` 에 사용자별 분당 120회 레이트 리밋(`429 TOO_MANY_REQUESTS`).
- 원본 위치 포인트는 데이트 종료 30일 뒤 서버가 지운다. 응답 형식 변화는 없다(경로·머문 곳은 계속 내려감). 그 뒤에 올린 사진은 경로로 위치를 추정하지 못해 `locationSource: NONE` 이 될 수 있다.

## M15 알림 & 홈 & 위젯

- `GET /v1/home` 에 `activeDate`(데이트 응답 또는 null), `monthDateCount`(이번 달 데이트 수, 커플 시간대), `recentDates`(최근 끝난 데이트 최대 3개, 목록 항목 형식) 추가.
- `GET /v1/widgets/snapshot` 에 `activeDate`(`{ id, startedAt }` 또는 null), `latestDate`(`{ id, localDate, coverThumbUrl, placeNames }` 또는 null) 추가.
- 데이트·수첩 알림 정리 (푸시 `data` 값은 모두 문자열, 상대 이름은 받는 사람이 정한 애칭):

  | type                 | 받는 사람 | deeplink                    | data     |
  | -------------------- | --------- | --------------------------- | -------- |
  | `DATE_STARTED`       | 상대      | `alcong://dates/active`     | `dateId` |
  | `DATE_SUMMARY_READY` | 둘 다     | `alcong://dates/{dateId}`   | `dateId` |
  | `JOURNAL_UPDATED`    | 상대      | `alcong://journal/{dateId}` | `dateId` |

- 소켓 이벤트 정리: `date:started`, `date:ended`(데이트 응답), `date:summary_ready` `{ dateId }`, `date:photos_added` `{ dateId, photoIds }`, `date:deleted` `{ dateId }`, `journal:updated` `{ dateId, userId, part }`.

## M14 수첩

- 데이트가 끝나면 수첩 빈 페이지가 생긴다(기존에 끝난 데이트도 마이그레이션으로 생성). 진행 중 데이트의 페이지는 `404 JOURNAL_NOT_FOUND`.
- `GET /v1/journal?month=YYYY-MM` 추가: `{ month, dateCount, totalDistanceM, photoCount, coverThumbUrl, pages[] }`. 페이지 `{ dateId, localDate, title, coverThumbUrl, placeNames, photoCount, noteCount }` 날짜 오름차순.
- `GET /v1/journal/:dateId` 추가: `{ dateId, localDate, title, version, coverPhotoId, photos[], stays[], notes[], attachments[], updatedAt }`. 사진은 배치 순서(배치에 없는 사진은 촬영 시각순으로 뒤에), 대표 사진을 안 정했으면 첫 사진.
- `PATCH /v1/journal/:dateId` 추가: `{ version, title?, coverPhotoId?, photoOrder? }`. `version` 이 다르면 `409 JOURNAL_VERSION_CONFLICT`(`details.currentVersion`). 다른 데이트 사진이면 `400 JOURNAL_INVALID_PHOTO`. 제목을 `""`/`null` 로 보내면 지움.
- `PUT /v1/journal/:dateId/note` `{ text }`(1~500자), `DELETE /v1/journal/:dateId/note` 추가. 상대에게 `JOURNAL_UPDATED` 푸시(딥링크 `alcong://journal/{dateId}`, 같은 사람 한마디는 10분에 한 번).
- `POST /v1/journal/:dateId/attachments` 추가: `{ kind: DRAWING|STICKER, imageKey?, sticker?, x, y, rotation?, scale?, z? }` → 201. 손그림은 presign purpose `DRAWING`. 페이지당 30개 넘으면 `409 JOURNAL_ATTACHMENT_LIMIT`.
- `PATCH /v1/journal/:dateId/attachments/:attachmentId`(배치, 보낸 값만), `DELETE …/attachments/:attachmentId`(204, 둘 중 누구나) 추가.
- `GET /v1/journal/stickers` 추가: `{ items: [{ code, category }] }` (category `MASCOT|LOVE|DECO|PLACE`).
- 소켓 `journal:updated` `{ dateId, userId, part: page|note|attachments }` (상대에게).
- `GET /v1/dates` 목록의 `coverThumbUrl` 이 수첩 대표 사진을 따른다.

## M13 조회

- `GET /v1/dates/:id` 추가: 데이트 응답 + `route`(`[lat, lng]` 배열), `stays`(StayDto[]), `photos`(PhotoDto[], 촬영 시각순), `timeline`(`{ type: STAY|PHOTO, id, at }` 시간순). 요약 전에는 `route`, `stays` 가 빈 배열.
- `GET /v1/dates?month=YYYY-MM&cursor=&limit=` 추가: 최신순(시작 시각) 커서 페이지 `{ items, nextCursor }`. 항목 `{ id, status, localDate, startedAt, endedAt, summaryStatus, distanceM, durationSec, photoCount, coverThumbUrl, placeNames }`. `month` 는 커플 시간대 기준 데이트 날짜의 월, 진행 중 데이트도 포함.
- `DELETE /v1/dates/:id` 추가 (204): 둘 중 누구나. 경로·머문 곳·사진과 파일까지 삭제. 상대에게 소켓 `date:deleted` `{ dateId }`.

## M12 데이트 사진

- 업로드 purpose `DATE_PHOTO` 추가 (JPEG/PNG/WebP. HEIC 은 앱에서 JPEG 로 바꿔 올림).
- `POST /v1/dates/:id/photos` 추가: `{ clientAssetId, key, takenAt, lat?, lng?, width?, height? }` → `PhotoDto` `{ id, dateId, uploaderId, takenAt, lat, lng, locationSource, width, height, imageStatus, thumbUrl, displayUrl }`. 새로 등록 201, 같은 `clientAssetId` 재등록은 기존 사진 200.
- `locationSource`: `EXIF`(보낸 좌표), `ROUTE`(촬영 시각 ±10분 안의 내 경로, 없으면 상대 경로로 추정), `NONE`.
- 촬영 시각이 데이트 시작 30분 전 ~ 종료 30분 후 밖이면 `422 PHOTO_OUT_OF_DATE_RANGE`.
- 썸네일(긴 변 512px)·표시용(1600px) JPEG 를 서버가 만들고 EXIF 를 지운다. 만들기 전에는 `imageStatus: PENDING` 이고 URL 은 `null`, 끝까지 실패하면 `FAILED`. 원본 URL 은 주지 않는다.
- `DELETE /v1/dates/:id/photos/:photoId` 추가 (204, 올린 사람만. 상대는 `403 FORBIDDEN`).
- 소켓 `date:photos_added` `{ dateId, photoIds }` (상대에게).
- 에러 코드 `DATE_PHOTO_NOT_FOUND`(404), `PHOTO_OUT_OF_DATE_RANGE`(422) 추가.

## M11 요약 & 머문 곳

- 데이트 종료 후 서버가 요약을 계산한다. `summaryStatus` 가 `PENDING` → `READY`(또는 재시도 끝에 `FAILED`)로 바뀌고, `distanceM`, `movingSec` 가 채워진다.
- 소켓 `date:summary_ready` `{ dateId }` (둘 다), 푸시 `DATE_SUMMARY_READY` (딥링크 `alcong://dates/{dateId}`, data `dateId`).
- 종료 후 10분 안에 늦게 올라온 포인트가 있으면 약 30초 뒤 요약을 다시 계산한다(알림은 다시 보내지 않음). 이때 머문 곳 `id` 가 바뀔 수 있다.
- `PATCH /v1/dates/:id/stays/:stayId` 추가: `{ placeName }`(1~40자) → 머문 곳(`StayDto`: `id, seq, lat, lng, arrivedAt, leftAt, durationSec, placeName, address, nameEdited`). 직접 바꾼 이름은 다시 계산해도 유지.
- 에러 코드 `DATE_STAY_NOT_FOUND`(404) 추가.
- 경로·머문 곳 조회는 M13 의 `GET /v1/dates/:id` 에서 내려간다.

## M10 데이트 세션 & 경로

- `POST /v1/dates` 추가: 데이트 시작. 새로 만들면 201, 진행 중 데이트가 있으면 그 데이트를 200 으로 돌려줌(상대가 먼저 시작했으면 합류). 응답 `{ id, status, localDate, startedAt, endedAt, startedById, endedById, summaryStatus, distanceM, durationSec, ... }`.
- `GET /v1/dates/active` 추가: `{ date }` (없으면 `{ date: null }`).
- `POST /v1/dates/:id/end` 추가 (200): 둘 다 종료 가능, 이미 끝났으면 그대로 반환. 시작 후 12시간이 지나면 서버가 마지막 위치 시각으로 자동 종료(`endedById: null`).
- `POST /v1/dates/:id/locations` 추가 (200): `{ points: [{ clientPointId(uuid), lat, lng, accuracy, speed?, recordedAt }] }` 1~500개 → `{ accepted, duplicated, rejected }`. 같은 `clientPointId` 는 한 번만 저장. 정확도 100m 초과·데이트 시간 밖 포인트는 `rejected`. 종료 후 10분까지 늦은 업로드 허용, 이후 `409 DATE_NOT_ACTIVE`. 사용자별 분당 60회.
- 소켓 `date:started`, `date:ended` 추가 (payload 는 데이트 응답과 같음). 상대에게 `DATE_STARTED` 푸시.
- 에러 코드 `DATE_NOT_FOUND`(404, 다른 커플 데이트 포함), `DATE_NOT_ACTIVE`(409) 추가.

## M9 개편 정리 (데이트 기록 앱 전환)

- **제거**: `/v1/drawings*`, `/v1/topics*`, `/v1/canvas*`, `/v1/pet*`, `GET /v1/couple/partner-device` 와 관련 소켓 이벤트 `drawing:received`, `topic:*`, `canvas:*`, `pet:updated`, `xp:gained`, `presence:topic_canvas`.
- `presence:update` payload 가 `{ userId, online }` 로 줄었다 (`inCanvas`, `inTopicCanvas` 제거).
- 채팅 `DRAWING` 메시지는 `drawingId` 대신 `photoKey`(업로드 purpose `DRAWING`, PNG)로 보낸다. 응답의 `drawing` 필드는 없어지고 이미지는 `photoUrl`.
- 업로드 purpose `DRAWING_MONO`, `STROKES` 제거.
- `GET /v1/me`·`PATCH /v1/me` 에서 `topicAlarmTime` 제거. 온보딩 상태에서 `NEED_PET` 제거 (`NEED_COUPLE` → `NEED_COUPLE_INFO` → `DONE`).
- `GET /v1/couple` 응답에서 `streak` 제거.
- `GET /v1/home` 응답에서 `streak`, `partnerLatestDrawing`, `pet`, `todayTopic` 제거 (데이트 요약은 M15 에서 추가).
- `GET /v1/widgets/snapshot` 이 `generatedAt`, `dayCount`, `nextAnniversary`, `partner` 만 남김 (데이트 필드는 M15 에서 추가).
- 알림 설정이 `chat`, `date`, `journal`, `anniversary`, `coupleEvents` 로 바뀜. 알림 종류는 `DATE_STARTED`, `DATE_SUMMARY_READY`, `JOURNAL_UPDATED`, `CHAT_MESSAGE`, `ANNIVERSARY`, `COUPLE_CONNECTED`, `COUPLE_DISCONNECTED`, `PARTNER_DELETED`.

## M1 인증

- `POST /v1/auth/login` 추가: `{ provider, token, device }` → `{ accessToken, refreshToken, accessTokenExpiresAt, user, onboardingState }`.
- `POST /v1/auth/refresh` 추가: refresh token 회전. 이미 쓴 토큰 재사용 시 `REFRESH_TOKEN_REUSED` 와 함께 모든 세션 폐기.
- `POST /v1/auth/logout` 추가 (204): 현재 기기 refresh 폐기, 푸시 비활성.
- `GET /v1/me`, `PATCH /v1/me` 추가: 응답에 `onboardingState`, `deviceId` 포함.
- `PUT /v1/me/devices/current` 추가: 푸시 토큰·화면 크기·버전 갱신.
- `GET/PATCH /v1/me/notification-prefs` 추가.
- `DELETE /v1/me` 추가 (204): 즉시 삭제.
- 인증 실패 코드: `UNAUTHORIZED`, `INVALID_SOCIAL_TOKEN`, `SOCIAL_PROVIDER_UNAVAILABLE`, `INVALID_REFRESH_TOKEN`, `REFRESH_TOKEN_REUSED`.

## M2 커플

- 소켓 `/rt` 연결: `auth.token` 에 access token. 실패 시 연결 거부. 자동으로 `user:{userId}`, `couple:{coupleId}` 방 입장.
- `POST /v1/couple/invite-codes` → `{ code, expiresAt }` (기존 코드 무효, 24시간).
- `GET /v1/couple/invite-codes/current` → 활성 코드, 없으면 404.
- `POST /v1/couple/join` `{ code }` → 커플 정보. 실패 시 `details: { failedAttempts, maxAttempts, remainingAttempts }`, 잠금 시 `INVITE_LOCKED` + `retryAfterSeconds`.
- `GET /v1/couple` → `{ id, partner{ id, name, displayName, profileImageKey }, nicknameForPartner, startedAt, dayCount, nextAnniversary{ kind, value, date, daysLeft }, photoKey, streak, timezone }`.
- `PATCH /v1/couple` `{ startedAt?, photoKey? }`, `PATCH /v1/couple/me` `{ nicknameForPartner }`.
- `GET /v1/couple/partner-device` → `{ platform, screenWidth, screenHeight }`.
- `DELETE /v1/couple` (204).
- `GET /v1/me` 응답에 `couple: { id, partnerId, partnerDisplayName, dayCount } | null` 추가.
- 소켓 이벤트: `couple:connected`(코드 만든 사람에게 커플 정보), `couple:updated`(변경 필드), `couple:disconnected`(`{ coupleId, reason: DISCONNECTED | PARTNER_DELETED }`).

## M3 업로드 & 그림

- `POST /v1/uploads/presign` `{ purpose, contentType }` → `{ key, uploadUrl, expiresAt }`. 업로드는 `PUT uploadUrl` (Content-Type 일치).
- `PATCH /v1/me` `profileImageKey` 는 내 PROFILE 키만, `PATCH /v1/couple` `photoKey` 는 이 커플 COUPLE_PHOTO 키만 (`INVALID_UPLOAD_KEY`).
- 사용자 응답에 `profileImageUrl`, 커플 응답에 `partner.profileImageUrl`, `photoUrl` 추가.
- `POST /v1/drawings` `{ kind: FREE|LOCKSCREEN, imageKey, monoKey?, strokesKey?, width, height }` → 그림. LOCKSCREEN 은 `monoKey` 필수.
- `GET /v1/drawings?from=partner|me&kind=FREE|LOCKSCREEN&cursor&limit` → `{ items, nextCursor }`.
- `GET /v1/drawings/:id` → `{ id, kind, authorId, imageUrl, monoUrl, strokesUrl, width, height, createdAt }`.
- `GET /v1/home` 1차: `{ date, me, partner{ displayName }, dayCount, streak, nextAnniversary, couplePhotoUrl, partnerLatestDrawing }`.
- 소켓 `drawing:received` (상대에게, 그림 메타).
- 푸시 data: `{ type, deeplink, ...ids }` (예: `drawingId`). 연결·해제·탈퇴 푸시(`COUPLE_CONNECTED`, `COUPLE_DISCONNECTED`, `PARTNER_DELETED`) 추가.

## 보안 — 카카오 로그인

- `POST /v1/auth/login` (KAKAO): 토큰이 우리 카카오 앱(`KAKAO_APP_ID`)에서 발급된 것인지 확인. 다른 앱의 토큰은 `INVALID_SOCIAL_TOKEN`. `KAKAO_APP_ID` 가 없으면 `SOCIAL_PROVIDER_UNAVAILABLE`.
- 환경 변수 `KAKAO_REST_API_KEY` → `KAKAO_APP_ID` (쓰이지 않던 값 대체).

## 배포

- 개발 서버: `https://api-production-d51aaef4.up.railway.app` (REST `/v1`, 소켓 네임스페이스 `/rt`). Swagger 는 꺼져 있음.

## 디자인 맞춤 — 알림·홈·내 정보

- `GET /v1/notifications`: 채팅 알림(`CHAT_MESSAGE`)도 목록에 남음(상대가 앱 밖일 때 보낸 메시지). 채팅을 읽으면(`chat:read`, `POST /v1/chat/read`) 그 시점까지의 채팅 알림도 읽음 처리.
- `GET /v1/home`: `latestChat { messageId, senderId, type, preview, createdAt, unreadCount }` 추가 (대화 없으면 `null`). 홈 "○○와 채팅" 카드용.
- `GET /v1/me`, `PATCH /v1/me`: `providers: ('KAKAO'|'APPLE'|'GOOGLE')[]` 추가. 설정 "로그인: 카카오 계정" 표시용.

## M8 운영 준비 — 보안 점검·부하 테스트·배포

- API 변경 없음. 응답에서 `X-Powered-By` 헤더 제거.
- 환경 변수 `SWAGGER_ENABLED` 추가(운영 false 권장). 운영에서 약한 JWT 비밀 값이면 서버가 시작되지 않음.
- 배포: `Dockerfile`, `docs/DEPLOYMENT.md`. 부하 테스트: `pnpm load:socket`, `docs/LOAD_TEST.md`. 보안 점검: `docs/SECURITY_REVIEW.md`.

## M8 운영 준비 — 레이트 리밋

- `POST /v1/auth/login`(IP당 분당 20), `POST /v1/auth/refresh`(IP당 분당 30), 채팅 전송(사용자당 분당 30, REST·소켓 `chat:send` 합산) 초과 시 429 `TOO_MANY_REQUESTS`, `Retry-After` 헤더와 `details.retryAfterSeconds`.
- 소켓 연결 하나당 초당 120 이벤트 초과 시 ack `{ ok: false, error: { code: 'TOO_MANY_REQUESTS' } }`.
- 환경 변수 `TRUST_PROXY_HOPS` 추가.

## M8 운영 준비 — 정리 작업

- API 변경 없음. 해제 후 30일 지난 커플 데이터·파일, 24시간 지난 미사용 업로드 키, 90일 지난 앱 내 알림, 만료 초대 코드가 자동 삭제됨.
- 비정상 종료로 남은 "접속 중" 상태가 매시 정리되며 이때 `presence:update` 가 올 수 있음.

## M7 알림 & 위젯 — 위젯

- `GET /v1/widgets/snapshot` 추가: `{ generatedAt, dayCount, nextAnniversary, partner{ id, displayName }, partnerDrawing{ id, imageUrl, createdAt }?, partnerLockscreen{ id, imageUrl, monoUrl, createdAt }?, todayTopic{ title, status, mySubmitted, partnerSubmitted, deadlineAt, partnerDrawingUrl }, pet{ name, species, stage, hunger, affection } }`. `Cache-Control: private, max-age=60`.
- `todayTopic.partnerDrawingUrl` 은 둘 다 제출(또는 마감 후 공개)한 뒤에만 값이 있음.

## M7 알림 & 위젯 — 알림 목록

- `GET /v1/notifications?cursor=&limit=` 추가: `{ items[{ id, type, title, body, deeplink, read, createdAt }], nextCursor, unreadCount }`(최신순). 커플 없어도 가능.
- `POST /v1/notifications/read` 추가: `{ ids? }`(없으면 전체) → `{ unreadCount }`.
- 채팅·그리는 중 알림은 목록에 남지 않음(푸시만). 설정 토글은 푸시에만 적용.

## M6 실시간 — 같이 그리기

- `POST /v1/canvas/session` 추가: 진행 중 세션 가져오기/만들기 → `{ id, createdAt, strokes }`.
- `POST /v1/canvas/session/send` 추가: `{ imageKey, strokesKey?, width?, height? }` → FREE 그림(상대 `drawing:received`·푸시, 경험치 +10), 세션 종료.
- 스트로크 형식: `{ id, authorId, color, width, points: [[x, y, t], ...] }`.
- 소켓 C→S `canvas:join`(ack `{ ok, sessionId }`) → S→C `canvas:snapshot { sessionId, strokes }`. `canvas:leave`.
- 소켓 C→S `canvas:points { strokeId, points, color, width }` → 상대에게 S→C `canvas:points`(+`userId`), 저장 안 함, 초당 60.
- 소켓 C→S `canvas:stroke_end { strokeId, points, color, width }` → 저장 후 S→C `canvas:stroke_end`(스트로크 형식). 같은 `strokeId` 재전송은 무시.
- 소켓 C→S `canvas:undo { strokeId }`(내 것만, 아니면 `STROKE_NOT_FOUND`) → S→C `canvas:undo { strokeId, userId }`.
- 소켓 C→S `canvas:clear` → S→C `canvas:clear { userId }`.
- 소켓 C→S `canvas:cursor { x, y }` → 상대에게 S→C `canvas:cursor { userId, x, y }`, 초당 30.
- 소켓 S→C `canvas:ended { sessionId, drawingId }`: 보내기 후, 캔버스 방에서 자동 퇴장.
- `presence:update` 의 `inCanvas` 가 캔버스 입장/퇴장을 반영.
- 에러 코드 `CANVAS_SESSION_NOT_FOUND`(404), `CANVAS_NOT_JOINED`(409), `STROKE_NOT_FOUND`(404) 추가.

## M6 실시간 — 채팅

- `POST /v1/chat/messages` 추가: `{ clientMessageId, type, text?, photoKey?, drawingId?, sticker? }` → 메시지. 같은 `clientMessageId` 는 기존 메시지 반환.
- `GET /v1/chat/messages?cursor=&limit=` 추가: `{ items(최신→과거), nextCursor, myLastReadMessageId, partnerLastReadMessageId }`.
- `POST /v1/chat/read` 추가: `{ lastReadMessageId }` → `{ lastReadMessageId }`(앞으로만 이동).
- 메시지 형식: `{ id, clientMessageId, senderId, type, text, photoUrl, drawing, sticker, createdAt }`. 스티커 `LOVE_YOU|MISS_YOU|HUG|ATE_YET|GOOD_NIGHT|SORRY|HOORAY|POKE`.
- 소켓 C→S `chat:send`(ack `{ ok, message }`), S→C `chat:message`(둘 다에게).
- 소켓 C→S `chat:read`(ack `{ ok, lastReadMessageId }`), S→C `chat:read { userId, lastReadMessageId }`.
- 소켓 C→S `chat:typing`, S→C `chat:typing { userId }`(상대에게만).
- 푸시 `CHAT_MESSAGE`: 상대가 앱 밖일 때, 제목 = 받는 사람이 정한 애칭.
- 에러 코드 `MESSAGE_NOT_FOUND`(404) 추가.

## M6 실시간 — presence·기분

- `PUT /v1/moods/today` 추가: `{ mood }`(`GOOD|FLUTTER|CALM|TIRED|SAD|ANGRY`) → `{ date, mood, updatedAt }`. 같은 날 다시 보내면 수정.
- `GET /v1/home` 에 `moods: { me, partner }` 추가(오늘 설정 안 했으면 `null`).
- 소켓 S→C `mood:updated`: `{ userId, mood, date }`, 상대와 내 다른 기기에.
- 소켓 S→C `presence:update`: `{ userId, online, inCanvas, inTopicCanvas }`. 접속 직후 상대 상태 1회 + 상대 상태가 바뀔 때마다.
- 소켓 C→S `presence:topic_canvas`: `{ inCanvas: boolean }` → ack `{ ok }`. 상대가 앱 밖이면 `PARTNER_DRAWING` 푸시(10분에 한 번).
- 모든 C→S 이벤트 ack 실패 형식: `{ ok: false, error: { code, message, details } }`.

## M5 오늘의 주제

- `GET /v1/topics/today` → `{ id, localDate, title, type, deadlineAt, remainingSeconds, status, myEntry, partner{ submitted, submittedAt }, partnerDrawing }`. `partnerDrawing` 은 둘 다 제출한 뒤에만.
- `status`: `NOT_STARTED | MINE_ONLY | PARTNER_ONLY | BOTH | EXPIRED_ONE | EXPIRED_NONE`.
- `POST /v1/topics/today/entries` `{ drawing: { imageKey, strokesKey?, width?, height? } }` → 오늘의 주제. 재제출 409 `TOPIC_ALREADY_SUBMITTED`, 마감 후 410 `TOPIC_CLOSED`.
- `GET /v1/topics/week` → `{ days[{ date, status: BOTH|ONE|NONE, isToday }] }` (월~일).
- `GET /v1/topics/history?month=YYYY-MM` → `{ days[{ date, status, topicTitle }] }`.
- `GET /v1/topics/history/:localDate` → `{ id, localDate, title, type, status, entries[{ userId, submitted, submittedAt, drawing }] }` (나, 상대 순).
- `GET /v1/home` 에 `todayTopic{ title, status, deadlineAt, remainingSeconds, mySubmitted, partnerSubmitted }` 추가. `streak` 은 끊기면 0.
- `GET /v1/pet/room` 의 `frames.drawings` 에 최근 둘 다 완료한 주제(`{ localDate, topicTitle, imageUrls }`).
- 소켓: `topic:partner_submitted`(`{ submittedAt }`만), `topic:revealed`(`{ coupleTopicId, localDate, drawings }`).
- 푸시: `TOPIC_ARRIVED`(사용자 알림 시각), `TOPIC_PARTNER_SUBMITTED`, `TOPIC_DEADLINE_SOON`(마감 2시간 전 미제출자), `TOPIC_REVEALED`, `ANNIVERSARY`(09:00), `PET_HUNGRY`(배고픔 70%, 하루 1회).

## M4 펫 & 경험치

- `GET /v1/pet` → `{ id, species, stage, name, level, exp, expPerLevel, hunger, affection, hatchedAt, today{ feeds, feedLimit, pets, petLimit, xpEarned, xpCap, chatXpCount, chatXpLimit }, nextStage }`.
- `POST /v1/pet/hatch` (이미 부화 409 `PET_ALREADY_HATCHED`, 사귄 날짜 없으면 400 `COUPLE_INFO_REQUIRED`).
- `PATCH /v1/pet` `{ name }` (최대 8자, 알이면 400 `PET_NOT_HATCHED`).
- `POST /v1/pet/feed`, `POST /v1/pet/pet` → 펫 상태. 하루 제한 초과 429 `DAILY_LIMIT_REACHED`.
- `GET /v1/pet/room` → `{ items[{ id, name, unlockLevel, unlocked, placed }], frames{ count, drawings } }`.
- `PATCH /v1/pet/room/items/:itemId` `{ placed }` (잠김 403 `ROOM_ITEM_LOCKED`, 없음 404).
- `GET /v1/pet/xp-rules` → `{ dailyCap, rules[{ kind, label, amount, limit }] }`.
- `GET /v1/home` 에 `pet` 추가. 온보딩 `DONE` 은 부화 + 이름 후.
- 소켓: `pet:updated`(펫 상태, 둘 다), `xp:gained`(`{ kind, amount, todayTotal }`).

## M0 기반

- `GET /v1/health` 추가: `{ status, db, redis }`, 이상 시 503.
- 모든 에러 응답 형식: `{ error: { code, message, details } }`.
- Swagger UI: `/docs`.
