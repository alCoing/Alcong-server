# 결정 기록 (DECISIONS)

명세가 모호하거나 빠진 부분에 대해 정한 기본값과 이유를 한 줄씩 남긴다.

| 날짜 | 항목 | 결정 | 이유 |
|---|---|---|---|
| 2026-12-09 | 로컬 S3 호환 스토리지 | MinIO 대신 SeaweedFS(`chrislusf/seaweedfs`) 사용 | MinIO 공식 이미지가 Docker Hub/quay 에서 더 이상 받아지지 않음. 앱은 S3 API 만 쓰므로 교체 영향 없음 |
| 2026-12-09 | 로컬 포트 | compose 포트를 `POSTGRES_PORT`, `REDIS_PORT` 로 바꿀 수 있게 함 | 다른 프로젝트와 포트 충돌 방지 |
| 2026-12-09 | 헬스 체크 경로 | `GET /v1/health` (DB·Redis ping, 실패 시 503) | 전역 prefix `/v1` 을 예외 없이 적용 |
