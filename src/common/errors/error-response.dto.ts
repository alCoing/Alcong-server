import { ApiProperty } from '@nestjs/swagger';
import { ErrorCode } from './error-code';

export class ErrorBodyDto {
  @ApiProperty({ enum: ErrorCode, example: ErrorCode.NOT_FOUND })
  code: ErrorCode;

  @ApiProperty({ example: 'Resource not found' })
  message: string;

  @ApiProperty({ type: 'object', additionalProperties: true, example: {} })
  details: Record<string, unknown>;
}

export class ErrorResponseDto {
  @ApiProperty({ type: ErrorBodyDto })
  error: ErrorBodyDto;
}
