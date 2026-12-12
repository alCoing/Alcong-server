# 배포 가이드

## 구성

| 구성 요소            | 용도                                                          | 비고                                   |
| -------------------- | ------------------------------------------------------------- | -------------------------------------- |
| API 서버 (이 저장소) | REST `/v1`, Socket.IO `/rt`, BullMQ 작업                      | 상태 없음, 여러 인스턴스 가능          |
| PostgreSQL 16        | 주 데이터                                                     |                                        |
| Redis 7              | Socket.IO adapter, BullMQ, presence, 레이트 리밋, 1회 발송 키 | 영속성(AOF) 권장                       |
| S3 호환 스토리지     | 그림·사진                                                     | **비공개 버킷**, presigned URL 만 사용 |
| FCM                  | 푸시                                                          | 서비스 계정 JSON                       |

## 이미지 빌드

```bash
docker build --target runtime -t alcong-server:<버전> .
```

- `runtime`: 운영 의존성만 포함, `node` 사용자로 실행, `tini` 로 신호 처리.
- `build`: prisma CLI 포함. 마이그레이션·시드 실행에 사용.

## 배포 순서

1. 마이그레이션 (배포마다, 서버 시작 전 한 번)
   ```bash
   docker build --target build -t alcong-server:<버전>-build .
   docker run --rm --env-file prod.env alcong-server:<버전>-build pnpm prisma migrate deploy
   ```
2. 시드 (최초 1회, 주제 풀·방 아이템 카탈로그. 다시 실행해도 안전)
   ```bash
   docker run --rm --env-file prod.env alcong-server:<버전>-build pnpm prisma db seed
   ```
3. 서버 실행
   ```bash
   docker run -d --env-file prod.env -p 3000:3000 alcong-server:<버전>
   ```
4. 헬스 체크: `GET /v1/health` → `{ status, db, redis }`, 이상 시 503. 로드밸런서 헬스 체크로 사용.

## 환경 변수 (운영)

`.env.example` 참고. 운영에서 꼭 확인할 값:

| 변수                                                 | 운영 값                                                                         |
| ---------------------------------------------------- | ------------------------------------------------------------------------------- |
| `NODE_ENV`                                           | `production` (JWT 비밀 값 32자 이상·예시 값 금지·access/refresh 서로 다름 검사) |
| `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`            | 무작위 32자 이상, 서로 다르게                                                   |
| `LOG_LEVEL`                                          | `info`                                                                          |
| `SWAGGER_ENABLED`                                    | `false` 권장                                                                    |
| `TRUST_PROXY_HOPS`                                   | 앞단 로드밸런서 수 (예: 1). 레이트 리밋 IP 판정                                 |
| `JOBS_ENABLED`                                       | `true` (여러 인스턴스여도 BullMQ 가 작업을 한 번만 실행)                        |
| `S3_*`                                               | 실제 버킷, `S3_FORCE_PATH_STYLE=false`(AWS)                                     |
| `FIREBASE_SERVICE_ACCOUNT_JSON`                      | 비우면 푸시가 로그로만 남음                                                     |
| `KAKAO_REST_API_KEY`, `APPLE_*`, `GOOGLE_CLIENT_IDS` | 소셜 로그인 검증                                                                |

비밀 값은 저장소에 커밋하지 않고 시크릿 매니저로 주입한다.

## Railway

운영 중: `https://api-production-d51aaef4.up.railway.app` (리전 Southeast Asia, 무료 플랜). 소켓은 같은 주소의 `/rt` 네임스페이스.

1. 프로젝트에 서비스 3개: `api`(이 저장소), PostgreSQL, Redis. 파일은 Railway Bucket(S3 호환, `sin`).
   - 무료 플랜은 리전 1개만 허용: 모든 서비스를 `southeast-asia` 하나로 맞춘다(`railway scale -s <서비스> southeast-asia=1 iad=0`).
2. `api` 변수
   - `DATABASE_URL=${{Postgres.DATABASE_URL}}`, `REDIS_URL=${{Redis.REDIS_URL}}` (내부 네트워크, DB 는 외부에 공개하지 않음)
   - `NODE_ENV=production`, `TRUST_PROXY_HOPS=1`, `SWAGGER_ENABLED=false`, `JOBS_ENABLED=true`, `JWT_ACCESS_SECRET`, `JWT_REFRESH_SECRET`
   - `S3_ENDPOINT`, `S3_REGION=auto`, `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`, `S3_FORCE_PATH_STYLE=false` (`railway bucket credentials` 값, virtual-host 방식)
3. 서비스 설정: 배포 전 명령 `npm run deploy:prepare`(마이그레이션 + 카탈로그 시드), 헬스 체크 `/v1/health`.
   - `railway up` 으로 올릴 때는 `railway.json` 의 deploy 설정이 적용되지 않아 서비스 설정에 직접 넣었다(대시보드 Settings 또는 `serviceInstanceUpdate` API).
4. 배포: `main` 에 머지되면 CI 통과 후 GitHub Actions(`.github/workflows/deploy.yml`)가 `railway up --service api --ci` 로 배포하고 헬스 체크한다. 저장소 시크릿 `RAILWAY_TOKEN` = Railway 프로젝트 토큰(Project Settings → Tokens, production 환경). 수동 배포는 Actions 의 Deploy 를 직접 실행하거나 로컬에서 `railway up -s api`. 도메인은 `railway domain -s api`.

- Railway 내부 네트워크는 IPv6 라 Redis 연결은 `family: 0`(IPv4·IPv6 모두)으로 연다.
- 배포 전 명령은 셸 없이 실행되므로 `&&` 는 npm 스크립트 안에 둔다.
- 무료 플랜은 트래픽이 없으면 서비스가 잠들 수 있어 예약 작업이 늦어질 수 있다. 운영 규모에서는 유료 플랜이나 상시 서버를 쓴다.

## 확장

- **Socket.IO**: 클라이언트가 `transports: ['websocket']` 만 쓰면 sticky session 이 필요 없다. 롱 폴링을 허용한다면 로드밸런서에 sticky session 을 켠다.
- 인스턴스 간 방 브로드캐스트는 Redis adapter 가 처리한다.
- 로드밸런서 idle timeout 은 Socket.IO ping(기본 25초)보다 길게(60초 이상).
- 소켓 연결당 이벤트 제한은 메모리 기준이라 인스턴스별, HTTP 레이트 리밋은 Redis 기준이라 전체 공유.

## 예약 작업

| 작업                                     | 주기                       |
| ---------------------------------------- | -------------------------- |
| 주제 배정, 주제·마감·기념일 알림         | 1분 tick                   |
| 펫 배고픔 알림                           | 매시 정각                  |
| 만료 초대 코드, presence 정리            | 매시 30분                  |
| 해제 커플 삭제, 고아 업로드, 오래된 알림 | 매일 UTC 19:00 (KST 04:00) |

## 운영 점검

- 로그: JSON(pino), 요청마다 `x-request-id`. 토큰·본문·presigned URL 은 남기지 않는다.
- 롤백: 이미지만 이전 버전으로. 마이그레이션은 추가형으로만 작성해 이전 코드와 호환되게 한다.
- 부하 테스트: [`LOAD_TEST.md`](LOAD_TEST.md)
- 보안 점검 기록: [`SECURITY_REVIEW.md`](SECURITY_REVIEW.md)
