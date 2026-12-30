import { Inject, Injectable, Logger, OnApplicationBootstrap } from '@nestjs/common';
import type { Pool } from 'pg';
import { PG_POOL } from './database.constants';
import { migrations } from './migrations';

@Injectable()
export class MigrationRunner implements OnApplicationBootstrap {
  private readonly logger = new Logger(MigrationRunner.name);

  constructor(@Inject(PG_POOL) private readonly pool: Pool) {}

  async onApplicationBootstrap(): Promise<void> {
    const client = await this.pool.connect();
    try {
      await client.query(
        'CREATE TABLE IF NOT EXISTS schema_migrations (id TEXT PRIMARY KEY, applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW())',
      );
      for (const migration of migrations) {
        await client.query('BEGIN');
        try {
          await client.query('SELECT pg_advisory_xact_lock(727272)');
          const applied = await client.query('SELECT id FROM schema_migrations WHERE id = $1', [migration.id]);
          if (applied.rowCount === 0) {
            await client.query(migration.sql);
            await client.query('INSERT INTO schema_migrations (id) VALUES ($1)', [migration.id]);
            this.logger.log(`Applied migration ${migration.id}`);
          }
          await client.query('COMMIT');
        } catch (error) {
          await client.query('ROLLBACK');
          throw error;
        }
      }
    } finally {
      client.release();
    }
  }
}
