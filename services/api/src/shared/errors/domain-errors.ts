export type DomainErrorCode =
  | 'UNAUTHORIZED'
  | 'FORBIDDEN'
  | 'NOT_FOUND'
  | 'CONFLICT'
  | 'INVALID_TRANSITION'
  | 'EMAIL_TAKEN'
  | 'WORKER_UNAVAILABLE';

export abstract class DomainError extends Error {
  protected constructor(
    message: string,
    public readonly statusCode: number,
    public readonly code: DomainErrorCode,
    public readonly details: unknown = null,
  ) {
    super(message);
    this.name = new.target.name;
  }
}

export class EmailTakenError extends DomainError {
  constructor(email: string) {
    super(`Email ${email} is already registered`, 409, 'EMAIL_TAKEN');
  }
}

export class InvalidCredentialsError extends DomainError {
  constructor() {
    super('Invalid email or password', 401, 'UNAUTHORIZED');
  }
}

export class TaskNotFoundError extends DomainError {
  constructor(id: string) {
    super(`Task ${id} was not found`, 404, 'NOT_FOUND');
  }
}

export class InvalidTransitionError extends DomainError {
  constructor(from: string, to: string) {
    super(`Cannot transition from ${from} to ${to}`, 409, 'INVALID_TRANSITION', {
      from,
      to,
    });
  }
}

export class WorkerUnavailableError extends DomainError {
  constructor() {
    super('The reports worker is unavailable', 503, 'WORKER_UNAVAILABLE');
  }
}
