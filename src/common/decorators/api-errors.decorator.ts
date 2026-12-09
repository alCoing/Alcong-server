import { applyDecorators } from '@nestjs/common';
import { ApiResponse } from '@nestjs/swagger';
import { ERROR_DEFINITIONS, ErrorCode } from '../errors/error-code';
import { ErrorResponseDto } from '../errors/error-response.dto';

/** Swagger 에 가능한 에러 코드를 상태별로 묶어 표시 */
export function ApiErrors(...codes: ErrorCode[]): MethodDecorator & ClassDecorator {
  const byStatus = new Map<number, ErrorCode[]>();
  for (const code of codes) {
    const status = ERROR_DEFINITIONS[code].status;
    byStatus.set(status, [...(byStatus.get(status) ?? []), code]);
  }
  return applyDecorators(
    ...[...byStatus.entries()].map(([status, list]) =>
      ApiResponse({ status, type: ErrorResponseDto, description: list.join(', ') }),
    ),
  );
}
