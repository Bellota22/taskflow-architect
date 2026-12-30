import { validateEnvironment } from './env.validation';

const valid = {
  DATABASE_URL: 'postgresql://localhost/taskflow',
  REDIS_URL: 'redis://localhost:6379',
  JWT_SECRET: 'test-secret',
  INTERNAL_TOKEN: 'internal-secret',
};

describe('environment validation', () => {
  it('applies non-secret defaults from the contract', () => {
    expect(validateEnvironment(valid)).toMatchObject({
      API_PORT: 3000, EVENTS_STREAM: 'taskflow:events', EVENT_PUBLISHER: 'redis',
      JWT_EXPIRES_IN: '1h', WORKER_URL: 'http://worker:8000',
    });
  });

  it('fails fast listing every missing required secret', () => {
    expect(() => validateEnvironment({})).toThrow(/DATABASE_URL[\s\S]*REDIS_URL[\s\S]*JWT_SECRET[\s\S]*INTERNAL_TOKEN/);
  });

  it('rejects an unknown publisher and invalid port together', () => {
    expect(() => validateEnvironment({ ...valid, EVENT_PUBLISHER: 'queue', API_PORT: '0' }))
      .toThrow(/API_PORT[\s\S]*EVENT_PUBLISHER|EVENT_PUBLISHER[\s\S]*API_PORT/);
  });
});
