# 보안 점검 (M8)

2026-12-10 기준 점검 항목과 결과. ✅ 확인 / 🔧 이번에 수정 / 📝 남은 과제.

## 인증·인가

- ✅ 모든 REST 는 전역 `JwtAuthGuard`, 공개 라우트는 `@Public()`(로그인, 토큰 갱신, health)만.
- ✅ 소켓은 handshake `auth.token` 검증 실패 시 연결 거부.
- ✅ refresh token 회전, 재사용 감지 시 전체 세션 폐기.
- ✅ 커플 리소스는 `CoupleMemberGuard`(REST) / 이벤트마다 활성 커플 확인(소켓). 다른 커플 리소스는 404(존재 여부 숨김) — e2e 로 검증.
- ✅ 오늘의 주제 동시 공개: 공개 전 상대 그림이 `/topics/today`, `/home`, `/widgets/snapshot`, 기록, 그림 API, 펫 방, 소켓, 푸시, 채팅 그림 공유 어디에도 없음 — e2e 로 검증.
- 🔧 운영(`NODE_ENV=production`)에서 JWT 비밀 값 32자 미만·예시 값(`change-me`)·access/refresh 동일 값이면 시작 실패.

## 입력·남용

- ✅ HTTP 는 `ValidationPipe(whitelist, forbidNonWhitelisted)`, 소켓 payload 도 같은 규칙.
- ✅ 업로드 키는 발급자·용도·커플 검증 후에만 사용(`INVALID_UPLOAD_KEY`).
- ✅ 레이트 리밋: 로그인·토큰 갱신(IP), 채팅 전송(사용자), 소켓 연결당 이벤트, 같이 그리기 points/cursor. 초대 코드는 5회 실패 잠금.
- ✅ 캔버스 좌표 수·스트로크 크기 제한, 채팅 텍스트 1000자.
- 📝 Express body 기본 한도(100kb), Socket.IO `maxHttpBufferSize` 기본 1MB 유지. 앱 요구가 생기면 조정.

## 데이터·파일

- ✅ 버킷 비공개, 키는 추측 불가능한 UUID 경로, presigned URL 짧은 만료(PUT 10분, GET 15분).
- ✅ 앱 잠금 PIN 은 서버에 저장하지 않음(관련 필드 없음).
- ✅ 탈퇴 시 개인 파일 즉시 삭제, 커플 데이터는 해제 30일 후 정리 작업이 파일과 함께 삭제.
- ✅ 생년월일 수집 안 함.

## 로그

- ✅ 요청 로그는 경로만(쿼리스트링 제외), `authorization`·`cookie` 가림, body 미기록.
- 🔧 Prisma 오류 메시지는 호출 인자(메시지 본문, 키 등)를 포함할 수 있어(`errorFormat: 'minimal'` 에서도 확인) 로그에는 종류·코드·모델만 남기도록 `describeError` 도입(전역 필터, 소켓 ack, 예약 작업, 알림).
- ✅ 푸시 실패 로그는 오류 코드만, 토큰 미기록.

## 응답·노출

- 🔧 `X-Powered-By` 헤더 제거.
- 🔧 `SWAGGER_ENABLED` 로 운영에서 `/docs` 끌 수 있게 함.
- ✅ 에러 응답은 `{ error: { code, message, details } }`, 500 은 내부 메시지 미노출.
- 📝 소켓 CORS 는 `origin: true`(모바일 앱 대상, 토큰 인증이 실제 보호 수단). 웹 클라이언트가 생기면 허용 출처를 제한.

## 의존성

- 📝 배포 파이프라인에서 `pnpm audit --prod` 정기 실행 권장.
