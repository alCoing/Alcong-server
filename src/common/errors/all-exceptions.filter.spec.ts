import { BadRequestException, NotFoundException } from '@nestjs/common';
import { AllExceptionsFilter } from './all-exceptions.filter';
import { AppException } from './app.exception';
import { ErrorCode } from './error-code';

describe('AllExceptionsFilter', () => {
  const filter = new AllExceptionsFilter();

  it('maps AppException with details', () => {
    const { status, body } = filter.toBody(new AppException(ErrorCode.CONFLICT, { a: 1 }));
    expect(status).toBe(409);
    expect(body).toEqual({ code: 'CONFLICT', message: 'Conflict', details: { a: 1 } });
  });

  it('maps validation errors to VALIDATION_FAILED', () => {
    const { status, body } = filter.toBody(new BadRequestException(['name must be a string']));
    expect(status).toBe(400);
    expect(body.code).toBe('VALIDATION_FAILED');
    expect(body.details).toEqual({ errors: ['name must be a string'] });
  });

  it('maps Nest NotFoundException', () => {
    expect(filter.toBody(new NotFoundException()).body.code).toBe('NOT_FOUND');
  });

  it('hides unknown errors', () => {
    const { status, body } = filter.toBody(new Error('secret'));
    expect(status).toBe(500);
    expect(body.message).not.toContain('secret');
  });
});
