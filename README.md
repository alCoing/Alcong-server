# 알콩 서버 (Alcong-server)

커플이 손그림을 주고받고, 매일 같은 주제를 그려 동시 공개하며, 채팅하고, 함께 펫을 키우는 앱 **알콩**의 백엔드입니다.

- 명세: [`docs/BACKEND_SPEC.md`](docs/BACKEND_SPEC.md)
- 작업 지침: [`AGENTS.md`](AGENTS.md)

## 로컬 실행

```bash
cp .env.example .env          # 포트가 겹치면 POSTGRES_PORT 등을 바꾼다
docker compose up -d          # postgres, redis, s3(SeaweedFS)
pnpm install
pnpm prisma migrate dev
pnpm prisma db seed
pnpm start:dev                # http://localhost:3000/docs
```

## 검사

```bash
pnpm lint
pnpm typecheck
pnpm test
pnpm test:e2e                 # Docker 필요 (Testcontainers)
```

## 배포·운영

- 배포: [`docs/DEPLOYMENT.md`](docs/DEPLOYMENT.md)
- 소켓 부하 테스트: [`docs/LOAD_TEST.md`](docs/LOAD_TEST.md) (`pnpm load:socket`)
- 보안 점검: [`docs/SECURITY_REVIEW.md`](docs/SECURITY_REVIEW.md)
- API 변경 기록: [`docs/CHANGELOG_API.md`](docs/CHANGELOG_API.md), 결정 기록: [`docs/DECISIONS.md`](docs/DECISIONS.md)
