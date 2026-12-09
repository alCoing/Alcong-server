import { SetMetadata } from '@nestjs/common';

export const IS_PUBLIC = 'isPublic';

/** JwtAuthGuard 를 건너뛰는 엔드포인트 */
export const Public = (): MethodDecorator & ClassDecorator => SetMetadata(IS_PUBLIC, true);
