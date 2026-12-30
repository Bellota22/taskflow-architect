import { BadRequestException, UnauthorizedException, type ArgumentsHost } from '@nestjs/common';
import type { Clock } from '../clock/clock';
import { InvalidTransitionError } from './domain-errors';
import { GlobalExceptionFilter } from './global-exception.filter';

describe('GlobalExceptionFilter', () => {
  const clock: Clock = { now: () => new Date('2026-01-01T00:00:00.000Z') };
  let json: jest.Mock;
  let status: jest.Mock;
  let host: ArgumentsHost;

  beforeEach(() => {
    json = jest.fn();
    status = jest.fn().mockReturnValue({ json });
    host = {
      switchToHttp: () => ({
        getResponse: () => ({ status }),
        getRequest: () => ({ originalUrl: '/api/v1/tasks/id/status', url: '/ignored' }),
      }),
    } as unknown as ArgumentsHost;
  });

  function envelope(): Record<string, unknown> {
    return json.mock.calls[0][0] as Record<string, unknown>;
  }

  it('maps domain errors to their contract code and details', () => {
    new GlobalExceptionFilter(clock).catch(new InvalidTransitionError('completed', 'pending'), host);
    expect(status).toHaveBeenCalledWith(409);
    expect(envelope()).toEqual({
      statusCode: 409, code: 'INVALID_TRANSITION', message: 'Cannot transition from completed to pending',
      details: { from: 'completed', to: 'pending' }, path: '/api/v1/tasks/id/status', timestamp: '2026-01-01T00:00:00.000Z',
    });
  });

  it('maps validation exceptions to VALIDATION_ERROR with field details', () => {
    new GlobalExceptionFilter(clock).catch(new BadRequestException({ message: ['title must be shorter'], error: 'Bad Request' }), host);
    expect(status).toHaveBeenCalledWith(400);
    expect(envelope()).toMatchObject({ code: 'VALIDATION_ERROR', message: 'Request validation failed', details: ['title must be shorter'] });
  });

  it('maps unauthorized HTTP exceptions', () => {
    new GlobalExceptionFilter(clock).catch(new UnauthorizedException('Missing token'), host);
    expect(status).toHaveBeenCalledWith(401);
    expect(envelope()).toMatchObject({ code: 'UNAUTHORIZED', message: 'Missing token', details: null });
  });

  it('hides unknown exception details and stack traces', () => {
    new GlobalExceptionFilter(clock).catch(new Error('database password leaked'), host);
    expect(status).toHaveBeenCalledWith(500);
    expect(envelope()).toMatchObject({ code: 'INTERNAL_ERROR', message: 'An unexpected error occurred', details: null });
    expect(JSON.stringify(envelope())).not.toContain('database password leaked');
    expect(envelope()).not.toHaveProperty('stack');
  });
});
