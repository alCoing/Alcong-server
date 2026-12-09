import { INestApplication, ValidationPipe } from '@nestjs/common';
import type { Express } from 'express';
import { DocumentBuilder, SwaggerModule } from '@nestjs/swagger';
import { AllExceptionsFilter } from './common/errors/all-exceptions.filter';
import { ErrorResponseDto } from './common/errors/error-response.dto';
import { AppConfigService } from './config/app-config.service';
import { RedisIoAdapter } from './modules/realtime/redis-io.adapter';

export const API_PREFIX = 'v1';

/** main.ts 와 e2e 테스트가 같은 설정을 쓰도록 한 곳에 모은다 */
export function configureApp(app: INestApplication): void {
  app.setGlobalPrefix(API_PREFIX);
  const express = app.getHttpAdapter().getInstance() as Express;
  express.disable('x-powered-by');
  const hops = app.get(AppConfigService).get('TRUST_PROXY_HOPS');
  if (hops > 0) express.set('trust proxy', hops);
  app.useGlobalPipes(
    new ValidationPipe({
      whitelist: true,
      forbidNonWhitelisted: true,
      transform: true,
    }),
  );
  app.useGlobalFilters(new AllExceptionsFilter());
  app.enableShutdownHooks();
  setupRealtime(app);
}

/** Socket.IO 에 Redis adapter 연결 (다중 인스턴스 지원) */
export function setupRealtime(app: INestApplication): void {
  const adapter = new RedisIoAdapter(app, app.get(AppConfigService).get('REDIS_URL'));
  adapter.connect();
  app.useWebSocketAdapter(adapter);
}

export function setupSwagger(app: INestApplication): void {
  const config = new DocumentBuilder()
    .setTitle('알콩 API')
    .setDescription(
      '커플 그림일기 앱 알콩 백엔드 API. 에러 형식: { error: { code, message, details } }',
    )
    .setVersion('1.0')
    .addBearerAuth()
    .build();
  const document = SwaggerModule.createDocument(app, config, {
    extraModels: [ErrorResponseDto],
  });
  SwaggerModule.setup('docs', app, document);
}
