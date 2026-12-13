import { z } from 'zod';

const DURATION = /^\d+(ms|s|m|h|d)$/;

const PRODUCTION_SECRET_MIN = 32;

const baseSchema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().positive().default(3000),
  LOG_LEVEL: z.enum(['fatal', 'error', 'warn', 'info', 'debug', 'trace', 'silent']).default('info'),
  DATABASE_URL: z.string().url(),
  REDIS_URL: z.string().url(),

  JWT_ACCESS_SECRET: z.string().min(16),
  JWT_ACCESS_TTL: z.string().regex(DURATION).default('15m'),
  JWT_REFRESH_SECRET: z.string().min(16),
  JWT_REFRESH_TTL: z.string().regex(DURATION).default('30d'),

  /** 카카오 앱 ID(숫자). 토큰이 우리 앱에서 발급됐는지 확인 */
  KAKAO_APP_ID: z.string().regex(/^\d+$/, 'KAKAO_APP_ID must be numeric').optional(),
  APPLE_BUNDLE_ID: z.string().optional(),
  APPLE_TEAM_ID: z.string().optional(),
  /** 쉼표 구분: iOS/Android/Web 클라이언트 ID */
  GOOGLE_CLIENT_IDS: z
    .string()
    .default('')
    .transform((v) =>
      v
        .split(',')
        .map((s) => s.trim())
        .filter(Boolean),
    ),

  S3_ENDPOINT: z.string().url().optional(),
  S3_REGION: z.string().default('us-east-1'),
  S3_BUCKET: z.string().default('alcong'),
  S3_ACCESS_KEY: z.string().default(''),
  S3_SECRET_KEY: z.string().default(''),
  /** MinIO/SeaweedFS 등은 path-style 필요 */
  S3_FORCE_PATH_STYLE: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  /** 서비스 계정 JSON 문자열. 비우면 푸시를 로그로만 남긴다 */
  FIREBASE_SERVICE_ACCOUNT_JSON: z.string().optional(),

  /** 부화 시 펫 종 배정 방식 */
  PET_SPECIES_STRATEGY: z
    .enum(['MET_DATE', 'BIRTH_MONTH_SUM', 'QUIZ', 'RANDOM'])
    .default('MET_DATE'),

  /** 앞단 프록시 수. 레이트 리밋 IP 판정(X-Forwarded-For)에 사용 */
  TRUST_PROXY_HOPS: z.coerce.number().int().min(0).default(0),

  /** Swagger UI(/docs) 노출 여부. 운영에서는 false 권장 */
  SWAGGER_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),

  /** 예약 작업 스케줄 등록 여부 (테스트에서는 끔) */
  JOBS_ENABLED: z
    .enum(['true', 'false'])
    .default('true')
    .transform((v) => v === 'true'),
});

/** 운영에서는 예시 비밀 값·짧은 비밀 값을 거부한다 */
export const envSchema = baseSchema.superRefine((env, ctx) => {
  if (env.NODE_ENV !== 'production') return;
  for (const key of ['JWT_ACCESS_SECRET', 'JWT_REFRESH_SECRET'] as const) {
    const value = env[key];
    if (value.length < PRODUCTION_SECRET_MIN || value.includes('change-me')) {
      ctx.addIssue({
        code: 'custom',
        path: [key],
        message: `must be a random secret of at least ${PRODUCTION_SECRET_MIN} chars in production`,
      });
    }
  }
  if (env.JWT_ACCESS_SECRET === env.JWT_REFRESH_SECRET) {
    ctx.addIssue({
      code: 'custom',
      path: ['JWT_REFRESH_SECRET'],
      message: 'must differ from JWT_ACCESS_SECRET',
    });
  }
});

export type Env = z.infer<typeof envSchema>;

export function validateEnv(raw: Record<string, unknown>): Env {
  const parsed = envSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join(', ');
    throw new Error(`Invalid environment variables: ${issues}`);
  }
  return parsed.data;
}
