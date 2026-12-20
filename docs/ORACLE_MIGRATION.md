# Railway → Oracle Cloud 이전 가이드

Railway 가 불안정해서 백엔드를 Oracle Cloud Always Free 서버로 옮긴다. 이 문서는 이전 작업자가 처음부터 끝까지 따라 할 수 있게 정리한 것이다. 기본 배포 구조는 [DEPLOYMENT.md](./DEPLOYMENT.md) 를 먼저 읽는다.

## 1. 현재 구성 (Railway)

| 구성 요소    | 내용                                                                 |
| ------------ | -------------------------------------------------------------------- |
| api          | NestJS. 저장소의 `Dockerfile` 로 빌드, 포트 `PORT`(기본 3000)        |
| DB           | PostgreSQL 16                                                        |
| 캐시·큐      | Redis 7 (Socket.IO adapter, BullMQ)                                  |
| 파일         | S3 호환 비공개 버킷. 클라이언트에는 presigned URL 만 준다            |
| 배포 전 작업 | `npm run deploy:prepare` (= `prisma migrate deploy`)                 |
| 헬스체크     | `GET /v1/health` → `{"status":"ok","db":"up","redis":"up"}`          |
| 실시간       | Socket.IO, 네임스페이스 `/rt`. 프록시가 WebSocket 을 통과시켜야 한다 |
| 자동 배포    | main 에 머지 + CI 통과 시 Railway 가 자동 배포                       |

## 2. 목표 구성 (Oracle)

```
인터넷 ──443──> Caddy (HTTPS, WebSocket) ──> api:3000
                                              ├── postgres:5432 (내부 전용)
                                              ├── redis:6379   (내부 전용)
                                              └── Oracle Object Storage (S3 호환)
```

- VM 한 대에서 `docker compose` 로 `caddy`, `api`, `postgres`, `redis` 를 띄운다.
- Postgres, Redis 는 **외부 포트를 열지 않는다.** compose 내부 네트워크에서만 접근한다.

## 3. 작업 순서

### 3.1 서버 만들기

1. Oracle Cloud 에서 Always Free 인스턴스를 만든다.
   - Shape: Ampere A1 (ARM). 2 OCPU / 12GB 정도면 충분하다 (무료 한도 4 OCPU / 24GB).
   - 이미지: Ubuntu 22.04 이상.
   - 리전: 춘천 또는 서울.
2. 네트워크를 연다.
   - OCI 보안 목록(Security List)에서 TCP 80, 443 을 허용한다.
   - 서버 안 iptables 에서도 80, 443 을 허용한다. Ubuntu 이미지는 기본으로 막혀 있다.
   - SSH(22)는 키 인증만 허용하고 비밀번호 로그인은 끈다.
3. Docker 와 Docker Compose 플러그인을 설치한다.

### 3.2 compose 구성

- ARM 서버이므로 이미지는 서버에서 직접 빌드한다 (`docker compose build`).
- 모든 서비스에 `restart: unless-stopped` 를 준다.
- Postgres, Redis 데이터는 named volume 에 둔다.
- api 가 뜨기 전에 `npm run deploy:prepare` 가 한 번 실행되게 한다. 방법은 둘 중 하나다.
  - 같은 이미지로 one-shot `migrate` 서비스를 만들고, api 가 `depends_on: condition: service_completed_successfully` 로 기다린다.
  - entrypoint 에서 `deploy:prepare` 후 서버를 시작한다.
- `.env` 는 서버에만 두고 커밋하지 않는다.

### 3.3 HTTPS (Caddy)

- Caddy 리버스 프록시를 쓰면 Let's Encrypt 인증서가 자동 발급되고 WebSocket 도 그대로 통과한다.
- 도메인이 없으면 `<IP를 대시로>.sslip.io` (예: `1-2-3-4.sslip.io`)를 쓴다.
- 프록시가 Caddy 하나이므로 `TRUST_PROXY_HOPS=1` 로 둔다.

```
api.example.sslip.io {
  reverse_proxy api:3000
}
```

### 3.4 파일 저장소 (Oracle Object Storage)

1. 비공개 버킷을 만든다 (무료 20GB).
2. 사용자 설정에서 "Customer Secret Key" 를 발급한다. 이것이 S3 Access Key / Secret Key 다.
3. 환경 변수:
   - `S3_ENDPOINT=https://<namespace>.compat.objectstorage.<region>.oraclecloud.com`
   - `S3_REGION=<region>` (예: `ap-chuncheon-1`)
   - `S3_FORCE_PATH_STYLE=true`
   - `S3_BUCKET`, `S3_ACCESS_KEY`, `S3_SECRET_KEY`
4. 앱이 presigned URL 로 직접 업로드하므로 버킷에 CORS 가 필요한지 확인한다. 네이티브 앱만 쓰면 보통 필요 없다.

### 3.5 환경 변수

전체 목록은 `.env.example` 과 `src/config/env.ts` 에 있다. **비밀 값은 담당자에게 안전한 방법으로 따로 받는다. 채팅, 이슈, 커밋에 절대 올리지 않는다.**

| 구분               | 변수                                                                                                                                                    |
| ------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 그대로 옮김        | `NODE_ENV=production` `LOG_LEVEL=info` `SWAGGER_ENABLED=false` `JOBS_ENABLED=true` `KAKAO_APP_ID` `APPLE_BUNDLE_ID` `APPLE_TEAM_ID` `GOOGLE_CLIENT_IDS` |
| 그대로 옮김 (비밀) | `JWT_ACCESS_SECRET` `JWT_REFRESH_SECRET` `FIREBASE_SERVICE_ACCOUNT_JSON`                                                                                |
| 새로 정함          | `DATABASE_URL` `REDIS_URL` `S3_*` `TRUST_PROXY_HOPS=1`                                                                                                  |

- JWT 시크릿 두 개를 그대로 옮기면 기존 로그인이 유지된다.

### 3.6 데이터 이전

- 현재 운영 DB 는 테스트 데이터뿐이라 새 DB 로 시작해도 된다.
- 유지해야 하면 전환하는 날 Railway 에서 `pg_dump -Fc` 로 백업하고 새 Postgres 에 `pg_restore` 한다. 이후 `deploy:prepare` 를 다시 실행해도 안전하다 (마이그레이션은 멱등).
- 기존 버킷 파일까지 옮기려면 `aws s3 sync` 로 복사한다.

### 3.7 자동 배포 (GitHub Actions)

- main CI 가 통과하면 서버에 SSH 로 접속해 아래를 실행하는 워크플로를 만든다.

```bash
cd ~/Alcong-server && git pull --ff-only && docker compose up -d --build
```

- SSH 개인 키, 호스트, 사용자는 GitHub Secrets 에 넣는다. 배포 전용 키를 새로 만든다.
- 배포 후 `/v1/health` 를 호출해 실패하면 워크플로를 실패 처리한다.

### 3.8 백업

- cron 으로 하루 1번 `pg_dump` 를 떠서 7일치를 보관한다.
- 가능하면 백업 파일을 Object Storage 에도 올린다.

## 4. 완료 확인

- [ ] `https://<새 주소>/v1/health` 가 200 이고 db, redis 가 모두 up
- [ ] `/docs` 가 404 (운영에서는 Swagger 끔)
- [ ] 소셜 로그인 성공
- [ ] 그림 업로드: presign → 업로드 → 조회
- [ ] 채팅 소켓 연결, 메시지 송수신
- [ ] 푸시 수신 (Android, iOS)
- [ ] 서버 재부팅 후 모든 서비스가 자동으로 다시 뜸
- [ ] 외부에서 5432, 6379 포트에 접속 불가
- [ ] 이 문서와 `DEPLOYMENT.md` 를 실제 구성에 맞게 갱신

## 5. 전환 순서

1. 새 서버가 4절 확인을 모두 통과한다.
2. 앱 팀에 새 API 주소를 전달한다. 앱이 base URL 을 바꿔 배포한다.
3. 며칠 동안 로그와 헬스체크를 지켜본다.
4. Railway 프로젝트를 정리하고, Railway SSH 키(`alcong-railway`)를 삭제한다.
