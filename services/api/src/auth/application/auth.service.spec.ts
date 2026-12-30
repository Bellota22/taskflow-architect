import type { ConfigService } from '@nestjs/config';
import type { JwtService } from '@nestjs/jwt';
import type { Clock } from '../../shared/clock/clock';
import { EmailTakenError, InvalidCredentialsError } from '../../shared/errors/domain-errors';
import type { PasswordHasher } from '../domain/password-hasher';
import { InMemoryUserRepository } from '../infrastructure/in-memory-user.repository';
import { AuthService } from './auth.service';

describe('AuthService', () => {
  let users: InMemoryUserRepository;
  let hasher: PasswordHasher;
  let signAsync: jest.Mock<Promise<string>, [object]>;
  let service: AuthService;
  const clock: Clock = { now: () => new Date('2026-01-01T00:00:00.000Z') };

  beforeEach(() => {
    users = new InMemoryUserRepository();
    hasher = {
      hash: async (password) => `hash:${password}`,
      compare: async (password, hash) => hash === `hash:${password}`,
    };
    signAsync = jest.fn().mockResolvedValue('signed-token');
    const jwt = { signAsync } as unknown as JwtService;
    const config = { getOrThrow: () => '1h' } as unknown as ConfigService;
    service = new AuthService(users, hasher, clock, jwt, config);
  });

  it('registers a normalized user without exposing the password hash', async () => {
    const result = await service.register({ email: 'USER@Example.com', password: 'password123', name: 'Gabriel' });
    expect(result).toEqual({ id: expect.any(String), email: 'user@example.com', name: 'Gabriel' });
    expect(result).not.toHaveProperty('passwordHash');
    expect((await users.findByEmail('USER@example.com'))?.passwordHash).toBe('hash:password123');
  });

  it('rejects duplicate email case-insensitively', async () => {
    await service.register({ email: 'user@example.com', password: 'password123', name: 'One' });
    await expect(service.register({ email: 'USER@example.com', password: 'password123', name: 'Two' }))
      .rejects.toBeInstanceOf(EmailTakenError);
  });

  it('rejects login for an unknown email', async () => {
    await expect(service.login({ email: 'none@example.com', password: 'password123' }))
      .rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('rejects login with a wrong password', async () => {
    await service.register({ email: 'user@example.com', password: 'password123', name: 'Gabriel' });
    await expect(service.login({ email: 'user@example.com', password: 'wrong-password' }))
      .rejects.toBeInstanceOf(InvalidCredentialsError);
  });

  it('returns bearer metadata and signs the expected token payload', async () => {
    const user = await service.register({ email: 'user@example.com', password: 'password123', name: 'Gabriel' });
    await expect(service.login({ email: 'user@example.com', password: 'password123' })).resolves.toEqual({
      accessToken: 'signed-token', tokenType: 'Bearer', expiresIn: '1h',
    });
    expect(signAsync).toHaveBeenCalledWith({ sub: user.id, email: user.email, name: user.name });
  });
});
