import { Logger } from '@nestjs/common';
import { createDatabasePool } from './pg-pool.factory';

describe('createDatabasePool', () => {
  it('configures the pool with the given connection string', async () => {
    const pool = createDatabasePool('postgresql://user:pass@db:5432/taskflow');
    expect(pool.options.connectionString).toBe('postgresql://user:pass@db:5432/taskflow');
    await pool.end();
  });

  it('logs idle client errors instead of crashing on the unhandled error event', async () => {
    const warn = jest.fn();
    const logger = { warn } as unknown as Logger;
    const pool = createDatabasePool('postgresql://user:pass@db:5432/taskflow', logger);

    expect(() => pool.emit('error', new Error('terminating connection due to administrator command'))).not.toThrow();
    expect(warn).toHaveBeenCalledTimes(1);
    expect(warn.mock.calls[0][0]).toContain('terminating connection due to administrator command');

    await pool.end();
  });
});
