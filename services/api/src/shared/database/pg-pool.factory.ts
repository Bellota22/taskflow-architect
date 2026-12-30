import { Logger } from '@nestjs/common';
import { Pool } from 'pg';

/**
 * Creates the shared PostgreSQL pool and attaches the mandatory idle-client
 * error listener. Without this listener an idle client whose server-side
 * connection is terminated (database restart, failover, network blip) emits an
 * unhandled 'error' event on the pool and Node crashes the whole process.
 */
export function createDatabasePool(
  connectionString: string,
  logger: Logger = new Logger('DatabasePool'),
): Pool {
  const pool = new Pool({ connectionString });
  pool.on('error', (error: Error) => {
    logger.warn(`Idle PostgreSQL client error (pool will reconnect): ${error.message}`);
  });
  return pool;
}
