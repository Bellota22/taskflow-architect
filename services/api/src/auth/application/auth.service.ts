import { Inject, Injectable } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtService } from '@nestjs/jwt';
import { randomUUID } from 'node:crypto';
import { CLOCK, type Clock } from '../../shared/clock/clock';
import { EmailTakenError, InvalidCredentialsError } from '../../shared/errors/domain-errors';
import { PASSWORD_HASHER, type PasswordHasher } from '../domain/password-hasher';
import { USER_REPOSITORY, type UserRepository } from '../domain/user.repository';
import type { PublicUser } from '../domain/user';

@Injectable()
export class AuthService {
  constructor(
    @Inject(USER_REPOSITORY) private readonly users: UserRepository,
    @Inject(PASSWORD_HASHER) private readonly hasher: PasswordHasher,
    @Inject(CLOCK) private readonly clock: Clock,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
  ) {}

  async register(input: { email: string; password: string; name: string }): Promise<PublicUser> {
    const email = input.email.toLowerCase();
    if (await this.users.findByEmail(email)) throw new EmailTakenError(email);
    const user = {
      id: randomUUID(),
      email,
      name: input.name,
      passwordHash: await this.hasher.hash(input.password),
      createdAt: this.clock.now().toISOString(),
    };
    await this.users.create(user);
    return { id: user.id, email: user.email, name: user.name };
  }

  async login(input: { email: string; password: string }): Promise<{
    accessToken: string;
    tokenType: 'Bearer';
    expiresIn: string;
  }> {
    const user = await this.users.findByEmail(input.email.toLowerCase());
    if (!user || !(await this.hasher.compare(input.password, user.passwordHash))) {
      throw new InvalidCredentialsError();
    }
    const expiresIn = this.config.getOrThrow<string>('JWT_EXPIRES_IN');
    const accessToken = await this.jwt.signAsync({ sub: user.id, email: user.email, name: user.name });
    return { accessToken, tokenType: 'Bearer', expiresIn };
  }
}
