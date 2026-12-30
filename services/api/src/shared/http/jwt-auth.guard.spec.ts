import type { ExecutionContext } from '@nestjs/common';
import { UnauthorizedException } from '@nestjs/common';
import type { Reflector } from '@nestjs/core';
import type { JwtService } from '@nestjs/jwt';
import type { UserRepository } from '../../auth/domain/user.repository';
import { JwtAuthGuard } from './jwt-auth.guard';

describe('JwtAuthGuard', () => {
  let reflector: { getAllAndOverride: jest.Mock };
  let jwt: { verifyAsync: jest.Mock };
  let users: { findById: jest.Mock };
  let request: { headers: { authorization?: string }; user?: unknown };
  let context: ExecutionContext;
  let guard: JwtAuthGuard;

  const existingUser = {
    id: 'user-id',
    email: 'user@example.com',
    name: 'User',
    passwordHash: 'hash',
    createdAt: '2026-01-01T00:00:00.000Z',
  };

  beforeEach(() => {
    reflector = { getAllAndOverride: jest.fn().mockReturnValue(false) };
    jwt = { verifyAsync: jest.fn() };
    users = { findById: jest.fn().mockResolvedValue(existingUser) };
    request = { headers: {} };
    context = {
      getHandler: () => () => undefined,
      getClass: () => class {},
      switchToHttp: () => ({ getRequest: () => request }),
    } as unknown as ExecutionContext;
    guard = new JwtAuthGuard(
      jwt as unknown as JwtService,
      reflector as unknown as Reflector,
      users as unknown as UserRepository,
    );
  });

  it('allows @Public routes without a token or a user lookup', async () => {
    reflector.getAllAndOverride.mockReturnValue(true);
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(jwt.verifyAsync).not.toHaveBeenCalled();
    expect(users.findById).not.toHaveBeenCalled();
  });

  it('rejects a missing bearer token', async () => {
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('rejects an invalid token', async () => {
    request.headers.authorization = 'Bearer invalid';
    jwt.verifyAsync.mockRejectedValue(new Error('invalid'));
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });

  it('verifies a bearer token and exposes the database user', async () => {
    request.headers.authorization = 'Bearer valid';
    jwt.verifyAsync.mockResolvedValue({ sub: 'user-id', email: 'stale@example.com', name: 'Old' });
    await expect(guard.canActivate(context)).resolves.toBe(true);
    expect(users.findById).toHaveBeenCalledWith('user-id');
    expect(request.user).toEqual({ id: 'user-id', email: 'user@example.com', name: 'User' });
  });

  it('rejects a valid token whose user no longer exists', async () => {
    request.headers.authorization = 'Bearer valid';
    jwt.verifyAsync.mockResolvedValue({ sub: 'deleted-user', email: 'gone@example.com', name: 'Gone' });
    users.findById.mockResolvedValue(null);
    await expect(guard.canActivate(context)).rejects.toBeInstanceOf(UnauthorizedException);
  });
});
