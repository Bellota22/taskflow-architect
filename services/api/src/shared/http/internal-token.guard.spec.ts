import type { ExecutionContext } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import type { ConfigService } from '@nestjs/config';
import { InternalTokenGuard } from './internal-token.guard';

function context(token?: string): ExecutionContext {
  return {
    switchToHttp: () => ({ getRequest: () => ({ header: () => token }) }),
  } as unknown as ExecutionContext;
}

describe('InternalTokenGuard', () => {
  const config = { getOrThrow: () => 'shared-secret' } as unknown as ConfigService;
  const guard = new InternalTokenGuard(config);

  it('accepts the exact internal token', () => {
    expect(guard.canActivate(context('shared-secret'))).toBe(true);
  });

  it('rejects missing and incorrect tokens', () => {
    expect(() => guard.canActivate(context())).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(context('wrong-length'))).toThrow(UnauthorizedException);
    expect(() => guard.canActivate(context('shared-secreX'))).toThrow(UnauthorizedException);
  });
});
