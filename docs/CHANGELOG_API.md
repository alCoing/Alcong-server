# API 변경 기록

앱 팀이 바로 붙일 수 있도록 변경된 REST API·소켓 이벤트를 한 줄씩 남긴다. 최신이 위.

## M0 기반

- `GET /v1/health` 추가: `{ status, db, redis }`, 이상 시 503.
- 모든 에러 응답 형식: `{ error: { code, message, details } }`.
- Swagger UI: `/docs`.
