import { Prisma } from '@prisma/client';
import { describeError } from './describe-error';

describe('describeError', () => {
  it('drops Prisma messages that may contain query arguments', () => {
    const known = new Prisma.PrismaClientKnownRequestError('text: "SECRET-BODY"', {
      code: 'P2002',
      clientVersion: 'test',
      meta: { modelName: 'Message' },
    });
    expect(describeError(known)).toBe('PrismaClientKnownRequestError code=P2002 model=Message');

    const validation = new Prisma.PrismaClientValidationError('text: "SECRET-BODY"', {
      clientVersion: 'test',
    });
    expect(describeError(validation)).not.toContain('SECRET-BODY');
  });

  it('keeps the stack for other errors', () => {
    expect(describeError(new Error('boom'))).toContain('boom');
    expect(describeError('plain')).toBe('plain');
  });
});
