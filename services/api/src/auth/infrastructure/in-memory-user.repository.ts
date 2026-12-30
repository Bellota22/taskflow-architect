import { EmailTakenError } from '../../shared/errors/domain-errors';
import type { UserRepository } from '../domain/user.repository';
import type { User } from '../domain/user';

export class InMemoryUserRepository implements UserRepository {
  private readonly users = new Map<string, User>();

  async findById(id: string): Promise<User | null> {
    const user = [...this.users.values()].find((candidate) => candidate.id === id);
    return user ? { ...user } : null;
  }

  async findByEmail(email: string): Promise<User | null> {
    const user = this.users.get(email.toLowerCase());
    return user ? { ...user } : null;
  }

  async create(user: User): Promise<void> {
    const email = user.email.toLowerCase();
    if (this.users.has(email)) throw new EmailTakenError(email);
    this.users.set(email, { ...user, email });
  }
}
