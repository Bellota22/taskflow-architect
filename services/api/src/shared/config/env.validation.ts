export type EventPublisherKind = 'redis' | 'http' | 'memory';

export interface EnvironmentVariables {
  API_PORT: number;
  DATABASE_URL: string;
  REDIS_URL: string;
  EVENTS_STREAM: string;
  JWT_SECRET: string;
  JWT_EXPIRES_IN: string;
  INTERNAL_TOKEN: string;
  EVENT_PUBLISHER: EventPublisherKind;
  WORKER_URL: string;
}

export function validateEnvironment(
  values: Record<string, unknown>,
): EnvironmentVariables {
  const errors: string[] = [];
  const required = (name: string): string => {
    const value = values[name];
    if (typeof value !== 'string' || value.trim() === '') {
      errors.push(`${name} is required`);
      return '';
    }
    return value;
  };

  const databaseUrl = required('DATABASE_URL');
  const redisUrl = required('REDIS_URL');
  const jwtSecret = required('JWT_SECRET');
  const internalToken = required('INTERNAL_TOKEN');

  const rawPort = values.API_PORT ?? '3000';
  const port = Number(rawPort);
  if (!Number.isInteger(port) || port < 1 || port > 65535) {
    errors.push('API_PORT must be an integer between 1 and 65535');
  }

  const publisher = String(values.EVENT_PUBLISHER ?? 'redis');
  if (!['redis', 'http', 'memory'].includes(publisher)) {
    errors.push('EVENT_PUBLISHER must be one of: redis, http, memory');
  }

  const workerUrl = String(values.WORKER_URL ?? 'http://worker:8000');
  const expiresIn = String(values.JWT_EXPIRES_IN ?? '1h');
  const eventsStream = String(values.EVENTS_STREAM ?? 'taskflow:events');

  for (const [name, value] of [
    ['DATABASE_URL', databaseUrl],
    ['REDIS_URL', redisUrl],
    ['WORKER_URL', workerUrl],
  ] as const) {
    if (value) {
      try {
        new URL(value);
      } catch {
        errors.push(`${name} must be a valid URL`);
      }
    }
  }

  if (expiresIn.trim() === '') errors.push('JWT_EXPIRES_IN must not be empty');
  if (eventsStream.trim() === '') errors.push('EVENTS_STREAM must not be empty');

  if (errors.length > 0) {
    throw new Error(`Invalid environment configuration:\n- ${errors.join('\n- ')}`);
  }

  return {
    API_PORT: port,
    DATABASE_URL: databaseUrl,
    REDIS_URL: redisUrl,
    EVENTS_STREAM: eventsStream,
    JWT_SECRET: jwtSecret,
    JWT_EXPIRES_IN: expiresIn,
    INTERNAL_TOKEN: internalToken,
    EVENT_PUBLISHER: publisher as EventPublisherKind,
    WORKER_URL: workerUrl.replace(/\/$/, ''),
  };
}
